---
name: lif-test-browser
description: Test a LIF app or a lif-kernel change in headless Chrome - load a page, read its errors, check several pages together, measure a first load. Use after a change in lif-kernel or in a LIF app, before saying that it works.
---

# Test in a browser

A change in the kernel or in an app is checked in a real browser: most of
the kernel runs in a service worker, and node cannot run that.

## The script

`scripts/page_load.mjs` loads a url in a new headless Chrome. The browser
is empty every time, so it measures a first load.

```
node ~/lif-kernel/.claude/skills/lif-test-browser/scripts/page_load.mjs \
  URL [options]
```

| Option | Meaning |
|---|---|
| `--wait SELECTOR` | the page shows when this element exists. Default: any element in `<body>` |
| `--timeout SEC` | default 90 |
| `--pages N` | open N pages of the url, one after the other |
| `--reload` | load every page again when it shows: a second load |
| `--eval JS` | print the value of this expression in every page |
| `--sleep SEC` | wait before `--eval` |
| `--shot FILE` | a screenshot of the last page. Read the file to see it |
| `--requests` | report the requests of the page and of the kernel, by host |
| `--cpu` | report where the cpu time goes, in the page and in the kernel |

It prints every error of the page: exceptions, `console.error`, and
answers with status 400 and up. Exit code 1: the page did not show.

It needs `puppeteer-core` (in the `devDependencies` of lif-kernel: `npm
install` there) and Chrome at `/usr/bin/google-chrome`, or at `$CHROME`.

## A test, step by step

```
cd ~/my-app
node ~/lif-kernel/bin/lif-kernel.js serve -p 1812 --no-peer \
  > /tmp/serve_1812.log 2>&1 &
server=$!
sleep 1.5
node ~/lif-kernel/.claude/skills/lif-test-browser/scripts/page_load.mjs \
  http://localhost:1812/ --wait .my-app --reload
kill $server
```

- Use the local kernel (`~/lif-kernel/bin/lif-kernel.js`), not `npx`:
  `npx` runs the published version, without your change.
- Use a port that no project uses, and `--no-peer`.
- Stop the server by its process id when done. Stop only what you started.
- Give `--wait` an element that only the working app has. The default
  also accepts the error page of the kernel.

## What to check

| To check | How |
|---|---|
| The app starts | `--wait` its main element. No error lines |
| All the css loaded | `--eval "[...document.styleSheets].map(s=>s.href+' '+s.cssRules.length)"` |
| A font loaded | `--eval "document.fonts.load('16px primeicons').then(f=>f.length)"`: not 0 |
| The app does its work | `--eval` an expression that reads its state |
| Several users | `--pages 2 --sleep 4 --eval ...`: all pages give the same |
| First load, second load | `--reload`: the two times |
| What makes it slow | `--requests --cpu`: see the skill lif-debug-load |

A test that needs actions (typing, clicks) needs its own script: copy
`page_load.mjs` and add them with the puppeteer API (`page.click()`,
`page.keyboard.type()`, `page.evaluate()`).

## How much to test

- Test what the change touches, and one load of a real app.
- Run each case that you report. Say which cases did not run.
- A test that takes more than about a minute: ask first.
- A first load takes 15 to 40 seconds for a mid-size app. It is the
  packages from the cdns, not a hang.

## Other tests

- `node --input-type=module -e "await import('./kernel.js')"` in
  lif-kernel: the self-tests of `kernel.js`, `lpm.js`, `reg.js`, `ast.js`.
  They run when the file is imported. No error: all passed.
- `npm test` in lif-kernel: the mocha test `test/browser.js`.
- A real Chrome with a display, controlled by CDP: see `CLAUDE.md` of
  lif-kernel.
