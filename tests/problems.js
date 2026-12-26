// Checks every problem in every language: as given it must fail, with our fix it must pass, and
// with any one of the fixes left out it must still fail.
// JavaScript needs nothing extra. The rest use the compilers on this machine: python3, javac, g++, dotnet, go.
// `npm test` does JavaScript and Python. `node tests/problems.js java go` does the ones you name, `all` does every one.
const box = require("./fake-compiler.js"), args = process.argv.slice(2);
box.server.listen(0, async () => {
  process.env.COMPILER_URL = "http://127.0.0.1:" + box.server.address().port;
  const RC = require("../server/puzzles.js"), { CHECKS } = require("../server/checks.js"), judge = require("../server/judge.js");
  const langs = args[0] === "all" ? Object.keys(RC.LANGS) : args.length ? args : ["javascript", "python"], jobs = RC.PUZZLES.flatMap(p => langs.map(l => [p, l])); let bad = 0, good = 0;
  await Promise.all([0, 1].map(async () => { while (jobs.length) {
    const [p, l] = jobs.shift(), c = RC.load(p.id, l), given = c.files.map(f => ({ name: f.name, text: f.lines.join("\n") })), fixed = c.files.map(f => [...f.lines]), n = CHECKS[p.id].names.length;
    [...c.fixes].reverse().forEach(g => fixed[g.f].splice(g.i, g.n, g.text));
    const a = await judge(p.id, l, given), b = await judge(p.id, l, fixed.map((x, i) => ({ name: given[i].name, text: x.join("\n") })));
    // Fixing only part of it must not be enough.
    let part = ""; for (let i = 0; i < c.fixes.length && c.fixes.length > 1; i++) { const x = c.files.map(f => [...f.lines]); [...c.fixes].reverse().forEach(g => g !== c.fixes[i] && x[g.f].splice(g.i, g.n, g.text)); const r = await judge(p.id, l, x.map((y, j) => ({ name: given[j].name, text: y.join("\n") }))); if (r.pass?.length === n && r.pass.every(Boolean)) part += " " + (i + 1); }
    if (part) { bad++; console.log("WRONG", l, p.id, "passes without fix" + part); continue; }
    if (a.pass?.length === n && a.pass.filter(x => !x).length >= (p.bugs || 1) && b.pass?.length === n && b.pass.every(Boolean)) good++;
    else { bad++; console.log("WRONG", l, p.id, "given", JSON.stringify(a), "fixed", JSON.stringify(b)); }
  } }));
  console.log(`${good} right, ${bad} wrong`); process.exit(bad ? 1 : 0);
});
