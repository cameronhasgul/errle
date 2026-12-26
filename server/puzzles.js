/* Errle: the problems and their answers. Server only: never move this into public/.

   Adding a puzzle: copy one object in PUZZLES and change it.
   `about` says what the code does, `alert` what went wrong with a real example, and `want` what should happen.
   Everything the checks test should be in `want`, without saying where the bug is.
   "=== name" starts a file. Markers at the end of a line are removed before display:
     @@  a correct answer, and the line(s) that `fix` replaces
     @~  also accepted as correct
     @=  replaced by `fix`, but not an answer (closing brackets)
   Then add its id to ORDER. */
  // Which problem runs on which day, day 1 first. It starts again at the end.
  const ORDER = ["example"];
  const s = String.raw;

  const PUZZLES = [
    {
      id: "example", from: "Sam, customer support", sector: "tech",
      company: "Example Shop", kind: "online shop",
      title: "Paid for free delivery",
      about: "This code works out what delivery costs. Orders of £50 or more get it free. Everyone else pays £4.",
      alert: "A customer spent exactly £50 and was still charged £4 for delivery.",
      want: ["An order of exactly £50 gets free delivery.", "An order under £50 pays £4."],
      log: `order 1  £50.00  delivery £4.00
order 2  £50.01  delivery £0.00`,
      clues: ["Order 2 was only a penny more. What changed?", "Read the rule again: £50 or more."],
      answer: "The code only gives free delivery above £50, so an order of exactly £50 misses out.",
      code: {
        python: s`=== delivery.py
FREE_FROM = 50

def delivery_for(total):
    if total > FREE_FROM:@@
        return 0
    return 4`,
        java: s`=== Delivery.java
static final double FREE_FROM = 50;

static int deliveryFor(double total) {
    if (total > FREE_FROM) {@@
        return 0;
    }
    return 4;
}`,
        javascript: s`=== delivery.js
const FREE_FROM = 50;

function deliveryFor(total) {
  if (total > FREE_FROM) {@@
    return 0;
  }
  return 4;
}`,
        cpp: s`=== delivery.cpp
const double FREE_FROM = 50;

int delivery_for(double total) {
    if (total > FREE_FROM) {@@
        return 0;
    }
    return 4;
}`,
        csharp: s`=== Delivery.cs
const double FreeFrom = 50;

int DeliveryFor(double total)
{
    if (total > FreeFrom)@@
        return 0;
    return 4;
}`,
        go: s`=== delivery.go
const freeFrom = 50.0

func deliveryFor(total float64) int {
    if total > freeFrom {@@
        return 0
    }
    return 4
}`
      },
      fix: {
        python: "    if total >= FREE_FROM:",
        java: "    if (total >= FREE_FROM) {",
        javascript: "  if (total >= FREE_FROM) {",
        cpp: "    if (total >= FREE_FROM) {",
        csharp: "    if (total >= FreeFrom)",
        go: "    if total >= freeFrom {"
      }
    }
  ];

  const idFor = n => ORDER[(((n - 1) % ORDER.length) + ORDER.length) % ORDER.length];
  const puzzle = id => PUZZLES.find(p => p.id === id);

  function load(id, lang) {
    const files = [], answers = [], fixed = [];
    puzzle(id).code[lang].split(/^=== /m).filter(Boolean).forEach((part, f) => {
      const [name, ...lines] = part.replace(/\n$/, "").split("\n");
      files.push({ name, lines: lines.map((line, i) => {
        const m = line.match(/@[@~=]$/);
        if (m && m[0] !== "@=") answers.push([f, i]);
        if (m && m[0] !== "@~") fixed.push([f, i]);
        return m ? line.slice(0, -2) : line;
      }) });
    });
    const groups = [];
    fixed.forEach(([f, i]) => { const g = groups.at(-1); if (g && g.f === f && g.i + g.n === i) g.n++; else groups.push({ f, i, n: 1 }); });
    const parts = puzzle(id).fix[lang].split("\n---\n");
    return { files, answers, fixed, fixes: groups.map((g, k) => ({ ...g, text: parts[k] })) };
  }
  module.exports = { ...require("../public/common.js"), PUZZLES, ORDER, idFor, puzzle, load };
