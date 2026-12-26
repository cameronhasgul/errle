const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL, token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
async function send(...cmds) {
  const r = await fetch(url + "/pipeline", { method: "POST", headers: { authorization: "Bearer " + token }, body: JSON.stringify(cmds) });
  if (!r.ok) throw new Error("redis " + r.status);
  return (await r.json()).map(x => { if (x.error) throw new Error(x.error); return x.result; });
}
// Counts requests per minute. Addresses are kept for two minutes, then forgotten.
async function tooMany(name, who, most) {
  const k = `hits:${name}:${who}:${Math.floor(Date.now() / 60000)}`, [n] = await send(["INCR", k], ["EXPIRE", k, 120]);
  return n > most;
}
const address = req => String(req.headers["x-real-ip"] || req.headers["x-forwarded-for"] || "local").split(",")[0].trim().slice(0, 64);
module.exports = { ready: !!(url && token), send, tooMany, address };
