// What anyone can see about a problem before starting it: its title and who reported it. The report itself only goes to
// players who have pressed Start, so nobody can work on it before their clock is running. Future ones are refused.
const RC = require("../server/puzzles.js"), { send } = require("../server/redis.js"), { local, okDay, okPlayer, report, api } = require("../server/rules.js");
module.exports = api(async (req, res) => {
  if (req.method !== "GET") return res.status(405).json({ error: "method" });
  const now = RC.dayNumber();
  if (req.query.list) {
    const to = local ? RC.ORDER.length : now - 1, list = [];
    for (let n = to; n >= Math.max(1, to - 29); n--) { const p = RC.puzzle(RC.idFor(n)); list.push({ n, title: p.title, kind: p.kind }); }
    return res.status(200).json({ now, local, list });
  }
  const n = req.query.day ? Number(req.query.day) : now;
  if (!okDay(n)) return res.status(404).json({ error: "no such day" });
  const p = RC.puzzle(RC.idFor(n)), { title, from, company, kind, bugs = 1 } = p, pid = String(req.headers["x-player"] || "");
  const started = okPlayer(pid) && (await send(["EXISTS", ...Object.keys(RC.LANGS).map(l => `game:${n}:${l}:${pid}`)]))[0] > 0;
  res.status(200).json({ now, local, n, title, from, company, kind, bugs, ...(started && report(p)) });
});
