// The leaderboard for each bug and each week, with the languages each player used, and players' names and universities. Scores are only ever written by play.js.
const RC = require("../server/puzzles.js"), { send, tooMany, address } = require("../server/redis.js"), { okPlayer, okDay, everyone, api } = require("../server/rules.js");
const clean = n => String(n || "").normalize("NFKC").replace(/[\p{C}\p{Zl}\p{Zp}\u034f\u115f\u1160\u3164]/gu, "").replace(/\s+/g, " ").trim().slice(0, 20);
const UNIS = new Set(require("../public/universities.js").map(u => u[0]));

module.exports = api(async (req, res) => {
  // A player's id works like a password, so it's sent in a header, never in the address, and never given out.
  const pid = String(req.headers["x-player"] || ""), known = okPlayer(pid);
  if (await tooMany("ip", address(req), +process.env.RUNS_A_MINUTE || 200)) return res.status(429).json({ error: "slow down" });
  if (req.method === "POST") {
    // Either can be sent alone. An empty university takes it off. A name is only ever saved once, so later ones are ignored and the first is sent back.
    const { name: n, uni } = req.body || {}, name = clean(n);
    if (!known || (n === undefined ? uni === undefined : !name) || (uni !== undefined && uni !== "" && !UNIS.has(uni))) return res.status(400).json({ error: "bad name" });
    if (await tooMany("name", pid, 5)) return res.status(429).json({ error: "slow down" });
    const saved = await send(...(name ? [["HSETNX", "names", pid, name], ["HGET", "names", pid]] : []), ...(uni === undefined ? [] : [uni ? ["HSET", "unis", pid, uni] : ["HDEL", "unis", pid]]));
    return res.status(200).json({ ...(name && { name: saved[1] }), ...(uni !== undefined && { uni }) });
  }
  if (req.method !== "GET") return res.status(405).json({ error: "method" });
  const week = req.query.period === "week", day = req.query.day === undefined ? RC.dayNumber() : Number(req.query.day);
  if (!okDay(day)) return res.status(400).json({ error: "bad request" });
  const board = week ? "board:week:" + RC.weekOf(day) : "board:day:" + day, key = board + ":all", read = () => send(["ZREVRANGE", key, 0, 49, "WITHSCORES"], ["ZCARD", key], ["ZREVRANK", key, known ? pid : "-"], ["ZSCORE", key, known ? pid : "-"]);
  let found = await read(); if (!found[1]) { await send(...everyone(board)); found = await read(); }
  const [flat, total, rank, own] = found;
  const ids = flat.filter((_, i) => i % 2 === 0), vals = flat.filter((_, i) => i % 2).map(Number), ask = known ? [...ids, pid] : ids;
  const L = Object.keys(RC.LANGS), [names, unis, ...used] = ask.length ? await send(["HMGET", "names", ...ask], ["HMGET", "unis", ...ask], ...L.map(l => ["ZMSCORE", `${board}:${l}`, ...ask])) : [[], []];
  const row = (i, v, at, me) => ({ rank: i + 1, name: names[at] || "Anonymous", ...(me && { named: !!names[at] }), uni: unis[at] || "", me, langs: L.filter((_, k) => used[k][at] != null), score: week ? v : Math.floor(v / 1000), secs: week ? null : 999 - v % 1000 });
  res.status(200).json({ total, rows: ids.map((id, i) => row(i, vals[i], i, known && id === pid)), you: rank == null ? null : row(rank, Number(own), ids.length, true) });
});
