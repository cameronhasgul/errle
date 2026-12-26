// Leaderboards, one per language for each day and week, and players' names. Scores are only ever written by play.js.
const RC = require("../server/puzzles.js"), { send, tooMany, address } = require("../server/redis.js"), { okPlayer, api } = require("../server/rules.js");
const clean = n => String(n || "").normalize("NFKC").replace(/[\p{C}\p{Zl}\p{Zp}\u034f\u115f\u1160\u3164]/gu, "").replace(/\s+/g, " ").trim().slice(0, 20);

module.exports = api(async (req, res) => {
  // A player's id works like a password, so it's sent in a header, never in the address, and never given out.
  const pid = String(req.headers["x-player"] || ""), known = okPlayer(pid);
  if (await tooMany("ip", address(req), +process.env.RUNS_A_MINUTE || 200)) return res.status(429).json({ error: "slow down" });
  if (req.method === "POST") {
    const name = clean(req.body?.name);
    if (!known || !name) return res.status(400).json({ error: "bad name" });
    if (await tooMany("name", pid, 5)) return res.status(429).json({ error: "slow down" });
    await send(["HSET", "names", pid, name]);
    return res.status(200).json({ name });
  }
  if (req.method !== "GET") return res.status(405).json({ error: "method" });
  const { lang, period } = req.query, day = RC.dayNumber(), week = period === "week";
  if (typeof lang !== "string" || !Object.hasOwn(RC.LANGS, lang)) return res.status(400).json({ error: "bad request" });
  const key = week ? `board:week:${RC.weekOf(day)}:${lang}` : `board:day:${day}:${lang}`;
  const [flat, total, rank, own] = await send(["ZREVRANGE", key, 0, 49, "WITHSCORES"], ["ZCARD", key], ["ZREVRANK", key, known ? pid : "-"], ["ZSCORE", key, known ? pid : "-"]);
  const ids = flat.filter((_, i) => i % 2 === 0), vals = flat.filter((_, i) => i % 2).map(Number), ask = known ? [...ids, pid] : ids;
  const [names] = ask.length ? await send(["HMGET", "names", ...ask]) : [[]];
  const row = (i, v, name, me) => ({ rank: i + 1, name: name || "Anonymous", me, score: week ? v : Math.floor(v / 1000), secs: week ? null : 999 - v % 1000 });
  res.status(200).json({ total, rows: ids.map((id, i) => row(i, vals[i], names[i], known && id === pid)), you: rank == null ? null : row(rank, Number(own), names[ids.length], true) });
});
