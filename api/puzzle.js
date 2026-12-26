// What anyone can see about a problem before starting it: no code, no hints, no answer. Future ones are refused.
const RC = require("../server/puzzles.js"), { local, okDay, api } = require("../server/rules.js");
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
  const { title, about, alert, want, from, company, kind, log, bugs = 1 } = RC.puzzle(RC.idFor(n));
  res.status(200).json({ now, local, n, title, about, alert, want, from, company, kind, log, bugs });
});
