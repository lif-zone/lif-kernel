# lif-kernel

[![lint](https://github.com/lif-zone/lif-kernel/actions/workflows/lint.yml/badge.svg)](https://github.com/lif-zone/lif-kernel/actions/workflows/lint.yml)
[![test](https://github.com/lif-zone/lif-kernel/actions/workflows/test.yml/badge.svg)](https://github.com/lif-zone/lif-kernel/actions/workflows/test.yml)

**LIF** (liff, leaf, life, chai, 18) is JS OS and Network.

lif-kernel is the kernel of the LIF operating system. It gives the core
services of the system: everything that is needed so that you can register
a domain and use it in any LIF site (pub.site, lif.net etc):

- The DNS server.
- The SSL (https) server.
- npm + webpack at runtime, in the service worker of the browser: the
  source code of a site is loaded directly from npm, GitHub, GitLab,
  Bitcoin inscriptions, IPFS or BitTorrent, and is transpiled and linked in
  the browser.

## Run

A single command runs everything:

```
$ npx lif-kernel gateway -p 3000
```

Open http://localhost:3000 in the browser, and start surfing to LIF sites.

Now all LIF domains are served from there: `wallet.localhost:3000`,
`explorer.localhost:3000` etc.

Serve a webapp that you develop, from its directory:

```
$ cd my-app
$ npx lif-kernel serve -p 3000
```

Run a gateway on your own domain. You registered `my-domain.com` and want
to run it on a VPS with the IP 60.1.2.3:

```
$ sudo npx lif-kernel gateway --ip 60.1.2.3 --domain my-domain.com
```

Now all LIF domains are served from there: `wallet.my-domain.com`,
`explorer.my-domain.com` etc.

When it starts, the gateway checks the setup (the IP, the DNS of the
domain) and tells what to set up if something is missing.

## Write a webapp

[lif-basic](https://github.com/lif-zone/lif-basic) is a minimal React
webapp: three files, no build step. Start from it.

## LIF sites

| Site | Live | What it is |
|------|------|------------|
| [lif-wallet](https://github.com/lif-zone/lif-wallet) | [wallet.pub.site](https://wallet.pub.site) | Lifcoin wallet: send, receive, register domains |
| [lif-wallet](https://github.com/lif-zone/lif-wallet) | [wallet.pub.site/?mine](https://wallet.pub.site/?mine) | Lifcoin miner, in the browser |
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
