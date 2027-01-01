# claude-trmnl-latex

Typeset LaTeX math in the replies of Claude Code, inside the terminal. Click a formula to copy its LaTeX source.

![A reply in the terminal: its formulas appear typeset while Claude writes, a click copies one, and a mouse selection is copied with its LaTeX](docs/demo.gif)

- **Typeset while Claude writes.** A formula appears when it is complete, and its source never shows.
- **In `/btw` too.** Answers in Claude Code's own `/btw` pane are typeset while they are being written.
- **Click to copy.** A click on a formula puts its source (`$...$` or `$$...$$`) on the clipboard.
- **Select to copy.** A mouse selection is copied with its formulas as LaTeX, ready for your notes.
- **Sizes.** `/math-size` sets the size of inline and display math.
- **Safe.** Only known math commands reach LaTeX, and nothing leaves your computer.

## Requirements

- A Claude Code version that runs mods. Tested with 2.1.357.
- [kitty](https://sw.kovidgoyal.net/kitty/) or [Ghostty](https://ghostty.org). Other terminals get Unicode text. tmux and screen are not supported.
- `latex`, `dvipng` and `kpsewhich` from TeX Live, with `amsmath`, `amssymb`, `mathtools`, `bm` and `preview`.
- ImageMagick, `bash` and `awk`.

| System | Command |
| --- | --- |
| Arch Linux | `sudo pacman -S texlive-bin texlive-basic texlive-latex texlive-latexrecommended texlive-latexextra imagemagick` |
| Debian, Ubuntu | `sudo apt install texlive-latex-recommended dvipng preview-latex-style imagemagick` |
| macOS | `brew install --cask basictex`, `sudo tlmgr install dvipng preview mathtools`, `brew install imagemagick` |

Tested on Arch Linux with kitty only. Windows is not supported.

## Install

```bash
claude plugin marketplace add q4an/claude-trmnl-latex
claude plugin install trmnl-latex@trmnl-latex
```

If you have `latex-math` installed, disable it first, since both draw the same formulas:

```bash
claude plugin disable latex-math@claude-latex-math
```

Then restart Claude Code.

## Use

| To | Do this |
| --- | --- |
| Copy a formula | Click it. This needs the fullscreen layout: `/tui fullscreen` |
| Copy text with its formulas | Select it with the mouse, in the fullscreen layout too. A message says when the LaTeX is on the clipboard |
| Ask a side question with typeset math | `/btw question`, as always. The pane keeps its own keys, follow-up questions and file reading |
| Copy from a `/btw` answer | Click `⧉ copy` under the answer for all of it, or click one formula. Clicks need the fullscreen layout |
| Make inline math larger | `/math-size 1.4` |
| Make display math larger | `/math-size display 1.5` |
| See the sizes | `/math-size` |
| Go back to the sizes in the settings | `/math-size reset` |

A size is from 0.5 to 2. `/formul-boyut` is a Turkish alias of `/math-size`.

## Settings

Change them in `/config`.

| Option | Values | Default | What it does |
| --- | --- | --- | --- |
| `images` | `auto`, `on`, `off` | `auto` | `off` always writes Unicode text |
| `inline` | `image`, `unicode` | `image` | How inline math is drawn |
| `inlineScale` | 0.5 to 2 | 1 | Size of inline math |
| `scale` | 0.5 to 2 | 1 | Size of display math |
| `weight` | `normal`, `bold` | `normal` | Weight of the strokes |
| `live` | `true`, `false` | `true` | Typesets a reply while it is being written |
| `copySelection` | `true`, `false` | `true` | Copies a mouse selection with its LaTeX |
| `promptSection` | `true`, `false` | `true` | Tells Claude that math is typeset |
| `cacheSizeMB` | 1 to 10000 | 100 | Limit of the picture cache |

## Limits

- An inline formula is at most one text row tall. A fraction or a tall index is pressed back into the row, whatever the size. Put tall formulas in display math.
- A click copies the whole formula. A part of it cannot be selected, because it is a picture.
- A selection gets its LaTeX when it lies in one reply and holds at least one word. When the same words stand in the reply twice, beside different formulas, the copy stays as Claude Code made it. To copy one formula alone, click it.
- At the edge of a selection the plugin cannot always tell whether a formula was selected. Then it includes the formula.
- Inline math in a table, a heading or a quote is Unicode text and cannot be clicked.
- After a tool call, Opus and Sonnet can send the whole text of a reply at once, with or without this plugin. The plugin then shows it line by line as its formulas are drawn, but it cannot show text before it arrives.
- A `/btw` answer that needs to read files appears only when it is complete, and asking it costs one extra model request.
- Math in `/btw` relies on the pane of Claude Code 2.1.357. In a version that changes that pane, the math may show as source.

## Privacy and safety

Everything runs on your computer. The plugin sends nothing over the network. It writes pictures to `~/.cache/trmnl-latex/`, and it writes to the clipboard only when you click a formula or select text that holds one. After such a selection it reads the clipboard for up to 10 seconds, with `wl-paste`, `pbpaste` or `xclip`, to replace the copy that Claude Code made and nothing else. `copySelection` turns that off. A formula goes to LaTeX only when every command in it is on a list of known math commands (`hooks/commands.ts`).

## Develop

```bash
claude plugin validate .
claude plugin test .
bash tests/render.test.sh
```

## License

[MIT](LICENSE)
