// Downloads each university's own website icon into public/vendor/universities. Run it on your own computer: node tools/logos.js
// It only fetches the ones you don't have. To fetch one again, delete its picture first.
const fs = require("fs"), path = require("path"), out = path.join(__dirname, "../public/vendor/universities"), UNIS = require("../public/universities.js");
const google = site => `https://www.google.com/s2/favicons?domain=${site}&sz=128`, duck = id => `https://icons.duckduckgo.com/ip3/www.${id}.ac.uk.ico`;
// Google has no icon, or a poor one, for these.
const OTHER = { ...Object.fromEntries(["derby", "leedstrinity", "londonmet", "mdx", "plymouth", "winchester", "wlv"].map(id => [id, duck(id)])), napier: google("my.napier.ac.uk"), arts: google("canvas.arts.ac.uk"), northumbria: "https://www.northumbria.ac.uk/apple-touch-icon.png" };
const picture = b => b.length > 60 && (b.readUInt32BE(0) === 0x89504e47 || b.readUInt32BE(0) === 0x00000100 || b.readUInt16BE(0) === 0xffd8 || b.toString("latin1", 0, 3) === "GIF" || b.toString("latin1", 8, 12) === "WEBP");
(async () => {
  fs.mkdirSync(out, { recursive: true }); const todo = UNIS.map(u => u[0]).filter(id => !fs.existsSync(path.join(out, id + ".png"))), missed = [];
  const one = async id => { try { const r = await fetch(OTHER[id] || google(`www.${id}.ac.uk`), { signal: AbortSignal.timeout(20000) }), b = Buffer.from(await r.arrayBuffer()); if (!r.ok || !picture(b)) throw 0; fs.writeFileSync(path.join(out, id + ".png"), b); } catch { missed.push(id); } };
  await Promise.all(Array.from({ length: 8 }, async () => { while (todo.length) await one(todo.shift()); }));
  console.log(`${UNIS.length - missed.length} of ${UNIS.length} logos ready.` + (missed.length ? " Couldn't get: " + missed.join(", ") + ". Run it again to retry." : ""));
})();
