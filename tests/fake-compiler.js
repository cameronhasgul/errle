// Stands in for Compiler Explorer using the compilers on this machine, so everything can be tested offline.
const http = require("http"), fs = require("fs"), os = require("os"), path = require("path"), { spawnSync, execFile } = require("child_process");
const sh = (cmd, args, cwd, ms = 60000) => new Promise(ok => execFile(cmd, args, { cwd, timeout: ms, maxBuffer: 1e7 }, (e, out, err) => ok({ code: e ? (e.code ?? 1) : 0, signal: e?.signal || "", out, err })));
let net; function dotnet() {
  if (net) return net; const root = spawnSync("dotnet", ["--list-sdks"]).stdout.toString().match(/^(\S+) \[(.+)\]/m), base = path.dirname(root[2]), app = path.join(base, "shared/Microsoft.NETCore.App"), v = fs.readdirSync(app).sort().at(-1);
  return net = { csc: path.join(root[2], root[1], "Roslyn/bincore/csc.dll"), v, refs: fs.readdirSync(path.join(app, v)).filter(f => /^(System.*|mscorlib|netstandard)\.dll$/.test(f) && !/Native/.test(f)).map(f => "-r:" + path.join(app, v, f)) };
}
module.exports = async ({ compiler, code }) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "wb")), w = (f, t) => fs.writeFileSync(path.join(d, f), t); let c, r;
  try {
    if (compiler.startsWith("gcc")) { w("prog.cc", code); c = await sh("g++", ["-std=gnu++20", "-pthread", "prog.cc", "-o", "prog"], d); if (!c.code) r = await sh("./prog", [], d, 5000); }
    if (compiler.startsWith("python")) { w("prog.py", code); c = { code: 0, out: "", err: "" }; r = await sh("python3", ["prog.py"], d, 8000); if (r.signal === "SIGALRM") { r.err = "Program terminated with signal SIGALRM (14)"; r.signal = ""; } }
    if (compiler.startsWith("openjdk")) { w("prog.java", code); c = await sh("javac", ["-encoding", "UTF-8", "prog.java"], d); if (!c.code) r = await sh("java", ["Main"], d, 8000); }
    if (compiler.startsWith("go")) { w("prog.go", code); c = await sh("go", ["build", "-o", "prog", "prog.go"], d); if (!c.code) r = await sh("./prog", [], d, 5000); }
    if (compiler.startsWith("dotnet")) { const n = dotnet(); w("prog.cs", code); w("p.runtimeconfig.json", JSON.stringify({ runtimeOptions: { framework: { name: "Microsoft.NETCore.App", version: n.v } } })); c = await sh("dotnet", [n.csc, "-nologo", "-out:p.dll", "prog.cs", ...n.refs], d); if (!c.code) r = await sh("dotnet", ["p.dll"], d, 8000); }
    return { status: String(r?.code ?? c.code), signal: r?.signal || "", compiler_output: c.code ? c.out : "", compiler_error: c.err, program_output: r?.out || "", program_error: (r?.err || "").replace(/^Picked up.*\n/gm, "") };
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
};
const lines = s => s.replace(/\n$/, "").split("\n").map(text => ({ text }));
const server = http.createServer((q, s) => { let b = ""; q.on("data", c => b += c).on("end", async () => {
  const j = JSON.parse(b), r = await module.exports({ compiler: { python: "python", java: "openjdk", "c++": "gcc", csharp: "dotnet", go: "go" }[j.lang], code: j.source }), ran = !!(r.program_output || r.program_error || r.signal || !(r.compiler_error + r.compiler_output));
  s.end(JSON.stringify({ didExecute: ran, timedOut: !!r.signal, stdout: lines(r.program_output), stderr: ran ? lines(r.program_error) : [{ text: "Build failed" }], buildResult: { stdout: lines(r.compiler_output), stderr: lines(r.compiler_error) } }));
}); });
if (require.main === module) server.listen(+process.env.PORT || 8200);
module.exports.server = server;
