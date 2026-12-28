---
name: lif-kernel-dev
description: Change lif-kernel itself - where each part is (index.html, kernel_init.js, kernel.js, boot.js, lpm.js, reg.js, ast.js, compat), the checks to run, the rules of a kernel change (cache_ver, exports, generated code), and the code style. Use before editing any file of lif-kernel.
---

# Change lif-kernel

## The parts

| File | Runs in | What it does |
|---|---|---|
| `index.html` | the page | passes the server configuration to `boot_init.js` |
| `boot_init.js` | the page | registers the service worker, shows the load progress and errors, starts `boot.js` |
| `lif_kernel_sw.js`, `kernel_init.js` | the service worker | loads the kernel, answers while it loads, passes the kernel's own files |
| `kernel.js` | the service worker | answers every `/.lif/` request: resolves the package and the file, transpiles, wraps cjs/amd as esm, caches |
| `lpm.js` | both | names and paths: lfile, lmod, `exports`, dependencies, patches. Pure functions with tests |
| `reg.js` | the service worker | fetches from the cdns (skill lif-cdn) |
| `ast.js` | the service worker | Babel: TS and JSX to JS, and the imports and exports of a file |
| `boot.js` | the page | starts the app, runs `require()` and AMD, the functions that generated code calls |
| `util.js`, `rpc.js`, `ipc.js` | both | helpers, messages between the page and the worker |
| `compat/` | the page | nodejs modules for the browser (`events`, `net`, `path`, ..., `empty`) |
| `net/` | both, and node | lifnet: sockets and tcp over the LIF network |
| `web/` | node | `serve` and `gateway`: http, https, dns, ssl |

A module is imported in a page as `/.lif/<lfile>?imp`. The kernel answers
with JS that it generates. Its code calls functions of `boot.js` through
`globalThis.$lif.boot.<name>`: a new one is added to the `lif.boot` object
at the end of `boot.js`.

## Before a change

- The user decides the design. For anything that is not a plain fix: say
  the plan, and wait for a yes. A question is not a yes.
- Do only what was asked. Tell about other things you see, do not fix
  them.
- Read the code around the change, and use its names and its words.

## Checks

```
cd ~/lif-kernel
node --input-type=module -e "await import('./kernel.js')"   # self-tests
npx eslint FILE
```

- The self-tests of `kernel.js`, `lpm.js`, `reg.js`, `ast.js` run when the
  file is imported. Add a test next to the others for a new case
  (`test_lpm()`, `test_ast()`, `test_reg()`).
- In self-tests, declare `let t = (input, v)=>assert_eq(v, fn(input));`
  once. Write each case as a short `t(input, expected);` call. Reassign
  `t` for the next group of cases. See `test_server()` in `web/server_lib.js`.
- Then a browser: the skill lif-test-browser. Node cannot run the service
  worker.
- Say what ran, and what did not.

## Rules of a kernel change

- **`cache_ver`** (`kernel.js`): raise it by one when an answer that
  browsers already stored would now be wrong (the same url gives another
  content, a table has another meaning). Every browser then starts with
  an empty cache: say so.
- **A new file of `compat/`**: add it to `files` and to `exports` of
  `package.json`. A nodejs module that every app gets: also a line in
  `builtin_nodejs` of `kernel.js`.
- **A file that a function `require()`s** must be CommonJS
  (`module.exports`): an ES module cannot be loaded there.
- **A new file that the service worker loads**: add it to `kernel_files`
  of `web/server_lib.js`, so that a change in it updates the worker.
- **`npx lif-kernel`** runs the published version. A project that needs
  the change needs a new publish.
- A failure is thrown, up to the error page. No silent retry or reload.

## Code style

- 2 spaces. Lines up to 80 columns.
- `(a, b)=>code`, `async()=>`: no spaces around `=>`.
- `a==b`: no spaces around `==`. `==`, not `===`, for strings and numbers.
- The statement of `if`, `for`, `while` is on the next line:

  ```js
  if (x)
    return;
  ```

- `} else if (`, `} else {`, `} catch(err){`: on the line of the closing
  brace. `catch(err){`: no space before `(`.
- `await`, not `.then()`.
- No `new Promise`: `ewait()` of `util.js` gives a wait object
  (`wait.return(v)`, `wait.throw(err)`, `await wait`).
- `// Section Name`: plain comments. Short: say what is not seen in the
  code. Keep the comments and the names of the user.
- One word per thing, the word that the code already uses: `cdn`,
  `not_exist`, `'cdn_fail'`. No new term when one exists.
- All text is Jungo (see `CLAUDE.md`): simple words, nothing extra.
