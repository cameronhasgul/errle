{
const $ = i => document.getElementById(i), KEY = "rootcause-v1";
const esc = t => String(t).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
const mmss = t => Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0");
const plural = (k, w) => k + " " + w + (k === 1 ? "" : "s");

// A quick tap or a key press is too short to see, so play the bounce on every click.
addEventListener("click", e => { const b = e.target.closest?.("button"); if (b && !matchMedia("(prefers-reduced-motion:reduce)").matches) b.animate([{ scale: .94 }, { scale: 1.035, offset: .45 }, { scale: 1 }], { duration: 260, easing: "ease-out" }); }, true);

// ---- saved on this device ----
let me = { pid: "", name: "", uni: "", lang: "python", games: {} };
try { me = { ...me, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch {}
if (!me.pid) me.pid = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");
if (!Object.hasOwn(RC.LANGS, me.lang)) me.lang = "python";
// Drop unfinished games from before the server kept the clock.
for (const [k, g] of Object.entries(me.games)) { g.runs ||= []; if (!g.done && !g.given) delete me.games[k]; }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(me)); } catch {} };
save();


let period = "today", day = 0, cur = null, tick = 0, editors = [], busy = false, local = false, ahead = 0;
const briefs = {}; // what the page knows about each problem. The report is only sent after you press Start.
const id = (n, l) => n + "-" + l, now = () => RC.dayNumber() + ahead; // `ahead` corrects a wrong clock on this device
const tried = n => Object.values(me.games).some(g => g.n === n && (g.ranked || g.done)); // only a first try goes on the leaderboard

// ---- talking to the server ----
async function call(path, body) {
  const r = await fetch("api/" + path, { method: body ? "POST" : "GET", headers: { "x-player": me.pid, ...(body && { "content-type": "application/json" }) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(65000) });
  const o = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(o.error || r.status), { code: r.status });
  if (o.now) { ahead = o.now - RC.dayNumber(); local = !!o.local; }
  return o;
}
const move = (action, g, more) => call("play", { action, pid: me.pid, day: g.n, lang: g.lang, ...more });
// Takes the server's word for how the game stands.
const sync = (g, s) => { Object.assign(g, s); g.at = Date.now() - s.used * 1000; save(); };
const oops = e => e.code === 429 ? "Too many tries. Wait a minute." : e.code === 409 ? "Still working on the last one." : "Can't reach the server. Try again.";


// ---- streak: finishing the day's bug on its own day keeps it going ----
function streak() {
  const n = now(), on = new Set(Object.values(me.games).filter(g => (g.live ?? g.ranked) && g.done).map(g => g.n));
  let cur = 0, d = on.has(n) ? n : n - 1; while (on.has(d)) { cur++; d--; }
  let best = 0, run = 0, last = 0; for (const x of [...on].sort((a, b) => a - b)) { run = x === last + 1 ? run + 1 : 1; last = x; best = Math.max(best, run); }
  return { on, cur, best };
}

function untilNext() {
  const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date()).split(":").map(Number), t = 1440 - h * 60 - m;
  return (t >= 60 ? Math.floor(t / 60) + "h " : "") + t % 60 + "m";
}


// ---- language menu ----
function menu(box, on, then, note = () => "") {
  const el = $(box), items = Object.keys(RC.LANGS).map(k => { const t = k === on ? "" : note(k); return { k, note: t, off: !!t && t !== "done" }; });
  el.innerHTML = `<button type="button" id="${box}B" aria-haspopup="listbox" aria-expanded="false" aria-label="Language: ${RC.LANGS[on]}">${RC.LANGS[on]}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 6l4.5 4.5L12.5 6"/></svg></button><ul role="listbox" tabindex="-1" aria-label="Language" hidden>${items.map((x, i) => `<li role="option" id="${box}${i}" data-i="${i}" aria-selected="${x.k === on}" aria-disabled="${x.off}"><span>${RC.LANGS[x.k]}</span><small>${x.note}</small></li>`).join("")}</ul>`;
  const b = el.firstChild, ul = el.lastChild; let at = 0;
  const go = i => { at = i; [...ul.children].forEach((li, k) => li.classList.toggle("at", k === i)); ul.setAttribute("aria-activedescendant", box + i); };
  const shut = back => { ul.hidden = true; b.setAttribute("aria-expanded", "false"); if (back) b.focus(); };
  const take = i => { const x = items[i]; if (x.off) return; shut(true); if (x.k !== on) { then(x.k); $(box + "B")?.focus(); } };
  const step = d => { for (let i = at + d; i >= 0 && i < items.length; i += d) if (!items[i].off) return go(i); };
  b.onclick = () => { if (!ul.hidden) return shut(); ul.hidden = false; b.setAttribute("aria-expanded", "true"); go(items.findIndex(x => x.k === on)); ul.focus({ preventScroll: true }); };
  b.onkeydown = e => { if (e.key === "ArrowDown" && ul.hidden) { e.preventDefault(); b.click(); } };
  ul.onkeydown = e => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); step(e.key === "ArrowDown" ? 1 : -1); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); take(at); }
    else if (e.key === "Escape") { e.preventDefault(); shut(true); } else if (e.key === "Tab") shut();
    else if (e.key.length === 1) { const i = items.findIndex(x => !x.off && RC.LANGS[x.k].toLowerCase().startsWith(e.key.toLowerCase())); if (i >= 0) go(i); }
  };
  ul.onmousemove = e => { const li = e.target.closest("li"); if (li && !items[li.dataset.i].off) go(+li.dataset.i); };
  ul.onclick = e => { const li = e.target.closest("li"); if (li) take(+li.dataset.i); };
  el.onfocusout = e => { if (!el.contains(e.relatedTarget)) shut(); };
}

// ---- university menu ----
addEventListener("error", e => { if (e.target.classList?.contains("logo")) e.target.style.visibility = "hidden"; }, true); // a logo that's missing
const uniOf = i => UNIS.find(u => u[0] === i), logo = i => `<img class="logo" src="vendor/universities/${i}.png" width="20" height="20" loading="lazy" alt="">`;
// Every word typed has to start a word in the name, its web address or its short names. Short names typed in full come first, then places that start with it, then other names.
function find(text) {
  const words = t => t.toLowerCase().replace(/['’]/g, "").split(/[^a-z0-9]+/).filter(Boolean), q = words(text), fits = t => { const w = words(t); return q.every(x => w.some(y => y.startsWith(x))); };
  const place = u => words(u[1].replace(/^(The |University (of the |for the |of |College )?)/, "")), rank = u => q.length === 1 && words((u[2] || "") + " " + u[0]).includes(q[0]) ? 0 : place(u)[0]?.startsWith(q[0]) ? 1 : fits(u[1]) ? 2 : 3;
  return q.length ? UNIS.filter(u => fits(u.join(" "))).sort((a, b) => rank(a) - rank(b)) : UNIS;
}
function uniMenu(box, on, then) {
  const el = $(box), u = uniOf(on); let list = [], at = 0;
  el.innerHTML = `<button type="button" id="${box}B" aria-haspopup="listbox" aria-expanded="false" aria-label="University: ${u ? esc(u[1]) : "none"}">${u ? logo(on) : ""}<span>${u ? esc(u[1]) : "Choose"}</span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 6l4.5 4.5L12.5 6"/></svg></button><div class="pop" hidden><input id="${box}Q" role="combobox" aria-expanded="true" aria-controls="${box}L" aria-autocomplete="list" aria-label="Search universities" placeholder="Search" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="done"><ul role="listbox" id="${box}L" aria-label="Universities"></ul></div>`;
  const [b, pop] = el.children, [q, ul] = pop.children;
  const go = (i, look) => { at = i; [...ul.children].forEach((li, k) => { li.classList.toggle("at", k === i); if (k === i && look) li.scrollIntoView({ block: "nearest" }); }); list[i] ? q.setAttribute("aria-activedescendant", box + i) : q.removeAttribute("aria-activedescendant"); };
  const draw = () => {
    list = [...(u && !q.value.trim() ? [["", "None"]] : []), ...find(q.value)];
    ul.innerHTML = list.map(([i, name], k) => `<li role="option" id="${box}${k}" data-i="${k}" aria-selected="${i === on}">${i ? logo(i) : "<i></i>"}<span>${esc(name)}</span></li>`).join("") || `<li class="no" aria-disabled="true">No match</li>`; ul.scrollTop = 0; go(Math.max(0, q.value.trim() ? 0 : list.findIndex(x => x[0] === on)), true);
  };
  const shut = back => { pop.hidden = true; b.setAttribute("aria-expanded", "false"); if (back) b.focus(); };
  const take = i => { const x = list[i]; if (!x) return; uniMenu(box, x[0], then); $(box + "B").focus(); then(x[0]); };
  b.onclick = () => { if (!pop.hidden) return shut(); pop.hidden = false; b.setAttribute("aria-expanded", "true"); q.value = ""; draw(); q.focus({ preventScroll: true }); pop.scrollIntoView({ block: "nearest" }); };
  b.onkeydown = e => { if (e.key === "ArrowDown" && pop.hidden) { e.preventDefault(); b.click(); } };
  q.oninput = draw;
  q.onkeydown = e => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); go(Math.max(0, Math.min(list.length - 1, at + (e.key === "ArrowDown" ? 1 : -1))), true); }
    else if (e.key === "Enter") { e.preventDefault(); if (!e.isComposing) take(at); } else if (e.key === "Escape") { e.preventDefault(); shut(true); }
  };
  ul.onmousemove = e => { const li = e.target.closest("[data-i]"); if (li && +li.dataset.i !== at) go(+li.dataset.i); };
  ul.onmousedown = e => e.preventDefault(); // keeps the search box focused until the click lands
  ul.onclick = e => { const li = e.target.closest("[data-i]"); if (li) take(+li.dataset.i); };
  el.onfocusout = e => { if (!el.contains(e.relatedTarget)) shut(); };
}
async function saveMe(v) { const r = await call("scores", v); if (r.name) me.name = r.name; if (r.uni !== undefined) me.uni = r.uni; save(); }

// Changing language before the first run keeps the same clock and the same place in the day.
async function swap(l) {
  const g = cur; if (busy) return;
  if (!g || g.done || g.runs.length || me.games[id(g.n, l)]) { me.lang = l; save(); return play(); }
  busy = true;
  try { const r = await move("start", { n: g.n, lang: l }, { from: g.lang }); (g.drafts ||= {})[g.lang] = g.files; delete me.games[id(g.n, g.lang)]; me.lang = g.lang = l; g.given = r.files; g.files = g.drafts[l]; me.games[id(g.n, l)] = g; sync(g, r.game); }
  catch (e) { busy = false; $("say").textContent = oops(e); return menu("eLang", g.lang, swap); }
  busy = false; play();
}
function picker(box, items, on, then) {
  $(box).innerHTML = items.map(([k, v]) => `<button data-k="${k}" aria-pressed="${k === on}">${v}</button>`).join("");
  $(box).onclick = e => { const k = e.target.dataset.k; if (k && !busy) then(k); };
}
const nice = (n, o) => RC.dateOf(n).toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });

// ---- today's bug ----
const MODE = { python: "python", javascript: "javascript", java: "text/x-java", cpp: "text/x-c++src", csharp: "text/x-csharp", go: "text/x-go" };
const code = () => editors.map(e => ({ name: e.name, text: e.get() }));
function put(files, lang) {
  editors = []; $("code").innerHTML = files.map((f, i) => `<div class="name2">${esc(f.name)}</div><textarea id="f${i}" aria-label="${esc(f.name)}" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off"></textarea>`).join("");
  files.forEach((f, i) => {
    const t = $("f" + i), keep = () => { if (cur && !cur.done) { cur.files = code(); save(); } }; t.value = f.text; t.rows = f.text.split("\n").length + 1;
    if (!window.CodeMirror) { t.oninput = keep; return editors.push({ name: f.name, get: () => t.value, set: v => { t.value = v; keep(); } }); }
    const unit = lang === "javascript" ? 2 : 4, c = CodeMirror.fromTextArea(t, { mode: MODE[lang], lineNumbers: true, indentUnit: unit, viewportMargin: Infinity, inputStyle: "contenteditable", screenReaderLabel: f.name,
      extraKeys: { Tab: c => c.somethingSelected() ? c.indentSelection("add") : c.replaceSelection(" ".repeat(unit)), "Shift-Tab": "indentLess", "Cmd-Enter": go, "Ctrl-Enter": go, Esc: c => c.getInputField().blur() } });
    c.on("change", keep); editors.push({ name: f.name, get: () => c.getValue(), set: v => c.setValue(v), focus: () => c.focus() });
  });
}
async function play() {
  const n = day, brief = briefs[n]; clearInterval(tick); editors = [];
  if (!brief) {
    cur = null; $("code").innerHTML = ""; $("play").classList.add("solo"); $("done").hidden = $("gate").hidden = $("how").hidden = $("intro").hidden = true; $("report").hidden = false; $("report").classList.add("wait"); $("case").hidden = false; ["when", "title", "about", "alert", "want", "from", "log", "tips"].forEach(x => $(x).textContent = "");
    try { briefs[n] = await call("puzzle?day=" + n); } catch (e) { if (day !== n) return; $("title").textContent = e.code === 404 ? "Not out yet" : "Can't load this"; $("about").textContent = e.code === 404 ? "Come back on the day." : "Check your connection and reload."; return; }
    if (day === n && !$("play").hidden) play(); return;
  }
  const p = brief, g = cur = me.games[id(n, me.lang)] || null, done = !!g?.done, ranked = g ? g.ranked : !tried(n);
  $("play").classList.toggle("solo", !g || done); $("report").hidden = done; $("gate").hidden = $("how").hidden = !!g; $("intro").hidden = !!g || !fresh;
  $("when").textContent = `No. ${n}, ${nice(n, { weekday: "long", day: "numeric", month: "long" })}${ranked ? "" : ". Practice"}`;
  $("title").textContent = p.title; $("report").classList.remove("wait"); $("case").hidden = !g || !p.about; $("about").textContent = p.about || ""; $("alert").textContent = p.alert || ""; $("want").innerHTML = (p.want || []).map(x => `<li>${esc(x)}</li>`).join(""); const [who, job] = p.from.split(", "); $("from").textContent = `Reported by ${who} (${job}) at ${p.company}, ${/^[aeiou]/.test(p.kind) ? "an" : "a"} ${p.kind}.`; $("log").textContent = p.log || "";
  if (!g) menu("gLang", me.lang, swap); else if (!done) menu("eLang", g.lang, swap, () => g.runs.length ? "locked" : "");
  $("gateNote").textContent = `There ${p.bugs > 1 ? `are ${p.bugs} bugs` : "is 1 bug"} to find and fix. You get ${RC.LIMIT / 60} minutes and 4 runs.${me.lang === "javascript" ? "" : ` Your ${RC.LANGS[me.lang]} is sent to godbolt.org to run.`}`;
  if (g && !done) { put(g.files || g.given, g.lang); tick = setInterval(clock, 250); } else $("code").innerHTML = "";
  clock(); marks(); finishPanel(p);
}
// People who have never played get a line on what this is, with the rules already open.
const fresh = !Object.keys(me.games).length; $("how").open = fresh;
$("gate").onsubmit = async e => {
  e.preventDefault(); if (busy) return; const n = day, lang = me.lang; busy = true;
  try { const r = await move("start", { n, lang }); Object.assign(briefs[n], r.report); for (const [x, o] of Object.entries(me.games)) if (o.n === n && o.lang !== lang && !o.done) delete me.games[x]; sync(me.games[id(n, lang)] ||= { n, lang, given: r.files }, r.game); }
  catch (e) { busy = false; return $("gateNote").textContent = oops(e); }
  busy = false; if (day !== n) return; header(); play(); scrollTo(0, 0); if (matchMedia("(min-width:821px)").matches) editors[0]?.focus?.();
};
const used = g => g.done ? g.secs : Math.min(RC.LIMIT, (Date.now() - g.at) / 1000);
function clock() {
  const left = cur ? Math.max(0, RC.LIMIT - used(cur)) : RC.LIMIT;
  $("clock").textContent = mmss(Math.ceil(left)); $("clock").classList.toggle("low", !!cur && !cur.done && left < 60);
  if (cur && !cur.done && left <= 0 && !busy) stop();
}
function marks() {
  const g = cur; if (!g || g.done) { $("tips").innerHTML = ""; $("res").innerHTML = ""; return; }
  $("say").textContent = plural(RC.MAX_GUESSES - g.runs.length, "run") + " left";
  $("tips").innerHTML = g.clues.map(x => `<p>${esc(x)}</p>`).join("");
  const l = g.last, hint = g.clues.length ? `<p class="hint">${esc(g.clues.at(-1))}</p>` : ""; $("res").innerHTML = !l ? "" : l.slow ? `<pre>Stopped because it took too long. Is there a loop that never ends?</pre>${hint}` : `<ul>${g.names.map((x, i) => `<li class="${l.pass[i] ? "y" : "n"}" aria-label="${l.pass[i] ? "Passed" : "Failed"}: ${esc(x)}">${esc(x)}</li>`).join("")}</ul>${hint}${l.error ? `<pre>${esc(l.error)}</pre>` : ""}`;
}
// The server forgot this game (or it was never there), so start it again.
const lost = g => { delete me.games[id(g.n, g.lang)]; save(); play(); };
async function go() {
  const g = cur; if (busy || !g || g.done) return;
  const files = code(), flat = f => JSON.stringify(f.map(x => x.text.trim()));
  if (flat(files) === flat(g.ran || g.given)) return $("say").textContent = "Nothing's changed yet.";
  const held = document.activeElement === $("run"); busy = true; $("run").disabled = true; $("say").textContent = "Running"; clearInterval(tick); // the clock waits while it runs
  const long = setTimeout(() => $("say").textContent = g.lang === "go" ? "Still running. Go can take 30 seconds." : "Still running", 6000); let r, bad;
  try { r = await move("run", g, { files: files.map(f => ({ text: f.text })) }); } catch (e) { bad = e; }
  clearTimeout(long); busy = false; $("run").disabled = false;
  if (held && [document.body, $("run")].includes(document.activeElement)) $("run").focus({ preventScroll: true }); // disabling it drops the focus
  if (r) { sync(g, r.game); if (r.last) { g.last = r.last; g.ran = files; } g.files = cur === g && editors.length ? code() : files; save(); }
  if (cur !== g) return;
  if (bad?.code === 404) return lost(g);
  if (g.done) return over();
  tick = setInterval(clock, 250);
  if (bad) return $("say").textContent = (bad.code ? oops(bad) : "No connection.") + " Not counted.";
  if (r.down) return $("say").textContent = "The compiler didn't answer. Not counted.";
  if (r.syntax) { $("say").textContent = "Not counted."; return $("res").innerHTML = `<pre>${esc(r.syntax)}</pre>`; }
  marks(); menu("eLang", g.lang, swap, () => "locked");
}
$("run").onclick = go;
// Asks "Sure?" and acts on a second tap within 4 seconds.
function twice(b, then) {
  const was = b.textContent; let t = 0; const calm = () => { clearTimeout(t); t = 0; b.textContent = was; };
  b.onclick = () => { if (t) { calm(); return then(); } b.textContent = "Sure?"; t = setTimeout(calm, 4000); };
}
// Puts the text back in the same editors, so Ctrl+Z brings the player's work back.
twice($("reset"), () => { if (!busy) editors.forEach((e, i) => { const t = cur.given[i].text; if (e.get() !== t) e.set(t); }); });
twice($("quit"), stop);
// Giving up, or running out of time.
async function stop() {
  const g = cur; if (busy || !g || g.done) return; busy = true; clearInterval(tick); g.files = code();
  try { const r = await move("quit", g); busy = false; sync(g, r.game); if (cur === g) over(); }
  catch (e) { busy = false; if (e.code === 404) return lost(g); if (cur === g) { $("say").textContent = oops(e); setTimeout(() => { if (cur === g && !g.done) tick = setInterval(clock, 250); }, 5000); } }
}
function over() { header(); play(); $("play").scrollTop = 0; scrollTo(0, 0); $("done").querySelector("h1")?.focus({ preventScroll: true }); }
function finishPanel(p) {
  const g = cur; $("done").hidden = !g?.done; if (!g?.done) return;
  // The first solve is the one that counts, so solving it again in another language still leads to the leaderboard.
  const k = streak(), n = now(), counts = !g.won ? null : g.ranked ? g : g.first?.won ? g.first : null, join = counts && !me.name, time = counts && counts !== g ? `your first time, ${mmss(counts.secs)} in ${RC.LANGS[counts.lang]}` : "";
  const diff = (g.fixes || []).map(f => { const pad = Math.min(...[...f.was, ...f.is].filter(x => x.trim()).map(x => x.search(/\S/)));
    return `<div class="diff"><div class="f">${esc(f.file)}, line ${+f.line}</div>${f.was.map(x => `<div class="x">- ${esc(x.slice(pad))}</div>`).join("")}${f.is.map(x => `<div class="z">+ ${esc(x.slice(pad))}</div>`).join("")}</div>`; }).join("");
  $("done").innerHTML = `<p class="dim">No. ${g.n}, ${esc(p.title)}</p><h1 tabindex="-1">${g.won ? "Fixed. " + g.score + " points" : g.secs >= RC.LIMIT ? "Out of time" : "Not fixed"}</h1>
    ${g.won ? `<p>${plural(g.runs.length, "run")}, ${mmss(g.secs)}, ${RC.LANGS[g.lang]}.</p>` : ""}
    ${join ? (time ? `<p>The leaderboard uses ${time}.</p>` : "") + `<form id="nameForm"><input id="nick" maxlength="20" autocomplete="nickname" aria-label="Your name" placeholder="Your name"><button class="go">Join the leaderboard</button></form><p class="dim" id="once" style="margin-top:8px">You can't change your name later.</p>` : counts ? `<p>You're on the leaderboard as ${esc(me.name)}${time ? ", with " + time : ""}.</p>${me.uni || me.skipped ? "" : `<form id="uniForm"></form>`}` : g.won && g.first ? `<p>You'd already seen the answer to this one, so it can't go on the leaderboard. The next one can.</p>` : ""}
    ${g.answer ? `<p class="why">${esc(g.answer)}</p>` : ""}${diff}
    <div class="row"><button class="${join ? "txt first" : "go"}" id="share">Copy result</button><button class="txt" id="toBoard">Leaderboard</button>${local ? `<button class="txt" id="again">Play again</button>` : ""}<span class="dim" id="note" role="status"></span></div>
    <div class="again"><span>Try it in another language</span><div class="menu" id="oLang"></div></div>
    <ol class="days">${Array.from({ length: 7 }, (_, i) => n - 6 + i).map(d => `<li class="${k.on.has(d) ? "on" : ""} ${d === n ? "now" : ""}" aria-label="${nice(d, { weekday: "long" })}, ${k.on.has(d) ? "played" : "not played"}"><i></i>${"SMTWTFS"[RC.dateOf(d).getUTCDay()]}</li>`).join("")}</ol>
    <p class="dim" style="margin-top:10px">${k.cur ? k.cur + " day streak" + (k.best > k.cur ? ", best " + k.best : "") + ". " : ""}Next bug in ${untilNext()}.</p>
    <details id="mine"><summary>Your code${p.about ? ` and the original report</summary><p>${esc(p.about)}</p><p style="margin-top:10px">${esc(p.alert)}</p>` : "</summary>"}${(g.files || g.given || []).map(f => `<div class="name2">${esc(f.name)}</div><pre>${esc(f.text)}</pre>`).join("")}</details>`;
  menu("oLang", g.lang, l => { me.lang = l; save(); play(); scrollTo(0, 0); }, l => me.games[id(g.n, l)]?.done ? "done" : "");
  // Finished before the server sent this, so ask for it once.
  if (g.won && !g.ranked && !g.first && !g.checked) move("start", g).then(r => { g.checked = true; sync(g, r.game); if (cur === g) finishPanel(p); }).catch(() => {});
  const toBoard = () => location.hash = g.n === now() ? "board" : "board-" + g.n;
  // Also shown to anyone on the board who joined before there were universities, until they pick one or skip.
  const askUni = () => {
    let pick = ""; $("uniForm").innerHTML = `<p>University? <span class="dim">(optional)</span></p><div class="menu uni" id="uUni"></div><button class="txt" id="uniGo">Skip</button>`;
    uniMenu("uUni", "", i => { pick = i; $("uniGo").textContent = i ? "Done" : "Skip"; $("uniGo").className = i ? "go" : "txt"; if (i) $("uniGo").focus(); });
    $("uniForm").onsubmit = async e => { e.preventDefault(); if (pick) try { await saveMe({ uni: pick }); } catch (e) { return $("note").textContent = oops(e); } else { me.skipped = true; save(); } toBoard(); };
  };
  if ($("uniForm")) askUni();
  if ($("nameForm")) $("nameForm").onsubmit = async e => {
    e.preventDefault(); const v = $("nick").value.trim().slice(0, 20); if (!v) return $("note").textContent = "Type a name first.";
    try { await saveMe({ name: v }); } catch (e) { return $("note").textContent = oops(e); }
    if (cur !== g || !$("nameForm")) return;
    // They're on the board now. The university is a second, optional step.
    $("note").textContent = ""; $("once").remove(); $("nameForm").outerHTML = `<form id="uniForm"></form>`; askUni(); $("uUniB").focus();
  };
  if (local) $("again").onclick = async () => { try { await move("again", g); } catch (e) { return $("note").textContent = oops(e); } delete me.games[id(g.n, g.lang)]; save(); header(); play(); scrollTo(0, 0); };
  $("toBoard").onclick = toBoard;
  $("share").onclick = async () => {
    const t = `Errle ${g.n}, ${RC.LANGS[g.lang]}\n${g.runs.map(x => x ? "🟩" : "🟥").join("") || "⬜"} ${g.won ? "fixed in " + mmss(g.secs) : "not solved"}` + (g.won ? `\n${g.score} points` : "") + (g.ranked && k.cur > 1 ? `, ${k.cur} day streak` : "") + "\n" + location.origin;
    try { await navigator.clipboard.writeText(t); $("note").textContent = "Copied."; } catch { $("note").textContent = t; }
  };
}

// ---- leaderboard ----
let ask = 0, boardDay = 0; // boardDay: an older bug whose board was opened from its results
async function board() {
  picker("bPer", [["today", "Today"], ...(boardDay ? [["past", "No. " + boardDay]] : []), ["week", "This week"]], period, k => { period = k; board(); });
  const mine = ++ask, d = period !== "week"; let rows = [], you = null, note = "", failed = false;
  try { const r = await call("scores?" + (d ? "day=" + (period === "past" ? boardDay : now()) : "period=week")); rows = r.rows; you = r.you; note = r.total > 50 ? r.total + " players" : ""; } catch { failed = true; }
  if (mine !== ask) return;
  if (you) { me.name = you.named ? you.name : ""; save(); } // the server's copy is the one that counts
  if (you && !rows.some(r => r.me)) rows = [...rows, you];
  document.querySelectorAll("#table .d").forEach(x => x.hidden = !d);
  // Time never costs more than 200 and a failed run costs 250, so the score gives the number of runs.
  $("rows").innerHTML = rows.map(r => `<tr class="${r.me ? "me" : ""}"><td>${+r.rank}</td><td><div class="who"><span>${esc(r.name)}</span>${uniOf(r.uni) ? logo(r.uni).replace('alt=""', `alt="${esc(uniOf(r.uni)[1])}" title="${esc(uniOf(r.uni)[1])}"`) : ""}${r.langs.filter(l => RC.LANGS[l]).map(l => `<img src="vendor/languages/${l}.svg" width="18" height="18" alt="${RC.LANGS[l]}" title="${RC.LANGS[l]}">`).join("")}</div></td>${d ? `<td>${Math.floor((1000 - r.score) / 250) + 1}</td><td>${mmss(+r.secs)}</td>` : ""}<td>${+r.score}</td></tr>`).join("");
  $("table").hidden = !rows.length; $("none").hidden = rows.length > 0; $("none").textContent = failed ? "Couldn't load this. Try again in a minute." : period === "today" ? "Nobody's fixed today's bug yet." : "Nobody's on here yet."; $("bNote").innerHTML = esc(note) + (me.name ? `${note ? "<br>" : ""}You're playing as ${esc(me.name)}. <button class="txt" id="rename" style="text-decoration:underline;text-underline-offset:4px">${me.uni ? "Change university" : "Add university"}</button>` : "");
  // A name can only be set once. The university can be changed at any time.
  const edit = () => {
    const first = !me.name; let uni = me.uni;
    $("bNote").innerHTML = `${first ? `<p style="margin-bottom:10px">You're on here without a name. You can't change it once it's added.</p>` : ""}<form id="ren">${first ? `<input id="newName" maxlength="20" autocomplete="nickname" aria-label="Your name" placeholder="Your name">` : ""}<p>University? <span class="dim">(optional)</span></p><div class="menu uni" id="rUni"></div><button class="go">${first ? "Add your name" : "Save"}</button></form>`; uniMenu("rUni", uni, i => uni = i);
    $("ren").onsubmit = async e => {
      e.preventDefault(); const name = first && $("newName").value.trim().slice(0, 20); if (first && !name) return;
      if (first || uni !== me.uni) try { await saveMe({ ...(first && { name }), ...(uni !== me.uni && { uni }) }); } catch (e) { return $("bNote").textContent = oops(e); }
      board();
    };
  };
  if ($("rename")) $("rename").onclick = () => { edit(); $("rUniB").focus(); };
  else if (you) edit();
}

// ---- past bugs ----
async function archive() {
  let r; try { r = await call("puzzle?list=1"); } catch (e) { return $("list").innerHTML = `<p class="none dim">${oops(e)}</p>`; }
  $("aNote").textContent = local ? "You're on localhost, so every problem is open. Players only see past ones." : "Solve one to join its leaderboard. Only today's bug counts towards your streak and the week.";
  $("list").innerHTML = r.list.map(({ n, title, kind }) => {
    const g = me.games[id(n, me.lang)] || Object.keys(RC.LANGS).map(l => me.games[id(n, l)]).find(Boolean);
    return `<button data-n="${+n}"><span class="dim">${+n}</span><span><b>${esc(title)}</b> <span class="dim sm">${esc(kind)}</span></span><span class="sm ${g?.won ? "ok" : "dim"}">${g?.done ? (g.won ? "Fixed" : "Not solved") : g ? "Started" : ""}</span></button>`;
  }).join("") || `<p class="none dim">Nothing yet. Come back tomorrow.</p>`;
}
$("list").onclick = e => { const b = e.target.closest("button"); if (b) { day = +b.dataset.n; location.hash = "bug-" + day; } };

// ---- moving around ----
function header() { const k = streak().cur; $("streak").innerHTML = k ? `${k} day<span class="wide"> streak</span>` : ""; $("streak").setAttribute("aria-label", k ? k + " day streak" : ""); }
function show() {
  const h = location.hash.slice(1), b = h.match(/^board(?:-(\d+))?$/), v = b ? "board" : h === "archive" ? h : "play", m = h.match(/^bug-(\d+)$/);
  clearInterval(tick); ["play", "board", "archive"].forEach(x => $(x).hidden = x !== v);
  document.querySelectorAll("header a").forEach(a => a.hash === "#" + (b ? "board" : h) ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  header();
  if (v === "play") { day = m && +m[1] >= 1 ? +m[1] : now(); play(); } else { if (b) { boardDay = b[1] < now() ? +b[1] : 0; period = boardDay ? "past" : "today"; } ({ board, archive })[v](); }
  scrollTo(0, 0);
}
addEventListener("hashchange", show);
save(); navigator.storage?.persist?.().catch(() => {});
let seenDay = now(); setInterval(() => { if (now() !== seenDay && (!cur || cur.done)) { seenDay = now(); show(); } }, 30000);
show();
}
