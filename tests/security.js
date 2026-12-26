// Plays as a cheat against the public version of the site: node tests/security.js
const { spawn } = require("child_process"), fs = require("fs"), os = require("os"), path = require("path"), http = require("http"), { randomBytes } = require("crypto"), RC = require("../server/puzzles.js"), { CHECKS } = require("../server/checks.js"), box = require("./fake-compiler.js");
const PORT = 3977, U = `http://127.0.0.1:${PORT}/`, SCORES = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "rc")), "s.json"), today = RC.dayNumber(), id = RC.idFor(today), P = RC.puzzle(id); let bad = 0;
const is = (what, ok, more) => { if (!ok) bad++; console.log(ok ? "ok   " : "WRONG", what, ok ? "" : more ?? ""); }, pid = () => randomBytes(16).toString("hex");
const get = p => fetch(U + p).then(async r => ({ s: r.status, t: await r.text(), h: r.headers })), play = b => fetch(U + "api/play", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }).then(async r => { const t = await r.text(); return { s: r.status, t, j: JSON.parse(t) }; });
// Everything that would give a problem away. Fixes shorter than this could match by accident.
const secrets = p => [p.answer, ...p.clues, ...CHECKS[p.id].names, ...Object.values(p.fix).flatMap(f => f.split("\n").map(x => x.trim()).filter(x => x.length > 24))], leaks = (t, p) => secrets(p).filter(x => t.includes(x) || t.includes(JSON.stringify(x).slice(1, -1)));
const files = (l, fix) => { const c = RC.load(id, l), x = c.files.map(f => [...f.lines]); if (fix) [...c.fixes].reverse().forEach(g => x[g.f].splice(g.i, g.n, g.text)); else x[0].push(l === "python" ? "# x" : "// x"); return x.map(a => ({ text: a.join("\n") })); };
box.server.listen(0, () => { const dev = spawn("node", [path.join(__dirname, "../dev.js")], { env: { ...process.env, PORT, SCORES, PUBLIC: "1", RC_LOCAL: "", COMPILER_URL: "http://127.0.0.1:" + box.server.address().port }, stdio: ["ignore", "pipe", "inherit"] });
dev.stdout.once("data", async () => { try {
  for (const f of ["", ...fs.readdirSync(path.join(__dirname, "../public")), "vendor/codemirror.js"].filter(f => f !== "vendor")) { const r = await get(f); is("nothing given away in /" + f, r.s === 200 && !RC.PUZZLES.some(p => leaks(r.t, p).length || r.t.includes(p.title)), r.s); }
  for (const f of ["server/puzzles.js", "server/checks.js", "../server/puzzles.js", "..%2fserver%2fpuzzles.js", "%2e%2e/server/puzzles.js", "vendor/..%2f..%2fserver/puzzles.js", "puzzles.js", "checks.js", ".local-scores.json", "dev.js", "api/play.js", "tests/problems.js", "public/../server/puzzles.js"]) is("can't fetch " + f, await new Promise(ok => http.get({ host: "127.0.0.1", port: PORT, path: "/" + f }, r => { r.resume(); ok(r.statusCode === 404); })));
  is("database isn't open", (await fetch(U + "local-db/pipeline", { method: "POST", body: "[]" })).status === 401);
  const b = await get("api/puzzle"); is("before starting: no hints, answer or code", !leaks(b.t, P).length && !b.t.includes(RC.load(id, "java").files[0].lines[0]), leaks(b.t, P));
  is("tomorrow is refused", (await get("api/puzzle?day=" + (today + 1))).s === 404 && (await play({ action: "start", pid: pid(), day: today + 1, lang: "go" })).s === 400);
  is("the list has no future titles", JSON.parse((await get("api/puzzle?list=1")).t).list.every(x => x.n < today));
  const a = pid(), g = { pid: a, day: today, lang: "javascript" };
  is("can't run before starting", (await play({ ...g, action: "run", files: files("javascript", true) })).s === 404);
  let r = await play({ ...g, action: "start" }); is("after starting: code, but no hints or answer", r.s === 200 && r.j.files.length > 0 && r.j.game.ranked && !leaks(r.t, P).length && !/@[@~=]"/.test(r.t), leaks(r.t, P));
  r = await play({ ...g, action: "run", files: files("javascript"), won: true, runs: 1, secs: 0, score: 9999 }); is("claiming a win does nothing; one hint after one failed run", !r.j.game.won && r.j.game.clues.length === 1 && !r.j.game.answer && !r.t.includes(P.clues[1]));
  r = await play({ ...g, action: "start" }); is("starting again doesn't reset the clock or runs", r.j.game.runs.length === 1);
  is("replays are refused", (await play({ ...g, action: "again" })).s === 403);
  r = await play({ ...g, action: "start", lang: "python", from: "javascript" }); is("can't swap language after a run to get new runs", r.j.game.runs.length === 0 && !r.j.game.ranked);
  for (let i = 0; i < 3; i++) r = await play({ ...g, action: "run", files: files("javascript") }); is("four failed runs end it, then the answer shows", r.j.game.done && !r.j.game.won && r.j.game.answer === P.answer);
  r = await play({ ...g, action: "run", files: files("javascript", true) }); is("can't win once it's over", !r.j.game.won);
  const w = { pid: pid(), day: today, lang: "javascript" }; await play({ ...w, action: "start" }); const both = await Promise.all([1, 2, 3, 4, 5].map(() => play({ ...w, action: "run", files: files("javascript") }))); is("five runs at once can't get past the count", both.filter(x => x.s === 409).length + both.filter(x => x.s === 200).length === 5 && (await play({ ...w, action: "start" })).j.game.runs.length === both.filter(x => x.s === 200).length);
  r = await play({ ...w, action: "run", files: files("javascript", true) }); is("a real fix wins", r.j.game.won, r.t.slice(0, 300));
  const s = await get("api/scores?period=today"); is("the board has one row and no player ids", JSON.parse(s.t).rows.length === 1 && !/[0-9a-f]{32}/.test(s.t));
  is("the board says which language they used", JSON.parse(s.t).rows[0].langs.join() === "javascript");
  is("boards for days to come are refused", (await get("api/scores?day=" + (today + 1))).s === 400 && (await get("api/scores?day=x")).s === 400);
  if (today > 1) {
    const old = RC.load(RC.idFor(1), "javascript"), x = old.files.map(f => [...f.lines]); [...old.fixes].reverse().forEach(g => x[g.f].splice(g.i, g.n, g.text)); const right = x.map(a => ({ text: a.join("\n") })), o = { pid: pid(), day: 1, lang: "javascript" };
    await play({ ...o, action: "start" }); r = await play({ ...o, action: "run", files: right }); is("a first try at a past bug is ranked, but isn't live", r.j.game.won && r.j.game.ranked && !r.j.game.live);
    const past = JSON.parse((await get("api/scores?day=1")).t), wk = JSON.parse((await get("api/scores?period=week")).t); is("it goes on that bug's board and not the week's", past.total === 1 && wk.total === 1);
    const q = { ...o, pid: pid() }; await play({ ...q, action: "start" }); await play({ ...q, action: "quit" }); await play({ ...q, lang: "python", action: "start" }); r = await play({ ...q, lang: "python", action: "start" }); is("seeing the answer first means no place in a second language", !r.j.game.ranked);
  }
  const nm = await fetch(U + "api/scores", { method: "POST", headers: { "x-player": w.pid, "content-type": "application/json" }, body: JSON.stringify({ name: "\u202e<img src=x onerror=1>\u200b" }) }).then(r => r.json()); is("names are trimmed and cleaned", nm.name.length <= 20 && !/[\u202e\u200b]/.test(nm.name));
  const wrong = [{}, { ...g, lang: "__proto__", action: "start" }, { ...g, day: "2", action: "start" }, { ...g, day: 1.5, action: "start" }, { ...g, pid: "x", action: "start" }, { ...g, action: "zap" }, { ...g, pid: { a: 1 }, action: "start" }, { ...g, lang: ["go"], action: "start" }]; is("odd requests are refused", (await Promise.all(wrong.map(play))).every(x => x.s === 400));
  const v = { pid: pid(), day: today, lang: "javascript" }; await play({ ...v, action: "start" }); is("oversized code is refused", (await play({ ...v, action: "run", files: files("javascript").map(() => ({ text: "x".repeat(13000) })) })).s === 400);
  let hit = 0; for (let i = 0; i < 12; i++) hit += (await play({ ...v, action: "run", files: [] })).s === 429; is("too many runs are slowed down", hit > 0);
  is("security headers are on", ["content-security-policy", "x-content-type-options", "x-frame-options", "referrer-policy"].every(h => b.h.get(h)));
  is("other sites' names are refused", await new Promise(ok => http.get({ host: "127.0.0.1", port: PORT, headers: { host: "evil.test" } }, r => { r.resume(); ok(r.statusCode === 403); })));
} catch (e) { bad++; console.error(e); } dev.kill(); process.exit(bad ? 1 : 0); }); });
