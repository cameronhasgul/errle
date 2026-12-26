/* What a fix has to do, and the Python and JavaScript that test it. Java, C++, C# and Go are in compile.js.
   `names` is what the player sees after a run, in the same order as the checks. Server only. */
  const s = String.raw, CHECKS = {
    "example": {
      names: ["Exactly £50 gets free delivery", "£49.99 still pays £4"],
      python: s`
@check
def _(): return load().delivery_for(50) == 0
@check
def _(): return load().delivery_for(49.99) == 4`,
      javascript: s`
const cost = total => load({}, "deliveryFor").deliveryFor(total);
await check(() => cost(50) === 0);
await check(() => cost(49.99) === 4);` }
  };

  // ---- running code ----
  // Takes [{name, text}] and gives {syntax} or {pass: [true, false], error}.
  const PYTHON = s`
import json as _json, copy, math, threading, collections
from collections import defaultdict
from types import SimpleNamespace
def _judge(files_json, checks):
    files = _json.loads(files_json)
    for f in files:
        try: compile(f["text"], f["name"], "exec")
        except SyntaxError as e: return _json.dumps({"syntax": f"{f['name']} line {e.lineno}: {e.msg}"})
    class O(SimpleNamespace):
        __hash__ = object.__hash__
    O.__name__ = "Record"
    Rec = O
    class Oops(Exception): pass
    def replace(p, **new): return O(**{**vars(p), **new})
    def load(**env):
        ns = dict(log=lambda *a: None, defaultdict=defaultdict, copy=copy, math=math, replace=replace, clock=O(seconds=lambda: 0))
        for n in ("Timeout", "PaymentFailed", "NotEnoughMoney", "OverLimit", "CheckByHand"): ns[n] = type(n, (Exception,), {})
        ns.update(env)
        if "bank" in env: ns["Timeout"] = Timeout
        for f in files: exec(compile(f["text"], f["name"], "exec"), ns)
        return SimpleNamespace(**{k: v for k, v in ns.items() if k.isidentifier()})
    class Timeout(Exception): pass
    out, error = [], []
    def check(fn):
        try: out.append(bool(fn()))
        except Exception as e:
            out.append(False)
            where = ""; t = e.__traceback__
            while t:
                if any(t.tb_frame.f_code.co_filename == f["name"] for f in files): where = f"{t.tb_frame.f_code.co_filename} line {t.tb_lineno}: "
                t = t.tb_next
            error.append(where + type(e).__name__ + (f": {e}" if str(e) else ""))
        return fn
    exec(checks, dict(O=O, Rec=Rec, Oops=Oops, Timeout=Timeout, load=load, check=check, threading=threading))
    return _json.dumps({"pass": out, "error": error[0] if error else ""})
`;
  module.exports = { CHECKS, PYTHON };
