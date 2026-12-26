// Server only. Turns a player's files into one program that prints the result of each check, and reads that output back.
// Compiler errors keep the player's own file names and line numbers.
const s = String.raw, H = {};
const add = (id, langs) => H[id] = langs;

// For each language: any set-up the code needs, then one check for each name in checks.js.
add("example", {
  cpp: ["", s`return delivery_for(50) == 0;`, s`return delivery_for(49.99) == 4;`],
  java: ["", s`return deliveryFor(50) == 0;`, s`return deliveryFor(49.99) == 4;`],
  csharp: ["", s`return DeliveryFor(50) == 0;`, s`return DeliveryFor(49.99) == 4;`],
  go: ["", s`return deliveryFor(50) == 0`, s`return deliveryFor(49.99) == 4`] });

const GO = "bytes cmp context errors fmt log maps math os regexp slices sort strconv strings sync time unicode".split(" ");
const count = t => t.split("\n").length;
// `mark` is random for each run, so code that prints its own "passed" lines is ignored.
function program(id, lang, files, mark) {
  const [pre, ...checks] = H[id][lang], after = H[id][lang + "After"] || "";
  if (lang === "cpp") return { code: `#include <bits/stdc++.h>\n#include <unistd.h>\nusing namespace std;\nvoid log_info(const string&) {}\n${pre}\n${files.map(f => `#line 1 "${f.name}"\n${f.text}`).join("\n")}\n#line 1 "checks"\n${after}\nint main() { alarm(5); vector<function<bool()>> t{${checks.map(c => `[] { ${c} }`).join(", ")}}; for (auto& f : t) { bool ok = false; string e; try { ok = f(); } catch (exception& x) { e = x.what(); } catch (...) { e = "threw something"; } cout << "\\n${mark}" << ok << " " << e << endl; } }` };
  if (lang === "csharp") return { code: `#nullable disable\n#pragma warning disable\nusing System; using System.Collections.Concurrent; using System.Collections.Generic; using System.Linq; using System.Text; using System.Threading;\nstatic class Program { static Timer stop; static void Main() { stop = new Timer(_ => { Console.WriteLine("\\n${mark}T"); Environment.Exit(9); }, null, 5000, -1); Console.OutputEncoding = new UTF8Encoding(false); ${checks.map((_, i) => `T(() => new G().C${i}());`).join(" ")} } static void T(Func<bool> f) { var ok = false; var e = ""; try { ok = f(); } catch (Exception x) { e = x.GetType().Name + ": " + x.Message.Replace("\\n", " "); } Console.WriteLine("\\n${mark}" + (ok ? 1 : 0) + " " + e); } }\npartial class G { class Log { public void Info(params object[] a) {} } static Log log = new();\n${pre}\n${files.map(f => `#line 1 "${f.name}"\n${f.text}`).join("\n")}\n#line 1 "checks"\n${checks.map((c, i) => `public bool C${i}() { ${c} }`).join("\n")}\n}` };
  if (lang === "go") {
    const body = `${pre}\n${files.map(f => `//line ${f.name}:1\n${f.text}`).join("\n")}\n//line checks:1\nfunc check(f func() bool) { ok := false; e := ""; func() { defer func() { if r := recover(); r != nil { e = fmt.Sprint(r) } }(); ok = f() }(); n := 0; if ok { n = 1 }; fmt.Printf("\\n${mark}%d %s\\n", n, e) }\nfunc main() {\ntime.AfterFunc(5*time.Second, func() { fmt.Println("\\n${mark}T"); os.Exit(9) })\n${checks.map(c => `check(func() bool { ${c} })`).join("\n")}\n}`;
    return { code: `package main\nimport (\n${GO.filter(p => new RegExp(`\\b${p}\\.[A-Z]`).test(body)).map(p => `"${p}"`).join("\n")}\n)\n${body}` };
  }
  // Java has no way to name the original file, so remember where each one starts.
  let code = `import java.time.*; import java.util.*; import java.util.concurrent.*; import java.util.concurrent.atomic.*; import java.util.concurrent.locks.*; import java.util.function.*; import java.util.stream.*;\nclass Main { interface F { boolean run() throws Exception; } public static void main(String[] a) throws Exception { System.setOut(new java.io.PrintStream(System.out, true, "UTF-8")); Thread stop = new Thread(() -> { try { Thread.sleep(5000); } catch (Exception e) {} System.out.println("\\n${mark}T"); Runtime.getRuntime().halt(9); }); stop.setDaemon(true); stop.start(); ${checks.map((_, i) => `t(() -> new G().c${i}());`).join(" ")} } static void t(F f) { boolean ok = false; String e = ""; try { ok = f.run(); } catch (Throwable x) { e = x.toString().replace("\\n", " "); } System.out.println("\\n${mark}" + (ok ? 1 : 0) + " " + e); } }\nclass G { static class Log { void info(Object... a) {} } static Log log = new Log();\n${pre}\n`;
  const starts = []; for (const f of files) { starts.push({ name: f.name, at: count(code) - 1, n: count(f.text) }); code += f.text + "\n"; }
  return { code: code + checks.map((c, i) => `boolean c${i}() throws Exception { ${c} }`).join("\n") + "\n}", starts };
}
const OTHER = "(other code)";
// Keep only the useful part of a compiler's message.
function tidy(text, lang, files, starts) {
  let t = text.replace(/\r/g, "");
  if (lang === "java") t = t.split("\n").filter(l => !/^(Note:|Picked up|\d+ (error|warning)s?$)/.test(l)).join("\n").replace(/^(?:<source>|\S*?\.java):(\d+): (error: )?/gm, (_, n) => { const f = starts.find(f => n > f.at && n <= f.at + f.n); return f ? `${f.name} line ${n - f.at}: ` : OTHER + "\n"; });
  if (lang === "csharp") t = [...new Set(t.split("\n").filter(l => /error CS/.test(l)))].join("\n").replace(/^.*?([\w]+\.cs)\((\d+),\d+\): error CS\d+: /gm, "$1 line $2: ").replace(/ \[[^\]]*\]$/gm, "");
  if (lang === "go") t = t.split("\n").filter(l => !/^(#|note:)/.test(l)).join("\n").replace(/^(?:\S*\/)?(\w+\.go):(\d+)(:\d+)?: /gm, "$1 line $2: ");
  if (lang === "cpp") t = t.split("\n").filter(l => /error:/.test(l)).join("\n").replace(/^(\S+?):(\d+):\d+: (fatal )?error: /gm, "$1 line $2: ");
  // Only show errors in the player's own files. Anything else would show them the checks.
  const out = []; let keep = false;
  for (const l of t.split("\n")) { if (/^\S+ line \d+: /.test(l) || lang !== "java") keep = files.some(f => l.startsWith(f.name + " line")); else if (l === OTHER) keep = false; if (keep) out.push(l); }
  return out.slice(0, 6).join("\n").slice(0, 700) || "The rest of the app can't use this code now. Check you haven't renamed or removed something it calls.";
}
const read = (out, mark) => {
  const pass = [], errors = []; let slow = false;
  for (const l of out.split("\n")) if (l.startsWith(mark)) { const c = l[mark.length]; if (c === "T") slow = true; else { pass.push(c === "1"); if (l.length > mark.length + 2) errors.push(l.slice(mark.length + 2)); } }
  return { pass, slow, error: (errors[0] || "").slice(0, 300) };
};
module.exports = { program, tidy, read, ids: Object.keys(H), checks: (id, l) => H[id][l].length - 1 };
