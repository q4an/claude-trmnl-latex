#!/usr/bin/env python3
"""AfterAgent hook: keeps the last 20 replies, readable by the user alone, for `trmnl-latex gemini`."""
import json, os, sys

try:
    text = json.load(sys.stdin).get("prompt_response")
    if isinstance(text, str) and text.strip():
        folder = os.path.join(os.environ.get("XDG_CACHE_HOME") or os.path.expanduser("~/.cache"), "trmnl-latex")
        os.makedirs(folder, exist_ok=True)
        path = os.path.join(folder, "gemini.jsonl")
        lines = open(path, encoding="utf-8").read().splitlines()[-19:] if os.path.exists(path) else []
        fd = os.open(path + ".tmp", os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with open(fd, "w", encoding="utf-8") as f:
            f.write("\n".join([*lines, json.dumps({"text": text})]) + "\n")
        os.replace(path + ".tmp", path)
except (OSError, ValueError, AttributeError) as error:
    print(f"trmnl-latex: {error}", file=sys.stderr)
print("{}")  # Gemini CLI reads JSON from a hook's stdout; an empty object changes nothing.
