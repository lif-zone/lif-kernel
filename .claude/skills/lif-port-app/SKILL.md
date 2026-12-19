---
name: lif-port-app
description: Port an existing web app (Vite, React, webpack, an app with a nodejs server) to run on LIF with lif-kernel, with minimal changes to its files. Use when asked to port, migrate or run an existing project on LIF, or to make "npx lif-kernel serve" work in it.
---

# Port an app to LIF

Goal: the app runs with `npx lif-kernel serve`, and its own files stay as
they are. Its old way to run (vite, webpack) keeps working.

Rules:

- Put what is for LIF in the `lif` section of `package.json`, and in new
  files (`src/main_lif.tsx`). Do not edit the files of the app when a line
  in `package.json` does it.
- Change one thing, load the page, read the first error. Repeat.
- When the kernel lacks something that many apps need, fix the kernel, not
  the app. Ask first.

Reference port: [colab-editor](https://github.com/lif-zone/colab-editor)
(Vite, React, TypeScript, a nodejs WebSocket server). The port added the
`lif` section, two new files, and changed two lines of the app.

## Steps

### 1. See what the app is

Read `package.json`, `index.html`, the start file (`src/main.tsx`), the
build configuration (`vite.config.ts`: proxies, aliases, plugins), and
`server.js` if there is one. The build configuration lists what the build
tool does for the app: LIF has to do each of these in another way.

### 2. Start it from its own index.html

```json
"lif": {
  "webapp": "./index.html",
  "web_exports": {
    "./src/main.tsx": "./src/main.tsx?mjs",
    "./vite.svg": "./public/vite.svg"
  }
},
"scripts": {"serve": "npx lif-kernel serve -p 1812"}
```

`index.html` has `<script type="module" src="/src/main.tsx">`. The
`web_exports` line sends that url to the file with `?mjs`, so the kernel
transpiles it. Add a line for every other root url of the html (icons).

Run it with a local kernel, in a test browser (skills lif-serve and
lif-test-browser), and go on by the errors.

### 3. JSX without `import React`

Error: `React is not defined`.

New build tools add the import of React to every JSX file. The kernel
turns JSX into `React.createElement()`, so `React` must exist. Add a start
file for LIF, and send the script of the html to it:

```tsx
// src/main_lif.tsx: lif-kernel starts here instead of main.tsx
import React from "react";
globalThis.React ||= React; // for JSX files
await import("./main.tsx");
```

```json
"./src/main.tsx": "./src/main_lif.tsx?mjs"
```

It must be `await import()`. A plain `import` runs before the line that
sets `React`.

### 4. CSS

| In the code | On LIF |
|---|---|
| `import "./App.css"` | works: the kernel adds the css to the page |
| `import "pkg/dist/x.css"` | works |
| `import sheet from "./x.css" with {type: "css"}` | works: the web standard |
| `import styles from "./x.module.css"` | not supported (css modules) |
| `@import "./other.css"` in a css file | works: the browser does it |
| `@import "pkg/x.css"` in a css file | 404: needs `lif.exports` |

For the last one, a line per package, with the directory of the css file:

```json
"exports": {"./src/primeicons/*": "npm:primeicons/*"}
```

### 5. A package whose imports are not found

Error: `404 .../.lif.imp/primereact/api?imp=...`

The package has no `exports`, and `primereact/api` is a directory with its
own `package.json` (`"module": "./api.esm.js"`). The kernel does not read
it. Give the package `exports` with `lif.patches`, a line per directory
that is imported:

```json
"patches": {"primereact": {"./package.json": {"json": {"exports": {
  "./api": "./api/api.esm.js",
  "./icons/*": "./icons/*/index.esm.js",
  "./resources/*": "./resources/*"
}}}}}
```

A package imports its own directories too: load the page again after each
404, until there is none. Add a line also for the other paths of the
package that are used (here `./resources/*`, for its css).

### 6. nodejs modules

A package asks for a nodejs module (`util`, `fs`, `stream`).

- The kernel has its own `events`, `net`, `tls`, `dns`, `path`, `os`,
  `process`, `tty`, `vm`, `punycode`, `domain`, `constants`, `console`,
  `querystring`.
- `assert` is given by the kernel as the npm package `assert@2.1.0`, and
  `assert/strict` with it.
- Each of these is also given by its `node:` name (`node:path`). An app's
  own `path` line does not change `node:path`; its own `node:path` line
  does.
- A module that is asked for and not needed (lodash does
  `require('util')` in a try/catch): make it empty. Without it the page may
  still work, but it loads the real npm package and all its dependencies.

  ```json
  "dependencies": {"util": "npm:lif-kernel/empty"}
  ```

- A module that is needed: a browser package of npm
  (`"crypto": "npm:crypto-browserify@3.12.1"`).

Use `lif.dependencies`, not `overrides`: it leaves alone a package that
lists the module itself.

### 7. The server of the app

LIF has no app server. What the server did moves to the browser:

- **Serves files, routes pages**: the kernel does it. Drop it.
- **Proxies requests to other sites**: LIF gives `fetch()` and sockets
  without CORS limits. See the lif-kernel README.
- **Connects the users to each other** (chat, shared editing): the pages
  talk to each other over lifnet. See the skill lif-net-pages.

Keep the code of the app unchanged: put the new code in its own file,
load it from `main_lif.tsx` before the app, and let it stand in for what
the app expects. colab-editor opens a `WebSocket` to `/api/editor`:
`src/collab_lif.js` replaces `globalThis.WebSocket` with a class that
returns its own object for that url, and the real `WebSocket` for any
other.

### 8. Keep the old way working

- A new file for LIF that TypeScript must not check: make it `.js`, and
  import it with `// @ts-ignore`. `tsc` checks every `.ts` and `.tsx` in
  `src`, and the packages that only LIF loads are not installed.
- Packages that only LIF needs go in `lif.dependencies`.
- Check the types of a new `.tsx` with `tsc --noEmit` if a TypeScript is
  installed.
- Say what was not tested: without `npm install` the old build cannot run.

### 9. Check

With the skill lif-test-browser: the page shows, no errors in the console,
all the css files loaded, and the app does its work (two pages for an app
with several users). Measure the first load and a reload.

## Other things to know

- `import.meta.resolve("./file")` works. With a package name it fails: use
  the url `/.lif/npm/PACKAGE/FILE`. The version comes from `package.json`.
- Any file of any package is a url: `/.lif/npm/react/package.json`.
- Importing a `.ts` or `.tsx` file needs the extension, or `lif.alt`.
- A real bug of the app may show only now. Fix it in the app, in as few
  lines as possible, and say so. In colab-editor the first edit lost
  spaces and lists, also with its own server.
