---
name: lif-debug-load
description: Find why a LIF app fails to load or loads slowly - the common console errors of lif-kernel and their causes, recording requests, a CPU profile of the service worker, cache and DevTools pitfalls. Use when a LIF page shows an error, stays empty, or is slow.
---

# Debug a load

First get the facts: load the page with the skill lif-test-browser, and
read all the errors. Fix the first one: the later ones often follow from
it.

## A load that fails

| Error | Cause | Fix |
|---|---|---|
| `404 /.lif/<pkg>/.lif.imp/<name>/<dir>?imp=...` | The package has no `exports`, and `<dir>` has its own `package.json`. The kernel does not read it | `lif.patches`: give the package `exports` (skill lif-package-json) |
| `404 /.lif/local/<app>//src/<name>/file.css` | `@import "<name>/file.css"` in a css file means a package. A browser reads it as a file | `lif.exports`: `"./src/<name>/*": "npm:<name>/*"` |
| `Failed to fetch dynamically imported module: .../main.tsx?imp` | An import below it failed | Look for the 404 or the error before this line |
| `Failed to resolve module specifier X` | `import.meta.resolve()` of a package name. The kernel rewrites only `import` | Use the url `/.lif/npm/X` |
| `React is not defined` | JSX without `import React` | Set `globalThis.React` before the app (skill lif-port-app) |
| `failed loading css URL` | The css file, or an `@import` in it, got a 404 | Find the 404 |
| `Expected a JavaScript module script ... MIME type of text/css` | `import "./x.css"` on an old kernel | Update the kernel |
| `cannot dynamic sync require(X) mjs` | A CommonJS file does `require()` of an ES module inside a function | Give it a CommonJS file: `lif.dependencies` |
| `app not found: X` | `lif.webapp` names a file that does not exist | Fix `lif.webapp` |
| `WebSocket connection to ws://localhost:PORT/... failed` | The app expects its own server | Skill lif-port-app, the server step |
| `serve needs a package.json` | No `package.json` with a `name` in the directory | Add it |

Not errors:

- `dynamic sync require(X) in FILE`: a `require()` inside a function. The
  file is fetched while the page waits. It works, but it is slow.
- `Atomics slow`: that wait took long.
- Errors of `require()` inside a `try/catch` of a package (lodash asks for
  `util`): the package goes on without the module. Make the module empty:
  `"util": "npm:lif-kernel/empty"`.

To see more: `localStorage.lif_boot_D = 1` in the page turns on the debug
log of `boot.js`.

## A load that is slow

Measure before guessing:

```
page_load.mjs URL --wait SELECTOR --reload --requests --cpu
```

What the numbers mean:

| Sign | Meaning |
|---|---|
| First load slow, reload fast | Normal: the first load fetches and transpiles all the packages. The kernel keeps the results |
| Reload also slow | The cache does not work. See below |
| `NOTE: this machine stopped` | A VM or a laptop that stopped. Not a problem of LIF: measure again |
| Many requests to a host, each fast | They wait for each other: a file must be parsed before its imports are known |
| One host slow (seconds per small file) | A cdn problem: skill lif-cdn |
| `registry.npmjs.com` is most of the KB | The version lists of npm. The list of react is 1.4MB |
| cpu of service_worker: `tr_js_to_ast`, `parse_ast` | Babel parses every JS file to find its imports |
| cpu of page: `Atomics_wait` | The page waits for a `require()` inside a function |

A first load of colab-editor (about 190 requests to cdns, 6MB): 17 to 30
seconds on a 2 core VM, and 4 seconds for a reload.

## A reload that fetches everything again

- **DevTools "Disable cache"** (Network tab) is on while DevTools is open.
  Sign in a HAR file: every request has `cache-control: no-cache` and
  `pragma: no-cache`, and no `if-none-match` or `if-modified-since`.
  It was seen on again after it was turned off: check it every time.
- **`/.lif/kernel/ver_refresh`** was opened: the versions of all the
  dependencies are asked again.
- **A new kernel** with a higher `cache_ver` starts with an empty cache.
- **The cache was cleared**: `/.lif/kernel/cache_clear`, or the site data.

## A HAR file from the user

The user saves `log.har` from DevTools. Read it with a script, do not
print it. Per request: `request.url`, `response.status`, `time`,
`timings`, the request headers (cache), `response.bodySize`. Count the
requests by host and by status, list the slowest, and check the sign of
"Disable cache" first.

## Report

Say what was measured and what is a guess. One run is one sample: cdn
speed changes from run to run.
