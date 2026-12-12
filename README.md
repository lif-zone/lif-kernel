# Lifcoin

[![lint](https://github.com/lif-zone/lif-kernel/actions/workflows/lint.yml/badge.svg)](https://github.com/lif-zone/lif-kernel/actions/workflows/lint.yml)
[![test](https://github.com/lif-zone/lif-kernel/actions/workflows/test.yml/badge.svg)](https://github.com/lif-zone/lif-kernel/actions/workflows/test.yml)

**LIF** (liff, leaf, life, chai, 18) is JS OS and Network.
[LIF Network][lif.zone]

## Install

```
$ git clone https://github.com/lif-zone/lif-kernel
$ cd lif-kernel
$ npm install
$ node bin/lif-kernel.js gateway -p 3000
```

Open a browser http://localhost:3000

## Examples

Serve a webapp that you develop, from its directory:

```
$ cd my-app
$ npx lif-kernel serve -p 3000
```

Open a browser http://localhost:3000

Run a gateway. You registered `my-domain.com` and want to run it on a VPS
with the IP 60.1.2.3:

```
$ sudo npx lif-kernel gateway --ip 60.1.2.3 --domain my-domain.com
```

Now all LIF domains are served from there: `wallet.my-domain.com`,
`explorer.my-domain.com` etc.

When it starts, the gateway checks the setup (the IP, the DNS of the
domain) and tells what to set up if something is missing.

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

[lif.zone]: https://lif.zone
