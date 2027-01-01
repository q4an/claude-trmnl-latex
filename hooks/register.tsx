import { atom, read, update } from 'claude-code'
import type { Chunk, EngineInterface, Register } from 'claude-code'

import { overflow } from './cache'
import { withLatex } from './copy'
import { refusal } from './guard'
import type { Item, Token } from './flow'
import { settled } from './live'
import { fit, hexColour, segments, stemOf } from './math'
import type { Cells } from './math'
import { piecesOf } from './pieces'
import type { Piece } from './pieces'
import { readSettings } from './settings'
import type { Settings } from './settings'
import { decide } from './terminal'
import type { Drawing, Terminal } from './terminal'
import { redrawn } from './tree'
import { asText, inline, inlineMath } from './unicode'
import type { Aside, Live, Sizes } from '../types'

type Mode = 'display' | 'inline'
/** `png` holds the picture's bytes, base64, when the terminal cannot read this machine's files. */
type Formula = { status: 'ready'; path: string; cells: Cells; png?: string } | { status: 'failed'; reason: string }
/** A read of the text colour: `isAnswer` is false when the terminal could not be asked, and `value` is then a guess. */
type ColourRead = { value: string; isAnswer: boolean }

// The transcript indents a reply's text by two columns, after its bullet.
const INDENT = 2
// How long a colour read stands, so a theme change reaches the next reply and a redraw stays cheap.
const COLOUR_MS = 5000
// A reply that needs more LaTeX runs than this is drawn as Unicode text, so a long derivation starts no flood of them.
const MAX_FORMULAS = 60
// How many LaTeX runs go at once. With more, they slow each other down, and the formula that is next to be shown waits for all.
const MAX_RUNS = 4
// The least time between two drawings of a reply that is being written.
const LIVE_MS = 100
// How many lines ahead of the shown text the pictures of a finished reply are made.
const LINES_AHEAD = 3
// How often a selection is looked at, and how many looks one selection gets.
const SELECTION_MS = 400
const SELECTION_LOOKS = 25
// The part of Claude Code that answers /btw.
const BTW = 'cc-plugin-btw'
// What the /btw pane keeps beside an answer: its padding, the bullet and the scroll mark.
const BTW_MARGIN = 7

function section(inlineMath: Settings['inline']) {
  const inlineText =
    inlineMath === 'image'
      ? 'Inline math (`$...$`) in a paragraph or a list item is drawn inside the line, one text row tall, so keep it to expressions that fit a line and put tall formulas (stacked fractions, matrices, sums with limits above and below) in display math. In a table, a heading or a quote, inline math is written as Unicode text instead.'
      : 'Inline math (`$...$`) is written as Unicode text, so keep it to short expressions (symbols, subscripts, superscripts, simple fractions) and put larger formulas in display math.'
  return {
    id: 'trmnl-latex:rendering',
    scope: 'session',
    text: [
      '# Math rendering',
      `This terminal typesets LaTeX math as images. Display math (\`$$ ... $$\` on its own lines, or an amsmath environment such as \`\\begin{align} ... \\end{align}\`) is drawn in place at full size. ${inlineText} Use only the commands of LaTeX and amsmath, and define no macros: a formula with any other command is shown as source.`,
    ].join('\n'),
  } as const
}

const sizes = atom({ plugin: 'trmnl-latex', key: 'sizes' } as const, {})
const live = atom({ plugin: 'trmnl-latex', key: 'live' } as const, { id: '', text: '', isFirst: false })
const aside = atom({ plugin: 'trmnl-latex', key: 'aside' } as const, { question: '', text: '' } as Aside)

let settings: Settings = readSettings({})
let session: Promise<Drawing> | undefined
let cache: Promise<string> | undefined
// The last colour that was read to its end. A read that fails or is cut short leaves it standing.
let colour: { readAt: number; value: string } | undefined
const formulas = new Map<string, Promise<Formula>>()
// The replies on screen, by the id a selection names its row by, so a selection can be read back as LaTeX.
const replies = new Map<string, { pieces: readonly Piece[]; pictures: ReadonlySet<string> }>()

// The glyphs are drawn over a transparent background in the colour Claude Code gives a reply's
// text: a custom theme's `text`, and under a built-in theme the terminal's own foreground.
async function textColour($: EngineInterface): Promise<ColourRead> {
  // The theme's row in /config, which is all the mod needs; the whole settings object can hold secrets.
  const theme = (await $.config.list()).find(row => row.key === 'theme')?.value
  let base = String(theme ?? 'auto')
  if (base.startsWith('custom:')) {
    const config = (await $.env.get('CLAUDE_CONFIG_DIR')) ?? `${await $.env.get('HOME')}/.claude`
    const custom = await $.fs.read(`${config}/themes/${base.slice('custom:'.length)}.json`).then(
      text => JSON.parse(text) as { base?: string; overrides?: { text?: string } },
      () => undefined,
    )
    const text = hexColour(custom?.overrides?.text)
    if (text !== undefined) return { value: text, isAnswer: true }
    base = custom?.base ?? 'dark'
  }
  const guess = base.includes('light') ? '000000' : 'ffffff'
  if ((await $.env.get('TERM_PROGRAM')) === 'ghostty') {
    const config = await $.process.run(['ghostty', '+show-config']).catch(() => undefined)
    if (config === undefined) return { value: guess, isAnswer: false }
    const foreground = hexColour(config.stdout.match(/^foreground = (#[0-9a-fA-F]{6})$/m)?.[1])
    if (foreground !== undefined) return { value: foreground, isAnswer: true }
  }
  return { value: guess, isAnswer: true }
}

// The colour for one draw, or undefined when the draw's dispatch was abandoned before any colour was known.
async function currentColour($: EngineInterface, signal: AbortSignal): Promise<string | undefined> {
  if (colour !== undefined && Date.now() - colour.readAt <= COLOUR_MS) return colour.value
  const read = await textColour($).catch(() => undefined)
  // An abandoned dispatch cuts its calls short, and a read cut that way looks like a terminal with
  // no colour to give. Only a read that was answered, in a dispatch that ran on, is kept.
  if (read?.isAnswer && !signal.aborted) {
    colour = { readAt: Date.now(), value: read.value }
    return read.value
  }
  if (colour !== undefined) return colour.value
  return signal.aborted ? undefined : (read?.value ?? 'ffffff')
}

async function cacheDir($: EngineInterface): Promise<string> {
  const home = (await $.env.get('XDG_CACHE_HOME')) ?? `${await $.env.get('HOME')}/.cache`
  return `${home}/trmnl-latex`
}

function listed(names: string): string {
  const all = names.split(' ')
  return all.length === 1 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}`
}

// Deletes the least recently used pictures until the cache fits its limit.
async function prune($: EngineInterface): Promise<void> {
  const dir = await (cache ??= cacheDir($))
  const doomed = overflow(await $.fs.list(dir), settings.cacheBytes)
  for (let i = 0; i < doomed.length; i += 200) {
    await $.process.run(['rm', '-f', '--', ...doomed.slice(i, i + 200).map(name => `${dir}/${name}`)])
  }
}

async function start($: EngineInterface): Promise<Drawing> {
  const env: Terminal = {
    TERM: await $.env.get('TERM'),
    TERM_PROGRAM: await $.env.get('TERM_PROGRAM'),
    KITTY_WINDOW_ID: await $.env.get('KITTY_WINDOW_ID'),
    TMUX: await $.env.get('TMUX'),
    STY: await $.env.get('STY'),
    SSH_CONNECTION: await $.env.get('SSH_CONNECTION'),
    SSH_TTY: await $.env.get('SSH_TTY'),
    CLAUDE_CODE_SESSION_KIND: await $.env.get('CLAUDE_CODE_SESSION_KIND'),
    CLAUDE_CODE_FORCE_TERMINAL_IMAGES: await $.env.get('CLAUDE_CODE_FORCE_TERMINAL_IMAGES'),
  }
  const chosen = await decide(settings.images, env, async () => {
    const ran = await $.process.run(['bash', `${$.plugin.root}/bin/render.sh`, '--check'])
    return ran.exitCode === 0 ? '' : ran.stdout.trim() || 'a tool'
  })
  if (chosen.kind === 'text' && chosen.reason === 'missing') {
    $.ui.log(
      `trmnl-latex: ${listed(chosen.missing)} not found, so math is shown as Unicode text. The plugin's README lists what to install, under Requirements.`,
    )
  }
  await prune($).catch(() => undefined)
  return chosen
}

// Decided once a session: on its start, or on the first draw where a test or a reload skipped the start.
// A start that fails (an abandoned dispatch, a check that could not run) draws text once and is tried again.
function drawing($: EngineInterface): Promise<Drawing> {
  session ??= start($).catch((): Drawing => {
    session = undefined
    return { kind: 'text', reason: 'terminal' }
  })
  return session
}

let running = 0
const queue: (() => void)[] = []
/** Runs a job once fewer than MAX_RUNS others run, in the order they were asked for. */
async function inTurn<T>(job: () => Promise<T>): Promise<T> {
  if (running >= MAX_RUNS) await new Promise<void>(resolve => queue.push(resolve))
  else running++
  try {
    return await job()
  } finally {
    // The place goes to the next in the queue, or is free again.
    const next = queue.shift()
    if (next) next()
    else running--
  }
}

async function render($: EngineInterface, tex: string, foreground: string, mode: Mode, scale: number, bytes: boolean): Promise<Formula> {
  const refused = refusal(tex)
  if (refused !== undefined) return { status: 'failed', reason: refused }
  const dir = await (cache ??= cacheDir($))
  // The stem names everything that changes the pixels. A default leaves no mark, so its pictures keep their names.
  const variant = `${foreground}${scale === 1 ? '' : `@${scale}`}${settings.weight === 'bold' ? '+bold' : ''}`
  const stem = stemOf(variant, tex)
  const ran = await inTurn(() =>
    $.process.run(['bash', `${$.plugin.root}/bin/render.sh`, dir, stem, foreground, mode, String(scale), settings.weight], { stdin: tex }),
  )
  const [columns, rows] = ran.stdout.trim().split(' ').map(Number)
  if (ran.exitCode !== 0 || !columns || !rows) {
    return { status: 'failed', reason: ran.stderr.trim().slice(0, 200) || 'the renderer printed no size' }
  }
  const path = `${dir}/${stem}.png`
  const png = bytes ? (await $.fs.read(path, { as: 'bytes' })).base64 : undefined
  return { status: 'ready', path, cells: { columns, rows }, png }
}

async function formula($: EngineInterface, tex: string, foreground: string, mode: Mode, scale: number, bytes: boolean): Promise<Formula> {
  const id = `${foreground}\n${scale}\n${tex}`
  const known = formulas.get(id)
  if (known !== undefined) {
    const result = await known
    // Another session's cache trim, or the user, can delete a picture this session still draws.
    if (result.status === 'failed' || result.png !== undefined || (await $.fs.exists(result.path))) return result
    if (formulas.get(id) === known) formulas.delete(id)
  }
  let pending = formulas.get(id)
  if (pending === undefined) {
    // A rejection is an abandoned dispatch or a missing binary, so the next draw tries again.
    pending = render($, tex, foreground, mode, scale, bytes).catch(error => {
      formulas.delete(id)
      return { status: 'failed', reason: String(error).slice(0, 200) }
    })
    formulas.set(id, pending)
  }
  return pending
}

/**
 * Shows a text that is complete, line by line, as the pictures of each line get ready. A model can send a whole
 * reply at once, and its formulas then take seconds, so the text that needs none of them does not wait.
 */
async function reveal(
  $: EngineInterface,
  text: string,
  { signal, bytes, shown, show }: { signal: AbortSignal; bytes: boolean; shown: number; show: (text: string) => Promise<unknown> },
): Promise<void> {
  const foreground = await currentColour($, signal)
  if (foreground === undefined || runsOf(text) > MAX_FORMULAS) return
  const make = (part: string) => typeset($, piecesOf(part, settings.inline), foreground, bytes)
  const parts = [...new Set([...text.matchAll(/\n/g)].map(end => settled(text.slice(0, end.index))).filter(part => part.length > shown)), text]
  for (const [i, part] of parts.entries()) {
    // The pictures are made in reading order, a few lines ahead: all at once, they would also be ready all at once.
    void make(parts[Math.min(i + LINES_AHEAD, parts.length - 1)] ?? text).catch(() => undefined)
    await make(part)
    if (signal.aborted) return
    // The engine draws the whole text itself.
    if (part !== text) await show(part)
  }
}

/**
 * Shows a text while it is written. The pictures of a formula are started as soon as it is complete, and the text
 * is shown up to the first formula that still waits for its picture, so one formula never holds back what came before.
 */
function teller($: EngineInterface, { signal, bytes, show }: { signal: AbortSignal; bytes: boolean; show: (text: string) => Promise<unknown> }) {
  const cuts: { end: number; isReady: boolean }[] = []
  let text = ''
  let shown = 0
  let drawnAt = 0
  let isBusy = false
  let isDone = false
  // Read once, so that the formulas reach the queue in the order of the text.
  const colourRead = currentColour($, signal)
  const prepare = async (part: string, whole: string) => {
    const foreground = await colourRead
    if (foreground === undefined || runsOf(whole) > MAX_FORMULAS) return
    await typeset($, piecesOf(part, settings.inline), foreground, bytes)
  }
  // Asked for by each piece of text and each finished picture. A timer would use up the hook's time on a long reply.
  const advance = async () => {
    if (isBusy || isDone || Date.now() - drawnAt < LIVE_MS) return
    const waiting = cuts.findIndex(cut => !cut.isReady)
    const end = cuts[waiting < 0 ? cuts.length - 1 : waiting - 1]?.end ?? 0
    if (end <= shown) return
    isBusy = true
    try {
      await show(text.slice(0, end))
      shown = end
      drawnAt = Date.now()
    } finally {
      isBusy = false
    }
  }
  return {
    add(piece: string): void {
      text += piece
      const last = cuts[cuts.length - 1]?.end ?? 0
      const ready = settled(text)
      if (ready.length > last) {
        const cut = { end: ready.length, isReady: false }
        cuts.push(cut)
        void prepare(ready.slice(last), ready)
          .catch(() => undefined)
          .then(() => {
            cut.isReady = true
            return advance()
          })
          .catch(() => undefined)
      }
      void advance().catch(() => undefined)
    },
    /** Nothing more is shown. */
    stop(): void {
      isDone = true
    },
    /** The text is complete: the rest of it is shown as its pictures get ready. */
    async finish(): Promise<void> {
      isDone = true
      await reveal($, text, { signal, bytes, shown, show }).catch(() => undefined)
    },
  }
}

type Elements = ReturnType<typeof elements>
function elements($: EngineInterface, e: Parameters<EngineInterface['ui']['resolve']>[0]) {
  return $.ui.resolve(e)
}

/** Every formula of the pieces, rendered or refused, by its LaTeX. */
async function typeset($: EngineInterface, pieces: readonly Piece[], foreground: string, bytes: boolean): Promise<Map<string, Formula>> {
  const made = new Map<string, Formula>()
  const wanted = pieces.flatMap((piece): [string, Mode][] => {
    if (piece.kind === 'display') return [[piece.tex, 'display']]
    if (piece.kind === 'markdown') return []
    return piece.items.flatMap(item => item.tokens.flatMap((token): [string, Mode][] => (token.kind === 'math' ? [[token.tex, 'inline']] : [])))
  })
  const chosen = await read($, sizes)
  const scaleOf = (mode: Mode) => (mode === 'display' ? (chosen.display ?? settings.scale) : (chosen.inline ?? settings.inlineScale))
  await Promise.all(wanted.map(async ([tex, mode]) => made.set(tex, await formula($, tex, foreground, mode, scaleOf(mode), bytes))))
  return made
}

/** What a press on something that copies does. */
function copier($: EngineInterface, text: string, done: string) {
  return async (press: { surface: Parameters<EngineInterface['ui']['copy']>[0]['surface'] }) => {
    const copied = await $.ui.copy({ text, surface: press.surface })
    $.ui.toast(copied.isCopied ? done : `Not copied: ${copied.reason}`)
  }
}

/** How to draw each piece, once every formula among them has its picture. Only fullscreen reports clicks. */
async function drawer(
  $: EngineInterface,
  { Box, Button, Image, Markdown, Text }: Elements,
  pieces: readonly Piece[],
  { room, foreground, bytes, clickable, name = 'formula' }: { room: number; foreground: string; bytes: boolean; clickable: boolean; name?: string },
) {
  // Every formula is rendered before the tree is built, so the drawing below is synchronous.
  const made = await typeset($, pieces, foreground, bytes)
  const pictures = new Set<string>()

  let drawn = 0
  const picture = (tex: string, source: string) => {
    const result = made.get(tex)
    if (result?.status !== 'ready') return undefined
    const { columns, rows } = fit(result.cells, clickable ? room - 1 : room)
    pictures.add(tex)
    const image = result.png === undefined ? { file: result.path, format: 'png' as const } : { png: result.png }
    const shown = <Image source={image} columns={columns} rows={rows} alt={source} />
    if (!clickable) return shown
    return (
      <Button
        key={`${name}-${drawn++}`}
        label={source}
        plain
        onPress={copier($, source, 'LaTeX copied')}
      >
        <Box>{shown}</Box>
      </Button>
    )
  }
  // A clickable picture keeps a blank column at its left, which stands in for the space before it.
  const isButton = (one?: Token) => clickable && one?.kind === 'math' && made.get(one.tex)?.status === 'ready'
  const token = (one: Token, i: number, all: readonly Token[]) => (
    <Box marginRight={one.space && !isButton(all[i + 1]) ? 1 : 0} flexShrink={0}>
      {one.kind === 'word' ? (
        <Text bold={one.bold} italic={one.italic} color={one.code ? 'permission' : undefined}>
          {one.text}
        </Text>
      ) : (
        (picture(one.tex, one.source) ?? <Text>{one.source}</Text>)
      )}
    </Box>
  )
  const item = (one: Item) => (
    <Box flexDirection="row" paddingLeft={one.indent}>
      {one.marker !== '' && (
        <Box marginRight={1} flexShrink={0}>
          <Text>{one.marker}</Text>
        </Box>
      )}
      <Box flexDirection="row" flexWrap="wrap" flexGrow={1} flexShrink={1}>
        {one.tokens.map(token)}
      </Box>
    </Box>
  )
  const draw = (piece: Piece) => {
    if (piece.kind === 'markdown') return <Markdown text={piece.text} />
    if (piece.kind === 'flow') return <Box flexDirection="column">{piece.items.map(item)}</Box>
    const result = made.get(piece.tex)
    return (
      picture(piece.tex, piece.source) ?? (
        <Box flexDirection="column">
          <Text>{piece.source}</Text>
          <Text dimColor>not rendered: {result?.status === 'failed' ? result.reason : 'no picture'}</Text>
        </Box>
      )
    )
  }
  return { draw, pictures }
}

/** The number of LaTeX runs a text needs. */
function runsOf(text: string): number {
  const parts = segments(text)
  const inlines = settings.inline === 'image' ? parts.flatMap(part => (part.kind === 'text' ? inlineMath(part.text) : [])) : []
  return new Set([...inlines, ...parts.flatMap(part => (part.kind === 'math' ? [part.tex] : []))]).size
}

// The clipboard as text, by the first of the system's own tools that answers.
async function clipboard($: EngineInterface): Promise<string | undefined> {
  for (const argv of [['wl-paste', '-n', '-t', 'text'], ['pbpaste'], ['xclip', '-o', '-selection', 'clipboard']]) {
    const ran = await $.process.run(argv, { timeoutMs: 2000 }).catch(() => undefined)
    if (ran?.exitCode === 0) return ran.stdout
  }
  return undefined
}

/**
 * One look at the selection, on a timer. Claude Code copies a selection itself, without
 * the pictures. Once the clipboard holds that very text, the LaTeX takes its place, so
 * nothing that another program copied is ever replaced.
 */
function selectionWatcher($: EngineInterface): () => Promise<void> {
  let last = ''
  let latex: string | undefined
  let looks = 0
  let isBusy = false
  return async () => {
    if (isBusy) return
    isBusy = true
    try {
      const selected = await $.ui.selection()
      const text = selected?.text ?? ''
      if (text !== last) {
        last = text
        const reply = replies.get(selected?.requestId ?? '')
        latex = reply && withLatex(text, reply.pieces, tex => reply.pictures.has(tex))
        looks = latex === undefined ? 0 : SELECTION_LOOKS
      }
      if (latex === undefined || looks === 0) return
      looks--
      if ((await clipboard($))?.trimEnd() !== text.trimEnd()) return
      looks = 0
      const copied = await $.ui.copy({ text: latex, surface: 'terminal' })
      if (copied.isCopied) $.ui.toast('Copied with the math as LaTeX')
    } finally {
      isBusy = false
    }
  }
}

const HELP = 'Usage: /math-size 1.4 (inline) · /math-size display 1.5 · /math-size reset. A size is from 0.5 to 2.'

async function resize($: EngineInterface, args: string): Promise<string> {
  const words = args.replace(/[[\]]/g, ' ').trim().toLowerCase().split(/\s+/).filter(Boolean)
  const said = (now: Sizes) => `inline ${now.inline ?? settings.inlineScale}, display ${now.display ?? settings.scale}`
  if (words.length === 0) return `Math size: ${said(await read($, sizes))}. ${HELP}`
  let change: (now: Sizes) => Sizes
  if (words[0] === 'reset' && words.length === 1) change = () => ({})
  else {
    const isDisplay = words[0] === 'display'
    const value = Number((words[isDisplay ? 1 : 0] ?? '').replace(',', '.'))
    if (words.length !== (isDisplay ? 2 : 1) || !(value >= 0.5 && value <= 2)) return HELP
    change = now => (isDisplay ? { ...now, display: value } : { ...now, inline: value })
  }
  const now = change(await read($, sizes))
  await $.store.set('sizes', now)
  await update($, sizes, () => now)
  return `Math size: ${said(now)}.`
}

/** What Claude Code's own /btw asks for beside ModelForkRequest: the questions and answers before this one. */
type AsideRequest = { history?: readonly { question: string; answer: string }[] }

export const register: Register = (on, options) => {
  settings = readSettings(options)

  on('session.start', async ($, e, next) => {
    const started = await next(e)
    // Only a session that draws in the terminal needs the decision; -p and the SDK never draw.
    if (e.surface === 'terminal') {
      const saved = (await $.store.get('sizes').catch(() => undefined)) as Sizes | undefined
      if (saved) await update($, sizes, () => saved)
      await $.command.register({
        name: 'math-size',
        description: 'Set the size of the math in replies',
        argumentHint: '1.4 | display 1.5 | reset',
        aliases: ['formula-size'],
        immediate: true,
      })
      const how = await drawing($)
      if (how.kind === 'images' && settings.copySelection) {
        const look = selectionWatcher($)
        $.clock.every(SELECTION_MS, () => void look().catch(() => undefined))
      }
    }
    return started
  })

  on('command.run', { command: 'math-size' }, async ($, e) => ({ text: await resize($, e.args) }))

  on('prompt.compose', async ($, e, next) => {
    const composed = await next(e)
    if (e.surfaces[0] !== 'terminal' || !settings.promptSection) return composed
    if ((await drawing($)).kind !== 'images') return composed
    return { sections: [...composed.sections, section(settings.inline)] }
  })

  // While Claude writes, a block of text is held back from the engine, which would draw its source, and
  // drawn typeset in a row placed where the reply is being written. At its end the block goes on
  // unchanged, the engine draws it, and the row empties.
  on('turn.step', async function* ($, e, next) {
    const isDrawn = settings.live && e.agentId === undefined && (await $.session.surfaces()).includes('terminal')
    const how = isDrawn ? await drawing($) : undefined
    if (how?.kind !== 'images') return yield* next(e)
    type Held = { index: number; told: ReturnType<typeof teller>; chunks: Chunk<'turn.step'>[] }
    let held: Held | undefined
    let count = 0
    const release = async function* () {
      if (held === undefined) return
      const block = held
      held = undefined
      await block.told.finish()
      yield* block.chunks
      void update($, live, () => ({ id: '', text: '', isFirst: false })).catch(() => undefined)
    }
    try {
      for await (const chunk of next(e)) {
        if (held !== undefined && (chunk.kind === 'engine' || (chunk.kind === 'text' && chunk.index === held.index))) {
          held.chunks.push(chunk)
          if (chunk.kind === 'text') {
            held.told.add(chunk.text)
          }
          continue
        }
        yield* release()
        const id = `live-${e.turnId}-${e.index}-${count}`
        if (chunk.kind !== 'text' || !(await $.ui.place({ id }).catch(() => undefined))?.isPlaced) {
          yield chunk
          continue
        }
        const isFirst = count++ === 0
        const show = (text: string) => update($, live, () => ({ id, text, isFirst }))
        held = { index: chunk.index, told: teller($, { signal: next.signal, bytes: how.source === 'bytes', show }), chunks: [chunk] }
        held.told.add(chunk.text)
      }
    } catch (error) {
      // An interrupted reply keeps the text that had arrived.
      yield* release()
      throw error
    }
    yield* release()
  })

  on('ui.render', { component: 'Placed' }, async ($, e, next) => {
    if (e.surface !== 'terminal' || e.props.plugin !== $.plugin.name) return next(e)
    const now = await read($, live)
    if (now.id !== e.props.id || now.text.trim() === '') return next(e)
    const ui = $.ui.resolve(e)
    const { Box, Markdown, Text } = ui
    const how = await drawing($)
    const foreground = await currentColour($, next.signal)
    const isTypeset = how.kind === 'images' && foreground !== undefined && runsOf(now.text) <= MAX_FORMULAS
    const room = Math.max(8, (e.viewport?.columns ?? 80) - INDENT - 2)
    const pieces = piecesOf(now.text, settings.inline)
    const body = isTypeset
      ? pieces.map((await drawer($, ui, pieces, { room, foreground, bytes: how.source === 'bytes', clickable: false })).draw)
      : [<Markdown text={asText(now.text)} />]
    return (
      <Box flexDirection="row" marginTop={1}>
        <Box width={INDENT} flexShrink={0}>
          {now.isFirst && <Text>●</Text>}
        </Box>
        <Box flexDirection="column" rowGap={1} flexGrow={1} flexShrink={1}>
          {body}
        </Box>
      </Box>
    )
  })

  // Claude Code asks a /btw question in one piece. Here the same request is streamed, so the pane can show the
  // answer as it is written. A stream runs no tool, so a question that needs one goes on to Claude Code unchanged.
  on('model.fork', async ($, e, next) => {
    if (next.origin.plugin !== BTW || !settings.live) return next(e)
    const how = await drawing($)
    if (how.kind !== 'images') return next(e)
    const question = e.prompt.split('The question:\n').pop() ?? ''
    const said = (role: 'user' | 'assistant', text: string) => ({ role, content: [{ type: 'text' as const, text }] })
    const history = ((e as AsideRequest).history ?? []).flatMap(one => [said('user', one.question), said('assistant', one.answer)])
    const show = (text: string) => update($, aside, () => ({ question, text }))
    const told = teller($, { signal: next.signal, bytes: how.source === 'bytes', show })
    await show('')
    try {
      const reply = $.model.stream({ from: {}, prompt: [...history, said('user', e.prompt)], effort: e.effort }, { signal: next.signal })
      for await (const piece of reply) told.add(piece.text)
      const result = await reply.result
      if (result.isAnswered && !result.content?.some(block => block.type === 'tool_use')) {
        await told.finish()
        const { content, model, ...answer } = result
        return { value: { ...answer, toolUses: [] } }
      }
    } catch {
      // The engine refuses a stream it cannot make, and then answers the question its own way.
    }
    told.stop()
    await show('')
    return next(e)
  })

  // Claude Code's own /btw pane, with the math of its answers typeset and everything else left as it is.
  on('ui.render', { plugin: 'cc-plugin-btw', component: 'Pane' }, async ($, e, next) => {
    const tree = await next(e)
    if (e.surface !== 'terminal') return tree
    const how = await drawing($)
    const foreground = how.kind === 'images' ? await currentColour($, next.signal) : undefined
    const ui = $.ui.resolve(e)
    const { Box, Button, Markdown, Text } = ui
    const columns = Number((e.props as { bodyColumns?: unknown }).bodyColumns ?? e.viewport?.columns ?? 80)
    const room = Math.max(8, columns - BTW_MARGIN)
    const answer = async (text: string, name?: string) => {
      const pieces = piecesOf(text, settings.inline)
      if (pieces.every(piece => piece.kind === 'markdown')) return <Markdown text={inline(text)} />
      if (how.kind !== 'images' || foreground === undefined || runsOf(text) > MAX_FORMULAS) return <Markdown text={asText(text)} />
      const { draw } = await drawer($, ui, pieces, { room, foreground, bytes: how.source === 'bytes', clickable: name !== undefined && e.viewport?.isFullscreen === true, name })
      return (
        <Box flexDirection="column" rowGap={1}>
          {pieces.map(draw)}
        </Box>
      )
    }
    const now = await read($, aside)
    // More than one /btw chat can be open, so the text goes only to the pane that shows its question.
    const isHere = now.text !== '' && JSON.stringify(tree).includes(JSON.stringify(now.question))
    let answers = 0
    return redrawn(tree, async node => {
      if (node.type === 'Markdown' && typeof node.props?.text === 'string') {
        const { text } = node.props
        const name = `answer-${answers++}`
        return (
          <Box flexDirection="column" rowGap={1}>
            {await answer(text, name)}
            <Button key={`copy-${name}`} label="Copy the answer" plain onPress={copier($, text, 'Answer copied')}>
              <Text dimColor>⧉ copy</Text>
            </Button>
          </Box>
        )
      }
      if (node.type !== 'Progress' || !isHere) return undefined
      return (
        <Box flexDirection="row">
          <Box width={INDENT} flexShrink={0}>
            <Text>●</Text>
          </Box>
          <Box flexDirection="column" flexGrow={1} flexShrink={1}>
            {await answer(now.text)}
          </Box>
        </Box>
      )
    })
  })

  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    if (e.surface !== 'terminal') return next(e)
    const parts = segments(e.props.text)
    const inlines = parts.flatMap(part => (part.kind === 'text' ? inlineMath(part.text) : []))
    const displays = parts.flatMap(part => (part.kind === 'math' ? [part.tex] : []))
    if (inlines.length + displays.length === 0) return next(e)
    const how = await drawing($)
    if (how.kind === 'text' || runsOf(e.props.text) > MAX_FORMULAS) {
      return next({ ...e, props: { ...e.props, text: asText(e.props.text) } })
    }

    const pieces = piecesOf(e.props.text, settings.inline)
    if (pieces.every(piece => piece.kind === 'markdown')) {
      const text = inline(e.props.text)
      return next(text === e.props.text ? e : { ...e, props: { ...e.props, text } })
    }

    const ui = $.ui.resolve(e)
    const { Box, Text } = ui
    const room = Math.max(8, (e.viewport?.columns ?? 80) - INDENT - 2)
    const foreground = await currentColour($, next.signal)
    if (foreground === undefined) return next(e)

    const { draw, pictures } = await drawer($, ui, pieces, { room, foreground, bytes: how.source === 'bytes', clickable: e.viewport?.isFullscreen === true })

    if (e.requestId !== undefined) {
      replies.delete(e.requestId)
      replies.set(e.requestId, { pieces, pictures })
      const [oldest] = replies.keys()
      if (replies.size > 200 && oldest !== undefined) replies.delete(oldest)
    }
    // The engine draws the reply's opening text itself, so the bullet and its spacing stay its own.
    const first = pieces[0]
    if (first?.kind === 'markdown') {
      const head = await next({ ...e, props: { ...e.props, text: first.text } })
      return (
        <Box flexDirection="column" rowGap={1}>
          {head}
          <Box flexDirection="column" rowGap={1} paddingLeft={INDENT}>
            {pieces.slice(1).map(draw)}
          </Box>
        </Box>
      )
    }
    return (
      <Box flexDirection="row" marginTop={1}>
        <Box width={INDENT} flexShrink={0}>
          {e.props.isFirstOfReply && <Text>●</Text>}
        </Box>
        <Box flexDirection="column" rowGap={1} flexGrow={1} flexShrink={1}>
          {pieces.map(draw)}
        </Box>
      </Box>
    )
  })
}
