// Runs a player's code against the checks and says which ones passed. Nothing here runs their code directly on this
// server. JavaScript runs in QuickJS, a separate small engine with no files or network, a 32 MB limit and a 2 second
// limit. The other languages are sent to Compiler Explorer (godbolt.org), a free public compiler. Set COMPILER_URL to
// use another server that speaks the same format.
const { randomBytes } = require("crypto"), { CHECKS, PYTHON } = require("./checks.js"), { program, tidy, read } = require("./compile.js"), quick = require("./vendor/quickjs.js");
const HOST = process.env.COMPILER_URL || "https://godbolt.org";
const COMPILERS = { python: ["python313", "python", ""], java: ["java2200", "java", "-Xlint:none"], cpp: ["g142", "c++", "-std=gnu++20 -pthread"], csharp: ["dotnet80csharpcoreclr", "csharp", ""], go: ["gl1257", "go", ""] };
const text = l => (l || []).map(x => x.text).join("\n").replace(/\u001b\[[0-9;]*[mK]/g, "");

// Gives {syntax}, {slow}, {down} or {pass: [true, false], error}.
module.exports = async (id, lang, files) => {
  const n = CHECKS[id].names.length;
  if (lang === "javascript") return js(files, CHECKS[id].javascript, n);
  const mark = "@" + randomBytes(12).toString("hex"), [compiler, name, args] = COMPILERS[lang];
  const { code, starts } = lang === "python" ? { code: `${PYTHON}\nimport signal\nsignal.alarm(5)\nprint("\\n${mark}" + _judge(${JSON.stringify(JSON.stringify(files))}, ${JSON.stringify(CHECKS[id].python)}))` } : program(id, lang, files, mark);
  let o;
  try {
    const r = await fetch(`${HOST}/api/compiler/${compiler}/compile`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, signal: AbortSignal.timeout(50000),
      body: JSON.stringify({ source: code, lang: name, allowStoreCodeDebug: false, options: { userArguments: args, compilerOptions: { executorRequest: true }, filters: { execute: true }, tools: [], libraries: [] } }) });
    if (!r.ok) throw new Error("compiler answered " + r.status);
    o = await r.json();
  } catch (e) { console.error(String(e)); return { down: true }; }
  const out = text(o.stdout), died = text(o.stderr).trim();
  if (!o.didExecute) {
    const said = text(o.buildResult?.stderr) + "\n" + text(o.buildResult?.stdout);
    if (lang === "python" || o.buildResult?.timedOut || !/error|:\d+: /i.test(said)) { console.error("no build: " + said.slice(0, 200)); return { down: true }; }
    return { syntax: tidy(said, lang, files, starts) };
  }
  if (o.timedOut || /SIGALRM/.test(died)) return { slow: true, pass: [] };
  if (lang === "python") {
    const line = out.split("\n").find(l => l.startsWith(mark));
    try { const r = JSON.parse(line.slice(mark.length)); if (r.syntax || r.pass.length === n) return r; } catch {}
    return { pass: Array(n).fill(false), error: "Your code stopped the program before the checks finished." };
  }
  const r = read(out, mark);
  if (r.slow) return { slow: true, pass: [] };
  if (r.pass.length > n) r.pass = [];
  while (r.pass.length < n) { r.pass.push(false); r.error ||= died.split("\n")[0].slice(0, 300) || "Your code stopped the program before the checks finished."; }
  return { pass: r.pass, error: r.error };
};

// The part that runs inside QuickJS. `report` is only handed to the checks, not to the player's code.
const INSIDE = String.raw`(files, checks, report) => {
  const make = Function, AsyncFunction = (async () => {}).constructor, timers = [];
  globalThis.setTimeout = (f, ms = 0) => { timers.push([ms, f]); };
  globalThis.structuredClone ??= x => { const seen = new Map(), copy = v => { if (typeof v !== "object" || !v) return v; if (seen.has(v)) return seen.get(v); if (v instanceof Date) return new Date(+v);
    if (v instanceof Map) { const m = new Map(); seen.set(v, m); v.forEach((b, a) => m.set(copy(a), copy(b))); return m; } if (v instanceof Set) { const m = new Set(); seen.set(v, m); v.forEach(a => m.add(copy(a))); return m; }
    const o = Array.isArray(v) ? [] : {}; seen.set(v, o); for (const k of Object.keys(v)) o[k] = copy(v[k]); return o; }; return copy(x); };
  globalThis.console ??= { log() {}, error() {}, warn() {}, info() {} };
  for (const f of files) try { new make(f.text); } catch (e) { const m = /:(\d+)/.exec(e.stack || ""); report("syntax", f.name + (m && m[1] > 2 ? " line " + (m[1] - 2) : "") + ": " + e.message); return () => 0; }
  const src = files.map(f => f.text).join("\n");
  const load = (env, names) => { env = { log() {}, clock: { seconds: () => 0 }, OverLimit: Error, ...env }; return new make(...Object.keys(env), '"use strict";' + src + "\nreturn {" + names + "};")(...Object.values(env)); };
  const say = e => e && e.name ? e.name + ": " + e.message : String(e);
  const check = async fn => { let ok = false, why = ""; try { ok = !!(await fn()); } catch (e) { why = say(e); } report("check", ok, why); };
  new AsyncFunction("load", "check", checks)(load, check).catch(e => report("error", say(e))).then(() => report("end"));
  return () => { if (!timers.length) return 0; timers.sort((a, b) => a[0] - b[0]); const [ms, f] = timers.shift(); for (const t of timers) t[0] -= ms; f(); return 1; };
}`;
async function js(files, checks, n) {
  const rt = (await quick()).newRuntime(), until = Date.now() + 2000; let late = false;
  rt.setMemoryLimit(32 << 20); rt.setMaxStackSize(512 << 10); rt.setInterruptHandler(() => late = Date.now() > until);
  const vm = rt.newContext(), pass = [], bin = []; let syntax = "", error = "", end = false;
  const h = x => (bin.push(x), x), get = r => { if (r.error) { const e = vm.dump(r.error); r.error.dispose(); throw e; } return h(r.value); };
  try {
    const report = h(vm.newFunction("report", (kind, a, b) => { const k = vm.getString(kind); if (k === "syntax") syntax = vm.getString(a); else if (k === "check") { pass.push(vm.dump(a) === true); error ||= vm.getString(b); } else if (k === "error") error ||= vm.getString(a); else end = true; }));
    const tick = get(vm.callFunction(get(vm.evalCode(`(${INSIDE})`)), vm.undefined, get(vm.evalCode(`(${JSON.stringify(files)})`)), h(vm.newString(checks)), report));
    while (!syntax && !end && !late) { const r = rt.executePendingJobs(); if (r.error) { r.error.dispose(); break; } if (end || !vm.dump(get(vm.callFunction(tick, vm.undefined)))) if (!rt.hasPendingJob()) break; }
  } catch (e) { error ||= e?.message || String(e); }
  // A runtime that ran out of memory can refuse to close. It's thrown away either way.
  finally { try { bin.reverse().forEach(x => x.alive && x.dispose()); vm.dispose(); rt.dispose(); } catch { quick.reset(); } }
  if (syntax) return { syntax: syntax.slice(0, 300) };
  if (late) return { slow: true, pass: [] };
  if (pass.length > n) pass.length = 0;
  while (pass.length < n) pass.push(false);
  return { pass, error: error.slice(0, 300) };
}
