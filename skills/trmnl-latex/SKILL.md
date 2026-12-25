---
name: trmnl-latex
description: Set up, adjust or troubleshoot typeset LaTeX math in the terminal, in Claude Code or with the trmnl-latex viewer for Codex CLI and Gemini CLI. Use when the user says that formulas show as source, as Unicode or too small in the terminal, that clicking a formula does not copy it, or asks to install, resize or configure trmnl-latex.
---

# trmnl-latex

The plugin's mod draws the LaTeX math of a reply as pictures. This skill is for setting it up and for finding out why it does not draw. It is not needed to write math.

## Size

Only the user can run these commands, so give them the one that fits:

- `/math-size 1.4`: inline math
- `/math-size display 1.5`: display math
- `/math-size reset`: back to the settings

An inline formula is at most one text row tall. If a fraction stays small at a larger size, move it to display math (`$$...$$`).

## Find the cause

Check in this order, and stop at the first that fails.

1. **Terminal.** Pictures need kitty or Ghostty, outside tmux and screen. Check `echo "$TERM $TERM_PROGRAM ${TMUX:+tmux}"`.
2. **Tools.** Run `bash "${CLAUDE_PLUGIN_ROOT}/bin/render.sh" --check`. It prints what is missing and prints nothing when all is there. The README lists the install command for each system. Ask before you install packages.
3. **Two plugins.** Run `claude plugin list`. `latex-math` and `trmnl-latex` must not both be enabled.
4. **One formula.** When a line under the source starts with `not rendered:`, it gives the reason. Write the formula again with standard LaTeX and amsmath commands and no macros.
5. **Tables, headings and quotes.** Inline math there is Unicode text by design.

## A click does not copy

Clicks reach the plugin only in the fullscreen layout. Ask the user to run `/tui fullscreen`. A change to the plugin or its settings needs a restart of Claude Code.

## Codex CLI and Gemini CLI

These draw no pictures of their own for math, so `trmnl-latex codex` or `trmnl-latex gemini` shows their replies in a second window. The README has the install steps. When the viewer says that it waits for a reply:

- Codex: check that `$CODEX_HOME` (or `~/.codex`) has a `sessions` folder. With several accounts, start the viewer with the same `CODEX_HOME` as Codex.
- Gemini: the extension in `gemini/` must be linked, and only replies finished after that are shown.
