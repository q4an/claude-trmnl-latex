# term-latex

Typeset LaTeX math in the replies of Claude Code, inside the terminal. Click a formula to copy its LaTeX source.

term-latex is a fork of [claude-latex-math](https://github.com/atomashevic/claude-latex-math) by Aleksandar Tomasevic, version 0.4.0. The renderer, the parser and the safety checks are that project's work. This fork adds:

- **Click to copy.** In the fullscreen layout, a click on a formula puts its source (`$...$` or `$$...$$`) on the clipboard.
- **`/math-size`.** Sets the size of inline and display math. The formulas on screen are drawn again at once, and the size is kept for later sessions.
- **A size for inline math.** The original scales display math only.
- **A skill** that helps Claude set the plugin up and find out why math is not drawn.

## Requirements

- A Claude Code version that runs mods. This fork is tested with 2.1.357.
- [kitty](https://sw.kovidgoyal.net/kitty/) or [Ghostty](https://ghostty.org). Other terminals get Unicode text. tmux and screen are not supported.
- `latex`, `dvipng` and `kpsewhich` from TeX Live, with `amsmath`, `amssymb`, `mathtools`, `bm` and `preview`.
- ImageMagick, `bash` and `awk`.

| System | Command |
| --- | --- |
| Arch Linux | `sudo pacman -S texlive-bin texlive-basic texlive-latex texlive-latexrecommended texlive-latexextra imagemagick` |
| Debian, Ubuntu | `sudo apt install texlive-latex-recommended dvipng preview-latex-style imagemagick` |
| macOS | `brew install --cask basictex`, `sudo tlmgr install dvipng preview mathtools`, `brew install imagemagick` |

This fork is tested on Arch Linux with kitty only. Windows is not supported.

## Install

```bash
claude plugin marketplace add q4an/term-latex
claude plugin install term-latex@term-latex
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
| `promptSection` | `true`, `false` | `true` | Tells Claude that math is typeset |
| `cacheSizeMB` | 1 to 10000 | 100 | Limit of the picture cache |

## Limits

- An inline formula is at most one text row tall. A fraction or a tall index is pressed back into the row, whatever the size. Put tall formulas in display math.
- A click copies the whole formula. A part of it cannot be selected, because it is a picture.
- Inline math in a table, a heading or a quote is Unicode text and cannot be clicked.

## Privacy and safety

Everything runs on your computer. The plugin sends nothing over the network. It writes pictures to `~/.cache/term-latex/`, and it puts a formula on the clipboard only when you click it. A formula goes to LaTeX only when every command in it is on a list of known math commands (`hooks/commands.ts`).

## Develop

```bash
claude plugin validate .
claude plugin test .
bash tests/render.test.sh
```

## License

[MIT](LICENSE). Copyright of the original work: Aleksandar Tomasevic.
