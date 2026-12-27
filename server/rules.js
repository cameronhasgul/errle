// On your own computer (dev.js) you can replay games and open every problem. Never true on Vercel.
const RC = require("./puzzles.js"), local = process.env.RC_LOCAL === "1" && !process.env.VERCEL;
const okPlayer = p => typeof p === "string" && /^[0-9a-f]{32}$/.test(p);
const okDay = n => Number.isInteger(n) && n >= 1 && n <= (local ? RC.ORDER.length : RC.dayNumber());
// Wraps an API function: no caching, a clear error without a database, and no details if something breaks.
const api = go => async (req, res) => {
  res.setHeader("cache-control", "no-store"); res.setHeader("x-content-type-options", "nosniff");
  if (!require("./redis.js").ready) return res.status(503).json({ error: "database not connected" });
  try { await go(req, res); } catch (e) { console.error(e); if (!res.headersSent) res.status(500).json({ error: "server" }); }
};
// The board for all languages together is made from the six separate ones.
const everyone = board => [["ZUNIONSTORE", board + ":all", 6, ...Object.keys(RC.LANGS).map(l => `${board}:${l}`)], ["EXPIRE", board + ":all", 60 * 60 * 24 * 60]];
// The part of a problem that only shows once the clock is running.
const report = ({ about, alert, want, log }) => ({ about, alert, want, log });
module.exports = { report, local, okPlayer, okDay, everyone, api };
