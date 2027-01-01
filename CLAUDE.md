# claude-trmnl-latex

A Claude Code plugin that typesets LaTeX math in the terminal (kitty and Ghostty). README.md is for users; this file is for whoever changes the code.

## Checks

Run all four before a commit:

```sh
claude plugin test .
npx --yes -p typescript@5 tsc -p . --noEmit
bash tests/render.test.sh      # needs LaTeX, dvipng and ImageMagick
claude plugin validate .
```

`validate` warns that this file is not loaded for the plugin's users. That is intended: it is for work on this repository.

`tsc` needs `.claude-plugin/types/` and its `tsconfig.json`. Claude Code writes them when it loads the plugin with `claude --plugin-dir .`, and git ignores them.

The tests mock the engine, so they do not show that something is drawn. After a change to drawing or streaming, also try it in a real session: `claude --plugin-dir .` in kitty.

## Where things are

- `hooks/register.tsx`: every hook. `teller()` shows a text while it is written, `reveal()` shows one that is complete, and `drawer()` turns pieces into elements.
- `hooks/live.ts`: which part of an unfinished text can be shown.
- `hooks/pieces.ts`, `math.ts`, `flow.ts`, `unicode.ts`: from Markdown to pieces.
- `hooks/guard.ts`, `commands.ts`: which LaTeX may run. `tools/commands.py` generates `commands.ts`.
- `bin/render.sh`: one formula to one PNG, cached in `~/.cache/trmnl-latex`.
- `types/index.d.ts`: the contract of each `$.state` value.

## Rules

- `/btw` stays Claude Code's own command and pane. Do not add a command or a pane for it.
- Names, messages and docs are in plain English.
- LaTeX can read files. Never pass a formula to `render.sh` that `guard.ts` did not accept.
- A release raises `version` in `.claude-plugin/plugin.json`. Without that, installed copies do not update.

## What is easy to get wrong

- A hook must be a function literal at its `on(...)` call, or the module does not load.
- `ui.render` on `{ component: 'Pane' }` hears this plugin's own panes only. The `/btw` pane needs `{ plugin: 'cc-plugin-btw', component: 'Pane' }`. It depends on how Claude Code builds that pane (seen in 2.1.357).
- `$.model.stream` runs no tool. A `/btw` question that needs one must go on with `next(e)`.
- After a tool call, Opus and Sonnet can send the whole text at once, with no plugin loaded too. That is not a fault of the streaming code; measure with Haiku.
- At most `MAX_RUNS` formulas are drawn at once. With 20 at once, one formula took 1.4 s and not 0.4 s, and everything after it waited.
- In tests, `$.ui.mount` waits for the drawing. Start a slow formula through `turn.step`, not through the mount.

## The demo

`docs/demo.gif` is a real recording: kitty in a headless sway, frames from `grim`, joined by ffmpeg. Use Haiku and an empty `XDG_CACHE_HOME`, keep the real speed, and check that no account or folder name is visible.
