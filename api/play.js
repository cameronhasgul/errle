// The game itself. The server keeps the clock, counts the runs, judges the code and writes the score, so a browser
// can't make up a result. Hints come after failed runs, and the answer only once the game is over.
const RC = require("../server/puzzles.js"), { CHECKS } = require("../server/checks.js"), judge = require("../server/judge.js"), { send, tooMany, address } = require("../server/redis.js"), { local, okPlayer, okDay, everyone, report, api } = require("../server/rules.js");
const KEEP = 60 * 60 * 24 * 60, FIELDS = ["start", "wait", "runs", "done", "won", "secs", "ranked", "live"]; // 60 days

const key = (day, lang, pid) => `game:${day}:${lang}:${pid}`;
async function find(k) { const [r] = await send(["HMGET", k, ...FIELDS]); if (!r[0]) return null; const g = Object.fromEntries(FIELDS.map((f, i) => [f, r[i]])); return { start: +g.start, wait: +g.wait || 0, runs: String(g.runs || "").replace(/\D/g, ""), done: g.done == 1, won: g.won == 1, secs: +g.secs || 0, ranked: g.ranked == 1, live: g.live == null ? g.ranked == 1 : g.live == 1 }; }
const used = g => g.done ? g.secs : Math.min(RC.LIMIT, Math.max(0, (Date.now() - g.start - g.wait) / 1000));
// "x" is put in front so the database never reads the list of runs as a number and drops its zeros.
const store = (k, g) => [["HSET", k, "start", g.start, "wait", g.wait, "runs", "x" + g.runs, "done", +g.done, "won", +g.won, "secs", g.secs, "ranked", +g.ranked, "live", +g.live], ["EXPIRE", k, KEEP]];
// ranked: the first game this player finishes for this bug, so a win goes on the bug's leaderboard. After that they've
// seen the answer, so later games never change their place. live: they also played it on its own
// day, so it counts for the week and their streak too.
function place(day, lang, pid, g) {
  const pts = RC.score(g.runs.length, g.secs), week = "board:week:" + RC.weekOf(day), daily = "board:day:" + day;
  return [["ZADD", `${daily}:${lang}`, pts * 1000 + 999 - g.secs, pid], ["EXPIRE", `${daily}:${lang}`, KEEP], ...everyone(daily),
    ...(g.live ? [["ZINCRBY", `${week}:${lang}`, pts, pid], ["EXPIRE", `${week}:${lang}`, KEEP], ...everyone(week)] : [])];
}
// Until 27 December only today's bug could be ranked. OLD covers the bugs from then, so people who fixed one still get a place.
const OLD = 5, others = async (day, lang, pid) => (await Promise.all(Object.keys(RC.LANGS).filter(l => l !== lang).map(async l => ({ lang: l, g: await find(key(day, l, pid)) })))).filter(x => x.g?.done);
const given = (id, lang) => RC.load(id, lang).files.map(f => ({ name: f.name, text: f.lines.join("\n") }));

function view(id, lang, g) {
  const p = RC.puzzle(id), c = RC.load(id, lang), bad = [...g.runs].filter(x => x === "0").length, where = [...new Set(c.fixes.map(f => c.files[f.f].name))];
  return { ranked: g.ranked, live: g.live, runs: [...g.runs].map(x => x === "1"), done: g.done, won: g.won, used: used(g), secs: g.secs, score: g.won ? RC.score(g.runs.length, g.secs) : 0,
    names: g.runs || g.done ? CHECKS[id].names : [], clues: [p.clues[0], where.length > 1 ? "Both files need a change." : "Look in " + where[0] + ".", p.clues[1]].slice(0, bad),
    ...(g.done && { answer: p.answer, fixes: c.fixes.map(f => ({ file: c.files[f.f].name, line: f.i + 1, was: c.files[f.f].lines.slice(f.i, f.i + f.n), is: f.text.split("\n") })) }) };
}
async function finish(day, lang, pid, g, won) {
  g.secs = Math.round(used(g)); g.done = true; g.won = won;
  const cmds = store(key(day, lang, pid), g);
  if (g.live) {
    const stats = `stats:${day}:${lang}`;
    cmds.push(["HINCRBY", stats, "played", 1], ["HINCRBY", stats, "seconds", g.secs], ["SADD", `players:${day}`, pid]);
    if (won) cmds.push(["HINCRBY", stats, "solved", 1], ["HINCRBY", stats, "solved_in_" + g.runs.length, 1]);
  }
  cmds.push(["HINCRBY", "totals", "finished", 1]);
  if (won) cmds.push(["HINCRBY", "totals", "fixed", 1], ["SADD", "players:fixed", pid]);
  if (g.ranked && won) cmds.push(...place(day, lang, pid, g));
  await send(...cmds);
}

// For a later game: how the one that counts went. The page uses it to offer a place, or to say why there isn't one.
async function first(day, pid, g) {
  if (!g.done || g.ranked) return {};
  const [lang] = await send(["GET", `played:${day}:${pid}`]), f = lang && await find(key(day, lang, pid));
  return { first: f?.done && f.won ? { won: true, lang, secs: f.secs, score: RC.score(f.runs.length, f.secs) } : { won: false } };
}

module.exports = api(async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "method" });
  const b = req.body && typeof req.body === "object" ? req.body : {}, { action, pid, day, lang } = b, no = (c, error) => res.status(c).json({ error });
  if (!okPlayer(pid) || !okDay(day) || typeof lang !== "string" || !Object.hasOwn(RC.LANGS, lang) || !["start", "run", "quit", "again"].includes(action)) return no(400, "bad request");
  // Whole lecture rooms share one address, so the limit for an address is much higher than for a player.
  if (await tooMany("ip", address(req), +process.env.RUNS_A_MINUTE || 200) || await tooMany(action === "run" ? "run" : "other", pid, action === "run" ? +process.env.RUNS_A_MINUTE || 10 : +process.env.RUNS_A_MINUTE || 30)) return no(429, "slow down");
  const id = RC.idFor(day), k = key(day, lang, pid), lock = `lock:${day}:${pid}`, reply = async (g, more) => res.status(200).json({ ...more, game: { ...view(id, lang, g), ...await first(day, pid, g) } });
  const [mine] = await send(["SET", lock, 1, "NX", "EX", 70]);
  if (!mine) return no(409, "busy");
  try {
    let g = await find(k);
    if (action === "again") { if (!local) return no(403, "not here"); const [first] = await send(["GET", `played:${day}:${pid}`]); if (first === lang) await send(["DEL", `played:${day}:${pid}`], ["ZREM", `board:day:${day}:${lang}`, pid], ["ZREM", `board:day:${day}:all`, pid]); await send(["DEL", k]); return res.status(200).json({ ok: true }); }
    if (action === "start") {
      if (!g) {
        // Each player gets one clock and one set of runs for a bug, so changing language takes the unfinished game along.
        const [now] = await send(["GET", `played:${day}:${pid}`]), was = [now, b.from].find(l => typeof l === "string" && Object.hasOwn(RC.LANGS, l) && l !== lang), old = was && await find(key(day, was, pid));
        if (old && !old.done && (old.ranked || !old.runs)) { g = old; await send(["DEL", key(day, was, pid)]); if (g.ranked) await send(["SET", `played:${day}:${pid}`, lang, "EX", KEEP]); }
        else { g = { start: Date.now(), wait: 0, runs: "", done: false, won: false, secs: 0, ranked: false, live: false };
          if (day > OLD || !(await others(day, lang, pid)).length) g.ranked = !!(await send(["SET", `played:${day}:${pid}`, lang, "NX", "EX", KEEP]))[0];
          g.live = g.ranked && day === RC.dayNumber();
          // Running totals, kept for good. players:days counts the days each player has played, so 2 or more means they came back.
          await send(["HINCRBY", "totals", "started", 1], ["SADD", "players:ever", pid], ...(g.live ? [["SADD", `started:${day}`, pid], ["ZINCRBY", "players:days", 1, pid]] : []));
        }
        await send(...store(k, g));
      } else if (day <= OLD && g.won && !g.ranked) {
        // The first game they finished is the one that counts. Back then, starting in one language and fixing it in another
        // wasn't ranked either, so only a finished game stands in the way.
        const [had] = await send(["GET", `played:${day}:${pid}`]), prev = had && await find(key(day, had, pid));
        const e = [{ lang, g }, ...await others(day, lang, pid)].sort((a, b) => a.g.start - b.g.start)[0];
        if (!prev?.done && e.g.won) { e.g.ranked = true; await send(["SET", `played:${day}:${pid}`, e.lang, "EX", KEEP], ...(had && had !== e.lang ? [["DEL", key(day, had, pid)]] : []), ...store(key(day, e.lang, pid), e.g), ...place(day, e.lang, pid, e.g)); }
      }
      return reply(g, { files: given(id, lang), report: report(RC.puzzle(id)) });
    }
    if (!g) return no(404, "not started");
    if (g.done) return reply(g);
    if (action === "quit") { await finish(day, lang, pid, g, false); return reply(g); }

    const base = given(id, lang), files = b.files;
    if (!Array.isArray(files) || files.length !== base.length || files.some(f => typeof f?.text !== "string" || f.text.length > 12000)) return no(400, "bad files");
    if ((Date.now() - g.start - g.wait) / 1000 > RC.LIMIT + 3) { await finish(day, lang, pid, g, false); return reply(g); }
    const t = Date.now(), r = await judge(id, lang, files.map((f, i) => ({ name: base[i].name, text: f.text.replace(/\r/g, "").replace(/\t/g, "    ") })));
    if (!r.slow) g.wait += Date.now() - t; // waiting for a compiler isn't the player's time
    if (r.down || r.syntax) { await send(...store(k, g)); return reply(g, r.down ? { down: true } : { syntax: r.syntax }); }
    const ok = !r.slow && r.pass.every(Boolean);
    if (!g.runs && !ok && g.live) { const miss = CHECKS[id].names.map((_, i) => i).filter(i => !r.pass[i]); await send(...miss.map(i => ["HINCRBY", `stats:${day}:${lang}`, "first_run_missed_check_" + (i + 1), 1])); }
    g.runs += ok ? "1" : "0";
    if (ok || g.runs.length >= RC.MAX_GUESSES) await finish(day, lang, pid, g, ok); else await send(...store(k, g));
    await reply(g, { last: { pass: r.pass, error: r.error || "", slow: !!r.slow } });
  } finally { await send(["DEL", lock]).catch(() => {}); }
});
