# [LIF](https://lif.net): A [browser based](https://start.lif.net) [Blockchain](https://fullnode.lif.net) [OS](https://os.lif.net)

[github/gitlab/npm](#lif-fetches-githubgitlabnpm) +
[webpack/vite/browserify/jspm/esm.sh](#lif-replaces-webpackvitebrowserifyjspmesmsh) +
[cjs/amd/esm](#lif-handles-cjsamdesm) +
[jsx/tsx/vue](#lif-transpiles-jsxtsxvue) +
[nextjs/express/serve](#lif-replaces-nextjsexpressserve) +
[what it implements of each](#what-lif-implements-of-each-tool) +
[NodeJS](#lif-provides-nodejs-networking) +
[app serving](#lif-replaces-app-serving) +
[dns](#lif-is-a-dns-server) +
[mail](net/mail.md) +
[https](#lif-is-an-https-server) +
[bitcoin/inscriptions/ipfs/bittorrent](#lif-fetches-bitcoininscriptionsipfsbittorrent)

[<img src="screenshot.png" width="100%">](https://lif.net)

[![lint](https://github.com/lif-zone/lif-kernel/actions/workflows/lint.yml/badge.svg)](https://github.com/lif-zone/lif-kernel/actions/workflows/lint.yml)
[![test](https://github.com/lif-zone/lif-kernel/actions/workflows/test.yml/badge.svg)](https://github.com/lif-zone/lif-kernel/actions/workflows/test.yml)

**LIF** (liff, leaf, life, chai, 18) is JS OS and Network.

lif-kernel is the kernel of the LIF operating system. It gives the core
services of the system: everything that is needed so that you can register
a domain and use it in any LIF participating site nodes
([add yours!](#add-your-own-node)):

[lif.net](https://lif.net) |
[pub.site](https://pub.site) |
[fartyfart.com](https://fartyfart.com) |
[zon.life](https://zon.life) |
[lif-coin.com](https://lif-coin.com) |
[bright.life](https://bright.life) |
[lif.site](https://lif.site) |
[lifnet.net](https://lifnet.net) |
[lifnet.com](https://lifnet.com) |
[lifcoin.com](https://lifcoin.com) |
[site.center](https://site.center) |
[lifsite.com](https://lifsite.com) |
[lifnet.io](https://lifnet.io) |
[lifcoin.org](https://lifcoin.org)

## Run

A single command runs everything:

```
$ npx lif-gateway
```

Open http://localhost:1842 in the browser, and start surfing to LIF sites.

Now all LIF domains are served from there: `wallet.localhost:1842`,
`explorer.localhost:1842` etc.

Serve a webapp that you develop, from its directory:

```
$ cd my-app
$ npx lif-serve
```

`lif-serve` prints both http://localhost:3000 and a URL based on the
package name. For example, `My.App` gets http://my-app.localhost:3000.
Run `npx lif-serve --pkg-domain demo` to use http://demo.localhost:3000
instead. The package name and module paths stay the same.
To use another port, run `npx lif-serve -p 5000` or `PORT=5000 npm run serve`.

The project runs on `localhost`, `127.0.0.1` and its chosen subdomain.
Other `*.localhost` names use the LIF gateway on the same port. For example,
open http://wallet.localhost:3000 to load the registered wallet site.

## Write a webapp

[lif-basic](https://github.com/lif-zone/lif-basic) is a minimal React
webapp: three files, no build step. Start from it.

## LIF fetches github/gitlab/npm

LIF fetches and runs sites and modules directly from GitHub, GitLab and
npm. A site is a webapp link to its source code:

```
"webapp": "github:lif-zone/lif-basic"
"webapp": "gitlab:my-user/my-app"
"webapp": "npm:lif-basic"
```

A domain can also supply the boot package as JSON. For example, this
registration opens PDF directly:

```json
{"webapp":{"lif":{"webapp":"github:lif-zone/puter-apps","args":{"app":"pdf"}}}}
```

The entry module can read the boot package as `globalThis.$lif.boot.pkg`.
Here, `globalThis.$lif.boot.pkg.lif.args.app` is `"pdf"`. These values are
public and separate from the visitor's query string.

Try any of them, without registering a domain:
[lif.net/?webapp=github:lif-zone/lif-basic](https://lif.net/?webapp=github:lif-zone/lif-basic)

Inside a LIF site, any file of any package is a URL:

```
<img src="/.lif/npm/lif-kernel/lif_coin.svg">
<img src="/.lif/git/github.com/my-user/my-repo/logo.png">
```

## LIF replaces webpack/vite/browserify/jspm/esm.sh

The work of webpack, vite and browserify is done at runtime, in the service
worker: it collects and resolves the dependencies, transpiles TS and JSX,
handles cjs/amd/esm, links the modules, and caches the results, so that
the next loads are fast. There is no build step and no dev server.

Like esm.sh and jspm, any npm package is ready to be imported from the
browser. But it is not built for you on a CDN server: the service worker
fetches the original source code of the package, and builds it in your
browser.

[lif-explorer](https://github.com/lif-zone/lif-explorer) was built with
browserify and babelify. In LIF it runs directly from its source code:
[explorer.lif.net](https://explorer.lif.net)

[colab-editor](https://github.com/lif-zone/colab-editor) is a vite app. In
LIF it runs directly from its source code:
[colab-editor.pub.site](https://colab-editor.pub.site)

## LIF handles cjs/amd/esm

The format of each module is detected by parsing its AST. Formats can be
mixed: an ESM module can import CJS and AMD modules, and a CJS module can
require ESM and AMD modules. Where possible a module is upgraded to ESM (a
CJS module is automatically wrapped in an ESM module), instead of
downgrading everything to CJS.

## LIF transpiles jsx/tsx/vue

The service worker transpiles the source code on the fly, and caches the
results to make future loads faster.

## LIF replaces nextjs/express/serve

LIF does the server side (the NodeJS side) of these in the service worker:
serving the pages and the files, routing, and transpiling. This is where
all the magic happens: the service worker handles all the requests to
`/.lif/`, and does the fetching, transpiling, caching and linking.

- nextjs: [lif-os](https://github.com/lif-zone/lif-os) is a nextjs app. Its
  client side nextjs code runs in the browser without modifications, with
  no `next build` and no `next dev`: [os.lif.net](https://os.lif.net)
- express: [lif-explorer](https://github.com/lif-zone/lif-explorer) was
  served by an express server, with pug templates and a prerender server.
  In LIF it needs none of them: [explorer.lif.net](https://explorer.lif.net)
- serve: there is no need for a static file server (`npx serve`) to serve
  the files of your site.

## What LIF implements of each tool

LIF aims to run a project of any of these as it is, from its source code.
This is what it implements of each one today, with projects that use it.

### Browsers

LIF adds nothing to the language: the code that runs is standard ESM, in
the browser's own module system.

- `import`, `export` and dynamic `import()`.
- Import attributes: `import style from './a.css' with {type: 'css'}` and
  `import data from './a.json' with {type: 'json'}`.
- `import.meta.url` and `import.meta.resolve('./logo.svg')`: any file of
  any package is a URL.
- Web Workers and service workers.
- As in an import map, a name with a path can be mapped by itself:
  `"assert/strict": "npm:lif-kernel/assert_strict"` in `lif.dependencies`.

Examples: [lif-basic](https://github.com/lif-zone/lif-basic) (three files),
a css import with an attribute in
[lif-coin/browser/main.tsx](https://github.com/lif-zone/lif-coin/blob/master/browser/main.tsx),
`import.meta.resolve()` in
[lif-wallet/wallet.jsx](https://github.com/lif-zone/lif-wallet/blob/main/wallet.jsx).

### NodeJS

- `require()`: at the top of a file, under a condition
  (`process.env.NODE_ENV`), and inside a function.
- `require()` of an ES module and `import` of a CommonJS module
  ([cjs/amd/esm](#lif-handles-cjsamdesm)).
- The `exports`, `main`, `module` and `browser` fields of `package.json`.
- NodeJS modules that LIF gives, with no line in `package.json`: `events`,
  `net`, `tls`, `dns`, `path`, `os`, `process`, `tty`, `vm`, `punycode`,
  `domain`, `constants`, `console`, `querystring`, `assert`,
  `assert/strict`. Each also by its `node:` name (`node:path`).
- Other NodeJS modules (`crypto`, `stream`, `http`, `zlib`, `util`) are
  taken from npm by a line in `package.json`.
- `import 'lif-kernel/node_env'` sets the globals of NodeJS: `process`,
  `Buffer`, `global`, `setImmediate`.

Examples: [lif-coin](https://github.com/lif-zone/lif-coin) is a NodeJS full
node (a fork of bcoin) that runs in the browser: the globals in
[browser/_main.js](https://github.com/lif-zone/lif-coin/blob/master/browser/_main.js),
the NodeJS modules from npm in the `lif` section of its
[package.json](https://github.com/lif-zone/lif-coin/blob/master/package.json).
Sockets: [BlueWallet web/tls_secure.js](https://github.com/lif-zone/BlueWallet/blob/master/web/tls_secure.js).

### npm / yarn

There is no `npm install`, no `node_modules` and no lock file. LIF reads
the `package.json` of the app and of every package it loads, and fetches
each file when it is imported.

- `dependencies`, `devDependencies`, `peerDependencies`,
  `optionalDependencies` and `overrides`.
- Versions: exact, semver ranges (`^1.2.0`, `>=4.17.0 <5`), tags (`next`).
- `npm:name@version` (a package under another name), `github:user/repo`,
  `gitlab:user/repo`, a git commit (`#commit`), `file:./dir`.
- What is for LIF only is in a `lif` section of `package.json`, which npm
  and yarn do not read.

Example: the dependencies in the
[package.json of lif-wallet](https://github.com/lif-zone/lif-wallet/blob/main/package.json)
are regular npm ones, and the wallet runs from them:
[wallet.pub.site](https://wallet.pub.site)

### browserify

- The `browser` field of `package.json`: another main file, another file or
  package in place of one (`"./lib/a": "./lib/a-browser.js"`), and none
  (`false`: an empty module).
- The NodeJS modules that browserify gives: see NodeJS above.
- A transform (babelify) is a rule in the `lif` section:
  `"transform": {"./client/**/*.js": {"type": "jsx"}}`.

Examples: the `browser` field in the
[package.json of lif-coin](https://github.com/lif-zone/lif-coin/blob/master/package.json).
[lif-explorer](https://github.com/lif-zone/lif-explorer) was built with
browserify and babelify: its
[package.json](https://github.com/lif-zone/lif-explorer/blob/master/package.json)
and its entry
[client/src/run-lif.js](https://github.com/lif-zone/lif-explorer/blob/master/client/src/run-lif.js).

### webpack

- `import './a.css'` adds the css to the page.
- `import icon from './icon.png'` gives the URL of the file, by a rule in
  the `lif` section: `"transform": {"./**/*.png": {"type": "url"}}`.
- `process.env.NODE_ENV` conditions around a `require()`.
- `resolve.alias`: a name is a directory or another package
  (`"components": "./components"` in `lif.dependencies`).
- `resolve.extensions`: `"alt": [".js", ".tsx", "/index.js"]`.

Examples: the aliases and extensions in the
[package.json of lif-os](https://github.com/lif-zone/lif-os/blob/main/package.json),
the image rule in the
[package.json of BlueWallet](https://github.com/lif-zone/BlueWallet/blob/master/package.json).

### vite

- `index.html` is the entry: `"webapp": "./index.html"`.
- `ts`, `tsx` and `jsx` files, transpiled when they are imported. No dev
  server.
- `import url from './file.png?url'` and `?worker`.
- `import text from './file.txt?raw'` exports the file as a string.
- Each module gets a shallow copy of the browser's `process.env` as
  `import.meta.env`. Set `globalThis.$lif.env` before importing the app to
  override public values. LIF defaults to production, `BASE_URL` of `/` and
  `SSR` false. Set `NODE_ENV` to `development` for development defaults.
  LIF does not read `.env` files.
- `import data from './file.json'`: the data is the default export.
- The `public` directory: `"web_exports": {"./*": "./public/*"}`.
- When a launcher selects an app at runtime, it can set exports for that
  page before loading the app. For example,
  `await $lif.boot.web_exports_set({'./icons/*': './src/mail/public/icons/*'})`.
  Each call replaces the page's mappings. Unmatched paths still use the
  package's `web_exports`.
- The `@/` alias of `src`: `"@": "./src"` in `lif.dependencies`.
- `.vue` files (Vue 3), compiled when they are imported, by an add-on
  (`vue.js`) that is loaded only for an app with `.vue` files. The props of
  `defineProps<Props>()` can come from the types of another file or of a
  package. Not supported: `<style lang>` (scss...), `<style module>`,
  `<template lang>` (pug...).
- Tailwind 4: a css file with `@import "tailwindcss"`, by an add-on
  (`tailwind.js`) that is loaded only for such a file. The css is made in the
  page, of the classes that are on it. Not supported: `@plugin`, `@config`.
- For `import.meta.glob()`, register file names before importing the app.
  LIF matches the paths in memory. It does not scan directories.
- Not supported: `define`.

In the launcher, register paths relative to the app root. A new list for
the same root replaces the old one. The closest registered root applies.

```js
const root = new URL('./', import.meta.url);
$lif.boot.filelist_set(root, ['src/locales/en.json', 'src/examples/hello.js']);
await import('./src/main.js');
```

In `src/main.js` the matching keys are relative to the caller. A leading
`/` starts at the registered root. Patterns support `*`, `**`, `?` and
arrays with `!` exclusions.

```js
const messages = import.meta.glob('./locales/*.json', {
  eager: true, import: 'default',
});
const examples = import.meta.glob('./examples/*.js', {
  query: '?raw', import: 'default',
});
const source = await examples['./examples/hello.js']();
```

The result is synchronous. By default each value is a function that imports
one module on demand. Eager loads support JSON, CommonJS, `?raw` and `?url`.
Use lazy imports for ES modules. A cold eager read can block the page.

Example: [colab-editor](https://github.com/lif-zone/colab-editor) is a vite
app. Its `lif` section:
[package.json](https://github.com/lif-zone/colab-editor/blob/master/package.json),
its entry:
[src/main_lif.tsx](https://github.com/lif-zone/colab-editor/blob/master/src/main_lif.tsx).
It runs at [colab-editor.pub.site](https://colab-editor.pub.site)

Example: [videochat](https://github.com/lif-zone/videochat) is a vite app
with Vue and Tailwind. Its `lif` section:
[package.json](https://github.com/lif-zone/videochat/blob/master/package.json).
It runs at [videochat.pub.site](https://videochat.pub.site)

### nextjs

- The client side code of a nextjs app runs as it is, with no `next build`
  and no `next dev`.
- A page is the entry: `"webapp": "./pages/lif_main.tsx"`.
- Imports without an extension, and imports by a directory name
  (`components/...`), as in nextjs: see webpack above.
- The `public` directory: `web_exports`.

Example: [lif-os](https://github.com/lif-zone/lif-os) is a nextjs app. Its
`lif` section:
[package.json](https://github.com/lif-zone/lif-os/blob/main/package.json),
its entry:
[pages/lif_main.tsx](https://github.com/lif-zone/lif-os/blob/main/pages/lif_main.tsx).
It runs at [os.lif.net](https://os.lif.net)

## LIF provides NodeJS networking

LIF gives NodeJS networking in the browser, over the LIF network:

- `fetch()` and `WebSocket()` without CORS limitations
- `http.request()`, `https.request()` and `get()` with NodeJS streams.
  For example, the lif-os terminal uses `isomorphic-git/http/node` for
  `git clone --lifnet`. The `http/out` node makes the HTTPS connection and
  sees the request and response. Use this client for public data.
- raw TCP sockets: the `net` module of NodeJS
- SSL: the `tls` module of NodeJS. It even includes an SSL stack that runs
  client side (in the browser), so the connection is encrypted end to end
- DNS lookups: the `dns` module of NodeJS

The [BlueWallet port](https://github.com/lif-zone/BlueWallet) shows it: a
React Native Bitcoin wallet that runs in the browser, and connects to
Electrum servers with raw TCP and SSL sockets. See how it uses the LIF
sockets in
[web/tls_secure.js](https://github.com/lif-zone/BlueWallet/blob/master/web/tls_secure.js)

## LIF replaces app serving

There is no need for an app serving platform, such as Vercel, Netlify,
GitHub Pages, Cloudflare Pages or Firebase Hosting (web.app): there is
nothing to build and nothing to deploy. Register a domain, link it to
your source code (on GitHub, GitLab or npm), and it is served, with HTTPS,
on all the LIF nodes. Push a new version of the source code, and the site
is updated.

## LIF is a dns server

The LIF network lets its users register domains, and own them forever on
the blockchain (as long as they do not lose their keys). Just surf to
[a-new-domain.lif.net](https://a-new-domain.lif.net), and if no one
registered it, you can make it your own.

Use [WHOIS](https://whois.lif.net) to see domain registration records,
check domain availability, and register a domain.

Your domain is available on all the participating nodes of the network
(a partial list):

- your-domain.lif.net
- your-domain.pub.site
- your-domain.lifcoin.com

[Want to add my-node.com to the network, to run all the LIF sites on
it?](#add-your-own-node)

## LIF is an https server

LIF handles the SSL registration of your LIF site transparently, and the
service worker fetches all the content of the site itself, from the
different sources. So whoever publishes a LIF site does not need to worry
about serving HTTPS or registering SSL certificates.

## LIF fetches bitcoin/inscriptions/ipfs/bittorrent

LIF lets you fetch, from the browser, content that is on these networks.
A Bitcoin inscription is used directly in your site with a simple fetch:

```
fetch('/.lif/bitcoin/inscription/c6040c06144c8c95276e34b889cd28cc916425525ec7711a969f17f2c8ef9bd9i0')
```

See the [sample inscription site](https://github.com/lif-zone/lif-inscription)
that uses it to play inscriptions:
[live example](https://inscription.lif.net/c6040c06144c8c95276e34b889cd28cc916425525ec7711a969f17f2c8ef9bd9i0)

## Add your own node

You registered `my-domain.com` and want
to run it on a VPS with the IP 60.1.2.3:

```
$ sudo npx lif-gateway --ip 60.1.2.3 --domain my-domain.com
```

Now all LIF domains are served from there: `wallet.my-domain.com`,
`explorer.my-domain.com` etc.

When it starts, the gateway checks the setup (the IP, the DNS of the
domain) and tells what to set up if something is missing.

Once your node is running, add your domain to the [node list](#lif-is-a-dns-server) of this
README and to the domain list of
[lif-whois](https://github.com/lif-zone/lif-whois), and send us a pull
request, so that we can include your domain.

### DNS records

Both `lif-gateway` and `lif-serve` read JSON with `--conf gw.conf`.
For example, run `npx lif-gateway --conf gw.conf`
with this file to route mail for `admin@my-domain.com` and all other
addresses at `my-domain.com` to your mail provider.

```json
{
  "domain": "my-domain.com",
  "dns": {
    "root": {"mx": "mx.example.org", "txt": "verification=example"}
  }
}
```

Replace the example values with your domain and provider's records.
Set up the mailbox or forwarding at the provider.

- `root` applies to the domain itself. By default it has no MX record.
- `sub` applies to its immediate subdomains. Each defaults to its own MX.
- `all` sets defaults for both. A value in `root` or `sub` replaces
  the corresponding `all` value. Use `[]` to clear a record type.

Each `mx` or `txt` takes a string or a list of strings. MX hosts have
priority 10. Each TXT string is a separate record of up to 255 bytes.
The top-level `mx` setting overrides `dns.root.mx`. Command-line options
(`--domain`, `--ip`, `--ip-nat`, `--mx`) override the matching JSON keys
(`domain`, `ip`, `ip_nat`, `mx`) in a single configuration.

To serve groups of domains with different settings, put each configuration
in the `domains` array.

```json
{
  "domains": [
    {
      "domain": ["pub.site", "bright.life"],
      "dns": {"root": {"mx": "mx.mail-service.com"}}
    },
    {
      "domain": "lif.net",
      "dns": {"root": {"mx": "mx.other-mail.org"}}
    }
  ]
}
```

Each group accepts `domain`, `ip`, `ip_nat`, `mx`, `dns` and `hosts`.
Only `hosts` can also be set alongside `domains`. Each domain can belong
to one group. Groups can share IP addresses.

### Choose the webapp for a host

Use `hosts` in `--conf` to override the root (`""`) or specific subdomains.
Each domain group can have its own `hosts` table.

```json
{
  "domain": "pub.site",
  "hosts": {
    "": {"redirect": "start"},
    "start": "github:lif-zone/lif-start",
    "demo": {"webapp": "github:lif-zone/lif-basic"},
    "pdf": {"webapp": {"lif": {"webapp": "github:lif-zone/puter", "args": {"app": "pdf"}}}}
  }
}
```

To run an app at the root, use `"": {"webapp": "github:lif-zone/lif-basic"}`.
An app boots directly. A redirect runs in the browser and carries the path,
query and fragment to the target.

To share defaults across groups, put `hosts` alongside `domains`.

```json
{
  "hosts": {
    "": {"redirect": "start"},
    "demo": "github:lif-zone/lif-basic"
  },
  "domains": [
    {"domain": "pub.site", "hosts": {"": {"redirect": "demo"}}},
    {"domain": "lif.net"}
  ]
}
```

Here `pub.site` redirects to `demo.pub.site` and `lif.net` to `start.lif.net`.
Both use the shared `demo` app.

LIF checks the selected group's `hosts`, then global `hosts`, then
[hosts.js](hosts.js), then KV for remaining subdomains. Each table tries
`demo--edit` and then `demo` before moving to the next table.
The default gateway root still handles `?webapp=` and redirects to `start`.

For local testing, omit `domain` and keep only `hosts`. Run
`npx lif-serve --conf gw.conf` or `npx lif-gateway --conf gw.conf`.
The overrides apply to `localhost`, `127.0.0.1` and `*.localhost`.
With `lif-serve`, the local project remains the default on the root and
its package hostname.

## LIF sites

| Source Code | Live | What it is |
|-------------|------|------------|
| [lif-wallet](https://github.com/lif-zone/lif-wallet) | [wallet.pub.site](https://wallet.pub.site) | Lifcoin wallet: send, receive, register domains |
| [lif-wallet](https://github.com/lif-zone/lif-wallet) | [wallet.pub.site/mine](https://wallet.pub.site/mine) | Lifcoin miner, in the browser |
| [lif-explorer](https://github.com/lif-zone/lif-explorer) | [explorer.pub.site](https://explorer.pub.site) | Blockchain explorer |
| [lif-whois](https://github.com/lif-zone/lif-whois) | [whois.pub.site](https://whois.pub.site) | WHOIS for LIF domain names |
| [lif-coin](https://github.com/lif-zone/lif-coin) | [fullnode.pub.site](https://fullnode.pub.site) | Lifcoin full node, in the browser |
| [lif-os](https://github.com/lif-zone/lif-os) | [os.pub.site](https://os.pub.site) | OS desktop |
| [lif-basic](https://github.com/lif-zone/lif-basic) | [lif-basic.pub.site](https://lif-basic.pub.site) | React example |

## Develop lif-kernel

```
$ git clone https://github.com/lif-zone/lif-kernel
$ cd lif-kernel
$ npm install
$ npm run gateway
```

Open a browser http://localhost:1842

## Disclaimer

Lif does not guarantee you against theft or lost funds due to bugs, mishaps,
or your own incompetence. You and you alone are responsible for securing your
money or domain names.

## Contribution and License Agreement

If you contribute code to this project, you are implicitly allowing your code
to be distributed under the JPL and MIT license.
You are also implicitly verifying that
all code is your original work.
As per JPL license - Any negative action or claim against JPL authors,
immediatly revokes and invalidates completly any
and every license and right to use this code or fragments of it as open-source
free of charge, and full commercial license and payment required for historic
use, and full halting any further use and/or distribution.
</legalese>`

## License

- Copyright (c) 1973-2026, Ben Shushan/Shar Yashuv/Kohen Tzedek (JEM Public License JPL)
- Copyright (c) 1977-2026, MTC Research and Development
- Copyright (c) 1978-2026, Douglas (Noel) Adams Software (DASoft, DNA Software)
- Copyright (c) 1984-2026, Jungo (Jungo Public License JPL)
- Copyright (c) 1996-2026, WinDriver (KRF Technology License)
- Copyright (c) 2001-2026, Nation Zone (ZON Public License)
- Copyright (c) 2004-2026, Hola Bright (Hola Public License)
- Copyright (c) 2014-2015, Fedor Indutny (MIT License).
- Copyright (c) 2014-2017, Christopher Jeffrey (MIT License).

See LICENSE for more info.
