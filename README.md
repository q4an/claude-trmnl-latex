# claude-trmnl-latex

Typeset LaTeX math in the replies of Claude Code, Codex CLI and Gemini CLI, inside the terminal. Click a formula to copy its LaTeX source.

| Agent | How it works |
| --- | --- |
| Claude Code | A plugin draws the formulas inside the reply |
| Codex CLI, Gemini CLI | A viewer, `trmnl-latex`, shows the replies typeset in a split beside the agent, because neither lets a plugin draw in its replies |

- **Click to copy.** A click on a formula puts its source (`$...$` or `$$...$$`) on the clipboard.
- **Sizes.** `/math-size` in Claude Code, `+` and `-` in the viewer.
- **Safe.** Only known math commands reach LaTeX, and nothing leaves your computer.

## Requirements

- For the Claude Code plugin: a version that runs mods. Tested with 2.1.357.
- For the viewer: Python 3.9 or later.
- [kitty](https://sw.kovidgoyal.net/kitty/) or [Ghostty](https://ghostty.org). Other terminals get Unicode text. tmux and screen are not supported.
- `latex`, `dvipng` and `kpsewhich` from TeX Live, with `amsmath`, `amssymb`, `mathtools`, `bm` and `preview`.
- ImageMagick, `bash` and `awk`.

| System | Command |
| --- | --- |
| Arch Linux | `sudo pacman -S texlive-bin texlive-basic texlive-latex texlive-latexrecommended texlive-latexextra imagemagick` |
| Debian, Ubuntu | `sudo apt install texlive-latex-recommended dvipng preview-latex-style imagemagick` |
| macOS | `brew install --cask basictex`, `sudo tlmgr install dvipng preview mathtools`, `brew install imagemagick` |

Tested on Arch Linux with kitty only. Windows is not supported.

## Claude Code

### Install

```bash
claude plugin marketplace add q4an/claude-trmnl-latex
claude plugin install trmnl-latex@trmnl-latex
```

If you have `latex-math` installed, disable it first, since both draw the same formulas:

```bash
claude plugin disable latex-math@claude-latex-math
```

Then restart Claude Code.

### Use

| To | Do this |
| --- | --- |
| Copy a formula | Click it. This needs the fullscreen layout: `/tui fullscreen` |
| Make inline math larger | `/math-size 1.4` |
| Make display math larger | `/math-size display 1.5` |
| See the sizes | `/math-size` |
| Go back to the sizes in the settings | `/math-size reset` |

A size is from 0.5 to 2. `/formul-boyut` is a Turkish alias of `/math-size`.

### Settings

Change them in `/config`.

| Option | Values | Default | What it does |
| --- | --- | --- | --- |
| `images` | `auto`, `on`, `off` | `auto` | `off` always writes Unicode text |
| `inline` | `image`, `unicode` | `image` | How inline math is drawn |
| `inlineScale` | 0.5 to 2 | 1 | Size of inline math |
| `scale` | 0.5 to 2 | 1 | Size of display math |
| `weight` | `normal`, `bold` | `normal` | Weight of the strokes |
| `promptSection` | `true`, `false` | `true` | Tells Claude that math is typeset |
| `cacheSizeMB` | 1 to 10000 | 100 | Limit of the picture cache |

### Limits

- An inline formula is at most one text row tall. A fraction or a tall index is pressed back into the row, whatever the size. Put tall formulas in display math.
- A click copies the whole formula. A part of it cannot be selected, because it is a picture.
- Inline math in a table, a heading or a quote is Unicode text and cannot be clicked.

## Codex CLI and Gemini CLI

Install the viewer:

```bash
git clone https://github.com/q4an/claude-trmnl-latex
cd claude-trmnl-latex
mkdir -p ~/.local/bin
ln -s "$PWD/bin/trmnl-latex" ~/.local/bin/trmnl-latex
```

For Gemini CLI, also link the extension. Its hook hands each finished reply to the viewer:

```bash
gemini extensions link ./gemini
```

Codex needs nothing more: the viewer reads its session files, in `$CODEX_HOME` or `~/.codex`.

Then run the viewer in a second terminal window, or in a split:

```bash
trmnl-latex codex            # in this window
trmnl-latex codex --split    # beside this window: kitty with allow_remote_control on
trmnl-latex gemini
trmnl-latex notes.md         # any Markdown file
```

| Key | What it does |
| --- | --- |
| Click | Copy the formula |
| `j` `k`, arrows, wheel, Space, `b` | Scroll |
| `n` `p` | Next and previous reply |
| `+` `-` | Size of the math |
| `q` | Quit |

The viewer follows the Codex session that was written to last, so with two sessions open it moves between them. The Gemini hook is written from the Gemini CLI documentation and is not yet tested in a live Gemini session.

## Privacy and safety

Everything runs on your computer. The plugin sends nothing over the network. It writes pictures to `~/.cache/trmnl-latex/`, the Gemini hook keeps the last 20 replies there in a file that only you can read, and it puts a formula on the clipboard only when you click it. A formula goes to LaTeX only when every command in it is on a list of known math commands (`hooks/commands.ts`).

## Develop

```bash
claude plugin validate .
claude plugin test .
bash tests/render.test.sh
python3 tests/viewer_test.py
```

## License

[MIT](LICENSE)
