"""python3 tests/viewer_test.py: the viewer's parsing, its safety check, and the Gemini hook."""
import importlib.machinery, importlib.util, json, os, subprocess, sys, tempfile

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
loader = importlib.machinery.SourceFileLoader("viewer", os.path.join(root, "bin", "trmnl-latex"))
v = importlib.util.module_from_spec(importlib.util.spec_from_loader("viewer", loader))
loader.exec_module(v)

text = "Let $x^2$ and **bold $y$**, `$no$`, $5 and $10.\n\n$$a\n\n+b$$\n\n```\n$$c$$\n```"
assert list(v.wanted([text])) == [(r"\(x^2\)", "inline"), (r"\(y\)", "inline"), ("\\[ a\n+b \\]", "display")]
assert v.is_safe(r"\[ \frac{a}{b} \begin{pmatrix}1\end{pmatrix} \]")
for bad in (r"\input{/etc/passwd}", r"\def\x{}", "^^5cinput", r"\begin{filecontents}", r"\begin {x}"):
    assert not v.is_safe(bad), bad


class NoPictures:
    def cells(self, tex, mode, room):
        return (3, ["###"] * (1 if mode == "inline" else 2))


page = v.Page(20)
page.reply("one two $x$ three four five\n\n$$y$$", NoPictures())
assert page.spots[0] == [(8, 11, "$x$")]
assert page.spots[3] == [(0, 5, "$$y$$")] == page.spots[4], page.spots

with tempfile.TemporaryDirectory() as tmp:
    path = os.path.join(tmp, "r.jsonl")
    say = lambda text, phase, role="assistant": json.dumps({"type": "response_item", "payload": {
        "type": "message", "role": role, "phase": phase, "content": [{"type": "output_text", "text": text}]}})
    with open(path, "w") as f:
        f.write("\n".join([say("working", "commentary"), say("so $x$", "commentary"), say("q", None, "user"), say("done", "final_answer"), '{"half']))
    assert v.codex_replies(path) == ["so $x$", "done"]

    hook = os.path.join(root, "gemini", "hooks", "save-reply.py")
    for n in range(22):
        ran = subprocess.run([sys.executable, hook], input=json.dumps({"prompt_response": f"$x_{n}$ ı"}), text=True,
                             capture_output=True, env={**os.environ, "XDG_CACHE_HOME": tmp})
        assert json.loads(ran.stdout) == {}
    log = os.path.join(tmp, "trmnl-latex", "gemini.jsonl")
    got = v.SOURCES["gemini"][1](log)
    assert (len(got), got[-1]) == (20, "$x_21$ ı") and os.stat(log).st_mode & 0o777 == 0o600
print("viewer tests passed")
