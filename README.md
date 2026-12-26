# Errle

A daily debugging game: [errle.com](https://errle.com)

Every day there's a new broken codebase, the same one for everyone, and you get 5 minutes and 4 runs to fix it. You can play in Python, Java, JavaScript, C++, C# or Go.

The real problems aren't in this repo, because the answers would be too. It comes with one small example so everything runs.

## Tech stack

```mermaid
flowchart LR
    P[Page<br/>HTML, CSS, JavaScript<br/>CodeMirror] --> A[API<br/>Node.js on Vercel]
    A --> Q[JavaScript answers<br/>QuickJS]
    A --> C[Python, Java, C++, C#, Go<br/>Compiler Explorer]
    A --> R[Games and scores<br/>Upstash Redis]
```

Plain JavaScript, with no framework.

## Run it
You need Node 20 or newer. There's nothing to install and no build step.

```
node dev.js
```

Then open http://localhost:3000. Scores are saved in `.local-scores.json`.

## How it works
- `public/` is the site: plain HTML, CSS and JavaScript.
- `api/` is what the page talks to. `puzzle.js` gives the description, `play.js` runs the game and `scores.js` is the leaderboard.
- `server/puzzles.js` holds the problems, `server/checks.js` and `server/compile.js` say what a fix has to do, and `server/judge.js` runs the player's code.

The server keeps the clock, counts the runs, judges the code and writes the score. The browser only gets the code once you press Start, and the answer once your game is over.

JavaScript runs on the server inside QuickJS, with no files or network, a memory limit and a 2 second limit. The other languages are sent to [Compiler Explorer](https://godbolt.org).

## Tests
```
npm test                  # Python and JavaScript
node tests/problems.js all    # every language, if you have g++, a JDK, Go and .NET
node tests/security.js    # tries to cheat
```

## Put your own online
1. In `public/common.js`, set `START` to your launch date.
2. Add your problems to `server/puzzles.js`, `server/checks.js` and `server/compile.js`. Keep that copy private, or players can read the answers.
3. Deploy it to Vercel and add an Upstash Redis database under Storage. Vercel sets the keys as environment variables, so none go in the code.

## Credits
[CodeMirror](https://codemirror.net), [Devicon](https://devicon.dev), [QuickJS](https://bellard.org/quickjs/), [Compiler Explorer](https://godbolt.org), Vercel and Upstash.
