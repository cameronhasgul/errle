// Dates and scoring, shared by the page and the server. Everyone can read this file.
(function (root, make) {
  if (typeof module === "object" && module.exports) module.exports = make();
  else root.RC = make();
})(typeof self !== "undefined" ? self : this, function () {
  const START = "2026-12-25"; // day of puzzle 1. Change this to your launch date.
  const LIMIT = 300;          // seconds
  const MAX_GUESSES = 4;      // runs that can fail before the game ends
  const LANGS = { python: "Python", java: "Java", javascript: "JavaScript", cpp: "C++", csharp: "C#", go: "Go" };

  // ---- rules ----
  // Everyone shares one calendar, UK time, so the day changes at the same moment for all.
  function today(d) {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(d || new Date());
  }
  const days = iso => Math.floor(Date.parse(iso + "T00:00:00Z") / 864e5);
  const dayNumber = d => days(today(d)) - days(START) + 1;
  const dateOf = n => new Date((days(START) + n - 1) * 864e5);
  // Weeks run Monday to Sunday. 1 January 1970 was a Thursday.
  const weekOf = n => Math.floor((days(START) + n - 1 + 3) / 7);
  // First run is worth 1000. Each failed run costs 250, and time costs up to 200.
  const score = (runs, secs) => 1000 - 250 * (runs - 1) - Math.floor(Math.min(secs, LIMIT) / LIMIT * 200);

  return { START, LIMIT, MAX_GUESSES, LANGS, today, dayNumber, dateOf, weekOf, score };
});
