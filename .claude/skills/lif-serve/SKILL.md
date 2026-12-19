---
name: lif-serve
description: Run a LIF app or the LIF gateway on this machine with lif-kernel (serve, gateway, ports, the published kernel or a local one). Use when asked to run, start, open or serve a LIF project, or when a page of one does not open.
---

# Run a LIF app

LIF has no build step and no app server. `serve` gives the browser the
kernel and the files of the project. The service worker of the kernel does
the rest in the browser: it fetches the packages from the cdns, transpiles
TS and JSX, and links the modules.

## serve: one project

```
cd my-app
npx lif-kernel serve            # http://localhost:1800
npx lif-kernel serve -p 1812
```

- The directory needs a `package.json` with a `name`. Its `lif.webapp` is
  the file that starts the app (see the skill lif-package-json).
- Open `http://localhost:PORT/`. The server listens on 127.0.0.1 only.
- The first load installs the service worker and fetches all the packages:
  it is slow. The next loads are fast.
- Each LIF project has its own port in its `serve` script
  (`npm run serve`), so that several run at once. Default: 1800.

## gateway: every LIF app, by its domain

```
npx lif-kernel gateway -p 3000   # default port: 1842
```

Open `http://localhost:3000`. LIF domains are subdomains:
`wallet.localhost:3000`, `explorer.localhost:3000`.

`--domain`, `--ip`, `--ip-nat`, `--mx`, `--conf` make it a public node: it
then serves DNS, and asks for real SSL certificates. Never use `--domain`
in a test.

## Options of both

| Option | Meaning |
|---|---|
| `-p PORT` | the port |
| `--no-peer` | no connection to other LIF servers. For a test |
| `--peer PEER[,PEER]` | connect to these LIF servers, in place of the default ones. PEER: a url (`ws://localhost:1812/.lif.net`), `local` (the gateway of this machine, `ws://localhost:1842/.lif.net`), or `default` (the default ones, to add to them). Can be given several times |
| `-m URL_PATH FILE_PATH` | serve one more directory or file |

Without `--no-peer` and `--peer`, `serve` and the gateway connect to the
public LIF nodes. `--peer local`: only to the gateway of this machine.

## The published kernel or a local one

`npx lif-kernel` runs the version that is published on npm. A change in a
local lif-kernel is not in it. To run a project with a local kernel:

```
cd my-app
node ~/lif-kernel/bin/lif-kernel.js serve -p 1812
```

## What reloads when

| Action | What is fetched again |
|---|---|
| reload (F5) | the files of the local project, and the version of the webapp |
| `/.lif/kernel/ver_refresh`, then reload | also the versions of all the dependencies |
| a changed kernel file | the service worker updates itself |

The versions of the dependencies are kept: a new version of a dependency
is seen only after `ver_refresh`.

## Admin urls of the kernel

Open them in the tab of the app:

| Url | What it does |
|---|---|
| `/.lif/kernel/status` | is the kernel running, its version |
| `/.lif/kernel/stats` | counters of the requests |
| `/.lif/kernel/modules` | the loaded modules |
| `/.lif/kernel/ver_refresh` | ask the versions of the dependencies again. Reload after it |
| `/.lif/kernel/memory_clear` | as a restart of the worker. Reload after it |
| `/.lif/kernel/cache_clear` | empty the cache of the kernel: the next load is a first load |

## Stop

Stop only the server that you started, by its process id. `kill $(lsof
-ti:PORT)` stops whoever holds the port: use it only for your own port.
