---
name: lif-package-json
description: Reference of the "lif" section of package.json, which tells lif-kernel how to load an app - webapp, web_exports, exports, dependencies, overrides, patches, alt, transform. Use when writing or changing the package.json of a LIF app, or when an import or a url of an app is not found.
---

# The `lif` section of package.json

lif-kernel reads the `package.json` of the app and of every package it
loads. It needs no other configuration file. Everything that is for LIF
only is in the `lif` section: npm, vite and node do not read it.

A field of `lif` is read before the field of the same name outside it:
`lif.dependencies` before `dependencies`, `lif.exports` before `exports`.
Both are used.

## webapp

The file that starts the app.

```json
"lif": {"webapp": "./main.jsx"}
"lif": {"webapp": "./index.html"}
```

- `.js .jsx .ts .tsx`: the file is imported. It builds the page.
- `.html`: the file becomes the page. See `web_exports` for its scripts.

## web_exports

Maps a url at the root of the site (`/logo.png`) to a file.

```json
"web_exports": {
  "./*.png": "./*.png",
  "./vite.svg": "./public/vite.svg",
  "./src/main.tsx": "./src/main_lif.tsx?mjs",
  "./lib/*": "npm:some-package/*"
}
```

- The target is a file of the project (`./`) or of a package (`npm:`).
- `?mjs` on the target: the kernel transpiles the file and serves it as a
  JS module. Needed for a `<script type="module" src="/src/main.tsx">` of
  an `index.html`.
- It is not checked for a url that starts with `/.lif/`. A relative url
  inside a file of the app is such a url: use `exports` for it.

## exports

As `exports` of npm: maps a path of the package to a file. `lif.exports`
adds two things: it is for LIF only, and the target may be another package.

```json
"exports": {
  "./src/primeicons/*": "npm:primeicons/*"
}
```

Use: `src/index.css` has `@import "primeicons/primeicons.css"`. A browser
reads it as a file next to `index.css`: `src/primeicons/primeicons.css`.
This line gives it the file of the package.

A pattern has one `*`. Two (`./*/*.js`) do not work.

## dependencies

The version, or the place, of a module that the app or its packages import.

```json
"dependencies": {
  "react": "^18.2.0",
  "buffer": "6.0.3",
  "components": "./components",
  "util": "npm:lif-kernel/empty",
  "crypto": "npm:crypto-browserify@3.12.1",
  "stream": "npm:readable-stream@4.7.0/readable.js",
  "my-lib": "github:my-user/my-lib#main"
}
```

| Value | Meaning |
|---|---|
| `^18.2.0`, `6.0.3` | a version of the npm package of that name |
| `./dir`, `./file.js` | a directory or a file of this package |
| `npm:name`, `npm:name@ver`, `npm:name@ver/file` | another npm package, or a file of it |
| `github:user/repo#ref` | a git repository. Also `gitlab:` |

A key may be a name with a path, as in an import map of a browser. It is
for that import exactly, and its value is used as it is (no path is added):

```json
"dependencies": {
  "assert/strict": "npm:lif-kernel/assert_strict",
  "components/old.js": "./components/new.js"
}
```

It comes before the line of the name: `assert/strict` goes by this line,
`assert` and `assert/other` by the `assert` line. Also in `overrides`.

How an import of `name` is resolved:

1. `overrides` of the package that imports, or of a package that loaded it
   (up to the app).
2. The dependencies of the package that imports: optional, regular, peer,
   dev.
3. What it left open: the dependencies of the packages that loaded it, up
   to the app.
4. The table of the kernel for nodejs modules (`events`, `net`, `tls`,
   `dns`, `path`, `os`, `process`, `tty`, `vm`, `punycode`, `domain`,
   `constants`, `console`, `querystring`): `lif-kernel/<name>`.
   `assert` in this table is the npm package `assert@2.1.0`, and
   `assert/strict` is its strict mode.
   Each name is there also as `node:<name>`: `node:path` asks explicitly
   for the one of nodejs, so a `path` line of the app does not catch it,
   and a `node:path` line does.
5. Nothing found: the newest version of the npm package of that name.

So `dependencies` of the app gives a module to a package that does not list
it. A package that lists the module keeps its own.

`npm:lif-kernel/empty` is an empty module: for a nodejs module that the code
asks for and does not need in the browser.

## overrides

As `dependencies`, but it wins over the dependencies of every package.
Use it only when a package lists a version that must be replaced.
Otherwise use `dependencies`.

## patches

Changes a file of a package when it is loaded. Two patch systems:

```json
"patches": {
  "primereact": {
    "./package.json": {
      "json": {"exports": {"./api": "./api/api.esm.js"}}
    }
  },
  "some-package@1.2.3": {
    "./lib/file.js": {
      "replace_line": {"the whole old line": "the new line"}
    }
  }
}
```

- `json`: merged into a JSON file. `null` deletes a key.
- `replace_line`: replaces whole lines of a text file (compared without
  the spaces around them).
- The key is the name of the package, with or without a version.

Main use: a package without `exports` whose directories have their own
small `package.json` (`primereact/api/package.json`). The kernel does not
read those: give it `exports`.

## alt

What to try when an import has no file extension. Default:
`[".js", "/index.js"]`.

```json
"alt": [".js", ".jsx", ".ts", ".tsx", "/index.js", "/index.tsx"]
```

## transform

Handles files as another type, by a glob:

```json
"transform": {"./src/**/*.js": {"type": "jsx"}}
```

`"type": "url"`: an import of the file gives its url, as vite and webpack do
for an image. For a package that has `import icon from './icon.png'`:

```json
"transform": {"./lib/**/*.png": {"type": "url"}}
```

One import can ask the same with `?url`:
`import icon from './icon.png?url'`. Neither is a web standard: in your own
code use `import.meta.resolve('./icon.png')`.

## A full example

`package.json` of [colab-editor](https://github.com/lif-zone/colab-editor):
a Vite + React app that also runs on LIF. Only the `lif` section and the
`serve` script were added.
