// LICENSE_CODE JPL lpm.js
let reg_version = '2026.10.19';
export const version = reg_version;
let D = 0; // Debug

const {str, assert, O, O_mk, OA, OE, _O_has, ecache, eslow, ewait, str_to_buf,
  assert_eq, text_line} = await import('./util.js');
const sha256 = (await import('./sha256.js')).default;
const sha1 = (await import('./sha1.js')).default;
const {T_lfile_parse, lfile_ver_missing, lfile_is_perm, T_lmod_parse,
  T_lmod_str} = await import('./lpm.js');
const {semver_parse, semver_range_includes} = await import('./semver.js');
const clog = console.log.bind(console);
const cerror = console.error.bind(console);
const cwarn = console.warn.bind(console);

// br: lif-os/pages/index.tsx
//     /.lif/npm/lif-os/pages/index.tsx
// sw: /lif-os/pages/index.tsx
//
// req:         react 
// rewrite:     /.lif/npm/lif-os/.lif.imp/react?imp
// kernel 302:  /.lif/npm/react@0.18.1
// out:         https://unpkg.com/react
//
// br:  /.lif/npm.cjs/react
// sw:  https://unpkg.com/react

// reg sources
// NPM metadata
// https://registry.npmjs.com/lif-kernel
// https://registry.npmjs.com/lif-kernel/1.0.6
// https://registry.npmjs.com/lif-kernel/latest
// https://registry.npmmirror.com/lif-kernel
// https://registry.npmmirror.com/lif-kernel/1.0.6
// https://registry.yarnpkg.com/lif-kernel
// https://registry.yarnpkg.com/lif-kernel/1.0.6
// NPM filelist:
// https://data.jsdelivr.com/v1/packages/npm/lif-kernel@1.0.6
// https://unpkg.com/lif-kernel@1.0.6/?meta
// NPM content:
// https://unpkg.com/lif-kernel@1.0.6/boot.js
// https://unpkg.com/lif-kernel@latest/boot.js
// https://cdn.jsdelivr.net/npm/lif-kernel@1.0.6/boot.js
// GITHUB metadata
// https://api.github.com/repos/lif-zone/lif-kernel/tags
// https://api.github.com/repos/lif-zone/lif-kernel/commits/0f78e4cef8ce6b7a0d24d8716cc599143af20312
// https://api.github.com/repos/lif-zone/lif-kernel/git/ref/heads/master
// GITHUB content
// https://raw.githubusercontent.com/lif-zone/lif-kernel/0f78e4cef8ce6b7a0d24d8716cc599143af20312/package.json

// reg/lpm scheme
// https://www.iana.org/assignments/uri-schemes/prov/gitoid
// https://docs.npmjs.com/cli/v11/configuring-npm/package-json
// gh/pinheadmz/bcoin@05794f5cb35eb322965d33a045ab68dffc63b21a/lib/bcoin-browser.js
//   https://github.com/pinheadmz/bcoin/blob/05794f5cb35eb322965d33a045ab68dffc63b21a/lib/bcoin-browser.js
//   https://raw.githubusercontent.com/pinheadmz/bcoin/05794f5cb35eb322965d33a045ab68dffc63b21a/lib/bcoin-browser.js
//   https://cdn.jsdelivr.net/gh/pinheadmz/bcoin@05794f5cb35eb322965d33a045ab68dffc63b21a/lib/bcoin-browser.js
//   https://cdn.statically.io/gh/pinheadmz/bcoin@05794f5cb35eb322965d33a045ab68dffc63b21a/lib/bcoin-browser.js
// gh/pinheadmz/bcoin/HEAD/lib/bcoin-browser.js
//   https://github.com/pinheadmz/bcoin/blob/HEAD/lib/bcoin-browser.js
//   https://raw.githubusercontent.com/pinheadmz/bcoin/HEAD/lib/bcoin-browser.js
//   https://cdn.jsdelivr.net/gh/pinheadmz/bcoin@HEAD/lib/bcoin-browser.js
//   https://cdn.statically.io/gh/pinheadmz/bcoin@HEAD/lib/bcoin-browser.js
// Docs:
//   https://statically.io/ - gh GitHub, gl GitLab, 
//   https://www.jsdelivr.com/github - link converter
// Tools: Purge: https://www.jsdelivr.com/tools/purge
// IPFS
//   https://ipfs.io/ipfs/QmZULkCELmmk5XNfCgTnCyFgAVxBRBXyDHGGMVoLFLiXEN
//   https://cloudflare-ipfs.com/ipfs/QmZULkCELmmk5XNfCgTnCyFgAVxBRBXyDHGGMVoLFLiXEN
//   https://ipfs.io/ipfs/QmT5NvUtoM5nWFfrQdVrFtvGfKFmG7AHE8P34isapyhCxX/wiki/Mars.html
//   https://ipfs.io/ipfs/bafybeiemxf5abjwjbikoz4mc3a3dla6ual3jsgpdr4cjr3oz3evfyavhwq/wiki/Vincent_van_Gogh.html
//   https://bafybeiemxf5abjwjbikoz4mc3a3dla6ual3jsgpdr4cjr3oz3evfyavhwq.ipfs.dweb.link/wiki/
// Docs:
//   https://docs.ipfs.tech/how-to/address-ipfs-on-web/#path-gateway
//   https://gist.github.com/olizilla/81cee26ffa3ae103e4766d2ae0d2f04b
//
// npm/MOD/PATH
// npm/MOD@VER/PATH
// npm/@SCOPE/MOD/PATH
// npm/@SCOPE/MOD@VER/PATH
//   SOURCE https://registry.npmjs.com/MOD
//   https://unpkg.com/MOD@VER/PATH
//   https://cdn.jsdelivr.net/npm/MOD@VER/PATH
// git/github.com/USER/REPO/PATH
// git/github.com/USER/REPO@VER/PATH
//   SOURCE https://github.com/USER/REPO/blob/VER/PATH
//   https://raw.githubusercontent.com/USER/REPO/VER/PATH
//   https://statically.io/gh/USER/REPO@VER/PATH
//   https://cdn.jsdelivr.net/gh/USER/REPO@HEAD/PATH
// git/gitlab.com/USER/REPO@VER/PATH
//   https://statically.io/gl/USER/REPO@VER/PATH
// http/SITE/PATH
// http/SITE@PORT/PATH
//   http://SITE:PORT/PATH
// https/SITE/PATH
// https/SITE@PORT/PATH
//   http://SITE:PORT/PATH
// ipfs/CID/PATH
//   https://ipfs.io/ipfs/CID
//   https://cloudflare-ipfs.com/ipfs/CID
// ipns/NAME/PATH
// bitcoin/block/BLOCK
// bitcoin/inscription/ID
// lifcoin/block/BLOCK
// lifcoin/inscription/ID
// bittorrent/IH/PATH
//  magnet:?xt=urn:btih:IH 

export function gh_ver(u){
  let ver = typeof u=='string' ? u : u.ver;
  if (!ver)
    return '';
  let _ver = ver.replace(/^@/, '');
  let v;
  if (v=str.starts(_ver, 'semver:'))
    return '@'+v.rest;
  return ver;
}
function _gh_ver(u){
  let ver = gh_ver(u);
  let _ver = ver.replace(/^@/, '');
  if (!_ver)
    return 'latest';
  return _ver;
}
// jsdelivr blocks serving >=50MB git repositories with 403 and the text
// 'Package size exceeded the configured limit of 50 MB....'
const jsdelivr_mod_body_blocked = text=>text.includes('Package size exceeded');
// statically blocks serving image and video files with 403 and
// 302 to raw.githubusercontent.com
// esm.sh answers 404 for a file whose name, or a directory of it, starts
// with a dot (.eslintrc.json, public/.index/fs.json)
const esm_sh_file_blocked = file=>file.includes('/.');
// the text of its 404 for a file that it does not serve, that exists or not
// ('File Not Found', 'Not Found': a file that does not exist)
const esm_sh_file_body_blocked = text=>text.trim()=='not found';
// statically.io currently down (1.3KB/s speed), 16 Dec 2026: turned off
// (x_url)
const statically_file_blocked = file=>str.ends(file, '.ts', '.mp4',
  '.webm', '.jpg', '.webp');

// the samples of a source: a url, and its answer (curl with an Origin,
// 14 Dec 2026). no cors: fetch() throws, and the code sees status 0.
// 301 302: fetch() follows it, and the code sees res.redirected
let reg_cdn_t = {
  npm: {
    src_ping: {
      lfile: 'npm/react@18.3.1/index.js',
      len: 190,
      url: 'https://unpkg.com/react@18.3.1/index.js',
    },
    src: [
      {
        name: 'jsdeliver.net',
        // https://cdn.jsdelivr.net/npm/react@18.3.1/package.json   200
        // https://cdn.jsdelivr.net/npm/react@18.3.1/nope.js        404
        // https://cdn.jsdelivr.net/npm/nope-pkg@1.0.0/index.js     404
        // https://cdn.jsdelivr.net/npm/react@^18.2.0/package.json  200
        //   package.json:version 18.3.1
        // https://cdn.jsdelivr.net/npm/react@^99.0.0/package.json  404
        // https://data.jsdelivr.com/v1/packages/npm/react/resolved?specifier=^18.2.0
        url: u=>`https://cdn.jsdelivr.net/npm/${u.name}${u.ver}${u.path}`,
        semver: true,
      },
      {
        name: 'esm.sh',
        // https://raw.esm.sh/react@18.3.1/package.json   200
        // a 404 tells by its text what it is of.
        // a file that does not exist: 'File Not Found'
        // https://raw.esm.sh/react@18.3.1/nope.js        404
        // a package or a version that does not exist:
        //   "version 1.0.0 of 'nope-pkg' not found"
        // https://raw.esm.sh/nope-pkg@1.0.0/index.js     404
        // https://raw.esm.sh/react/index.js              302 to react@19.3.1
        // a dot file that exists: 'not found'
        // https://raw.esm.sh/eslint-config-airbnb@19.0.4/.eslintrc   404
        // a dot file that does not exist: 'not found' instead of 'Not Found'
        // https://raw.esm.sh/eslint-config-airbnb@19.0.4/.nope       404
        // a file in a .github directory (also one that does not exist):
        // https://raw.esm.sh/minimist@1.2.8/.github/FUNDING.yml   403 no cors
        //   (the block page of cloudflare, not of esm.sh)
        // .ts and .webp are served:
        // https://raw.esm.sh/typescript@5.4.5/lib/lib.d.ts   200
        // https://raw.esm.sh/webp-hero@0.0.2/libwebp/dist/google/test_webp_js.webp   200
        // ?meta gives a tiny build entry JSON
        // https://esm.sh/react@18.3.1?meta
        // https://raw.esm.sh/react@^18.2.0/package.json   302
        //   302 to react@18.3.1/package.json
        // https://raw.esm.sh/react@^99.0.0/package.json   404
        url: u=>`https://raw.esm.sh/${u.name}${u.ver}${u.path}`,
        semver: true,
        file_blocked: esm_sh_file_blocked,
        file_body_blocked: esm_sh_file_body_blocked,
      },
      {
        name: 'unpkg.com',
        // all failures are without cors
        // https://unpkg.com/react@18.3.1/package.json   200
        // https://unpkg.com/react@18.3.1/nope.js        404 no cors
        // https://unpkg.com/nope-pkg@1.0.0/index.js     404 no cors
        // https://unpkg.com/react@^18.2.0/package.json  302
        //   302 to react@18.3.1/package.json
        // https://unpkg.com/react@^99.0.0/package.json   404 no cors
        url: u=>`https://unpkg.com/${u.name}${u.ver}${u.path}`,
        no_cors_fail: true,
        semver: true,
      },
      {
        name: 'statically.io',
        // all failures are without cors
        // https://cdn.statically.io/npm/react@18.3.1/package.json  200
        // https://cdn.statically.io/npm/react@18.3.1/nope.js       404 no cors
        // https://cdn.statically.io/npm/nope-pkg@1.0.0/index.js    500 no cors
        // https://cdn.statically.io/npm/typescript@5.4.5/lib/lib.d.ts
        //   403 'File type not allowed' no cors
        // .webp is served on npm (on github its a 301):
        // https://cdn.statically.io/npm/webp-hero@0.0.2/libwebp/dist/google/test_webp_js.webp   200
        // https://cdn.statically.io/npm/react@99.99.99/index.js
        //   200, of another version: a version that does not exist
        // rate limit: 429 'Rate limit exceeded' no cors
        // https://cdn.statically.io/nope/x                         400 no cors
        x_url: u=>`https://cdn.statically.io/npm/${u.name}${u.ver}${u.path}`,
        no_cors_fail: true,
        file_blocked: statically_file_blocked,
      },
    ],
    src_ver: [
      {
        name: 'npmjs.org',
        // https://registry.npmjs.com/react      200
        // https://registry.npmjs.com/nope-pkg   404
        url: u=>`https://registry.npmjs.com/${u.name}`,
      },
      {
        name: 'yarnpkg.com',
        // https://registry.yarnpkg.com/react      200
        // https://registry.yarnpkg.com/nope-pkg   404
        url: u=>`https://registry.yarnpkg.com/${u.name}`,
      },
      {
        // directory listing (not whole tarcall):
        // https://registry.npmmirror.com/react/18.3.1/files/
        // https://registry.npmmirror.com/react/18.3.1/files/umd/
        name: 'npmmirror.com',
        // cors only for a request with an Origin (a browser sends it)
        // https://registry.npmmirror.com/react      200
        // https://registry.npmmirror.com/nope-pkg   404
        url: u=>`https://registry.npmmirror.com/${u.name}`,
      },
    ],
    src_files: [
      {
        name: 'jsdeliver.net',
        // package file listing+size+sha256
        // https://data.jsdelivr.com/v1/packages/npm/react@18.3.1     200
        // https://data.jsdelivr.com/v1/packages/npm/nope-pkg@1.0.0   404
        url: u=> `https://data.jsdelivr.com/v1/packages/npm/${u.name}${u.ver}`,
        get_data: data=>filelist_jsdelivr(data.files||[], '/', {}),
      },
      {
        name: 'unpkg.com',
        // all failures are without cors
        // package file listing+size+sha256
        // https://unpkg.com/react@18.3.1/?meta     200
        // https://unpkg.com/nope-pkg@1.0.0/?meta   404 no cors
        url: u=>`https://unpkg.com/${u.name}${u.ver}/?meta`,
        get_data: data=>filelist_unpkg(data.files||[]),
        no_cors_fail: true,
      },
    ],
  },
  git: {
    'github.com': {
      src_ping: {
        lfile: 'git/github.com/react/react@d9c1dbd61772f8f8ab0cdf389e70463d704c480b/packages/react/npm/index.js',
        lfile_ver: 'git/github.com/react/react@v18.3.1/packages/react/npm/index.js',
        len: 190,
        url: 'https://raw.githubusercontent.com/react/react/refs/tags/v18.3.1/packages/react/npm/index.js',
        url_ver: 'https://raw.githubusercontent.com/react/react/d9c1dbd61772f8f8ab0cdf389e70463d704c480b/packages/react/npm/index.js',
      },
      src: [
        {
          name: 'jsdeliver.net',
          // https://cdn.jsdelivr.net/gh/react/react@d9c1dbd61772f8f8ab0cdf389e70463d704c480b/package.json   200
          // https://cdn.jsdelivr.net/gh/react/react@d9c1dbd61772f8f8ab0cdf389e70463d704c480b/nope.js   404
          // https://cdn.jsdelivr.net/gh/lif-zone/nope-repo@main/x.js   404
          url: u=>`https://cdn.jsdelivr.net/gh/${u.name}${gh_ver(u)}${u.path}`,
          // a repository of more than 50MB (lif-os): its filelist is blocked
          // (403), and sometimes also a file: the same file may be 403 now,
          // and 200 a few minutes later
          // https://cdn.jsdelivr.net/gh/lif-zone/lif-os@654b54d223295d4090ca192f177ef90314195c3e/package.json   200
          // https://cdn.jsdelivr.net/gh/lif-zone/lif-os@654b54d223295d4090ca192f177ef90314195c3e/utils/constants.ts   403, and later 200
          mod_body_blocked: jsdelivr_mod_body_blocked,
        },
        {
          name: 'esm.sh',
          // https://raw.esm.sh/gh/react/react@d9c1dbd61772f8f8ab0cdf389e70463d704c480b/package.json   200
          // a 404 tells by its text what it is of.
          // a file that does not exist: 'Not Found'
          // https://raw.esm.sh/gh/react/react@d9c1dbd61772f8f8ab0cdf389e70463d704c480b/nope.js   404
          // a repository that does not exist:
          //   "repository 'https://github.com/lif-zone/nope-repo' not found"
          // https://raw.esm.sh/gh/lif-zone/nope-repo@main/x.js   404
          // a dot file, or a file in a dot directory, that exists or not: its
          // not served: 'not found'
          // https://raw.esm.sh/gh/react/react@d9c1dbd61772f8f8ab0cdf389e70463d704c480b/.editorconfig   404
          // https://raw.esm.sh/gh/lif-zone/lif-os@654b54d223295d4090ca192f177ef90314195c3e/public/.index/desktopIcons.json   404
          // https://raw.esm.sh/gh/lif-zone/lif-os@654b54d223295d4090ca192f177ef90314195c3e/public/.index/nope.json   404
          // a file in a .github directory (also one that does not exist):
          // https://raw.esm.sh/gh/react/react@d9c1dbd61772f8f8ab0cdf389e70463d704c480b/.github/PULL_REQUEST_TEMPLATE.md   403 no cors
          //   (the block page of cloudflare, not of esm.sh)
          // a branch, or no version: to its commit
          // https://raw.esm.sh/gh/react/react@main/package.json   302 to react/react@7e9ed6e
          url: u=>`https://raw.esm.sh/gh/${u.name}${gh_ver(u)}${u.path}`,
          file_blocked: esm_sh_file_blocked,
          file_body_blocked: esm_sh_file_body_blocked,
        },
        {
          name: 'raw.githubusercontent.com',
          // https://raw.githubusercontent.com/react/react/d9c1dbd61772f8f8ab0cdf389e70463d704c480b/package.json   200
          // https://raw.githubusercontent.com/react/react/d9c1dbd61772f8f8ab0cdf389e70463d704c480b/nope.js   404
          // https://raw.githubusercontent.com/lif-zone/nope-repo/main/x.js   404
          // full repository download
          // https://codeload.github.com/react/react/tar.gz/refs/heads/main
          // https://codeload.github.com/react/react/tar.gz/refs/tags/v18.3.1
          // https://codeload.github.com/react/react/tar.gz/d9c1dbd61772f8f8ab0cdf389e70463d704c480b
          // https://codeload.github.com/react/react/zip/d9c1dbd61772f8f8ab0cdf389e70463d704c480b
          // https://github.com/react/react/archive/d9c1dbd61772f8f8ab0cdf389e70463d704c480b.zip
          // https://github.com/react/react/archive/d9c1dbd61772f8f8ab0cdf389e70463d704c480b.tar.gz
          // https://github.com/react/react/archive/regs/heads/main.tar.gz
          url: u=>`https://raw.githubusercontent.com/${u.name}/${_gh_ver(u)}${u.path}`,
        },
        {
          name: 'statically.io',
          // all failures are without cors
          // https://cdn.statically.io/gh/react/react@d9c1dbd61772f8f8ab0cdf389e70463d704c480b/package.json   200
          // https://cdn.statically.io/gh/react/react@d9c1dbd61772f8f8ab0cdf389e70463d704c480b/nope.js   404 no cors
          // https://cdn.statically.io/gh/lif-zone/nope-repo@main/x.js   404 no cors
          // .ts .mp4 .webm:
          // https://cdn.statically.io/gh/lif-zone/lif-os@654b54d223295d4090ca192f177ef90314195c3e/next-env.d.ts
          //   403 'File type not allowed' no cors
          // .jpg .webp:
          // https://cdn.statically.io/gh/lif-zone/lif-os@654b54d223295d4090ca192f177ef90314195c3e/public/System/Icons/144x144/user.webp
          //   301 to raw.githubusercontent.com
          // rate limit: 429 'Rate limit exceeded' no cors
          x_url: u=>`https://cdn.statically.io/gh/${u.name}${gh_ver(u)}${u.path}`,
          // returns 403 on rate limit, but without CORS
          // answers 403 404 without cors, causes fetch() throw, so you cannot
          // know if not_exist or forbidden (rate limit).
          // therefore can only be used as 'positive' cdn when filelist
          no_cors_fail: true,
          file_blocked: statically_file_blocked,
        },
      ],
      src_ver: [
        {
          name: 'api.github.com',
          // all branches: [i].name, [i].commit.sha
          // https://api.github.com/repos/react/react/branches
          // all tags: [i].name [i].commit.sha
          // https://api.github.com/repos/react/react/tags
          // specific branch: name, commit.sha
          // https://api.github.com/repos/react/react/branches/main
          // specific tag: object.sha
          // https://api.github.com/repos/react/react/git/refs/tags/v19.0.0
          // list of all heads (including non-released): [i].object.sha
          // https://api.github.com/repos/react/react/git/refs/heads
          // specific head: object.sha
          // https://api.github.com/repos/react/react/git/refs/heads/main
          // without cors:
          // https://github.com/lif-zone/lif-kernel.git/info/refs?service=git-upload-pack
          // commit (with its contents, works partial sha): sha
          // returns only sha if fetch({headers: {Accept: 'application/vnd.github.sha'}})
          // https://api.github.com/repos/lif-zone/lif-kernel/commits/ec37e12
          // https://api.github.com/repos/lif-zone/lif-kernel/commits/ec37e12310d75175dea2366e750952080c236b6e
          // https://api.github.com/repos/lif-zone/lif-kernel/commits/HEAD
          // https://api.github.com/repos/lif-zone/lif-kernel/commits/main
          // lookup branch+date: [0].sha
          // https://api.github.com/repos/lif-zone/lif-kernel/commits?per_page=1&until=2025-12-19T19:49:17Z&sha=main
          // https://api.github.com/repos/lif-zone/lif-kernel/commits?per_page=1&until=2025-12-19T19:49:18Z&sha=main
          // ref: the commit of one ref (u.ref: a branch, a tag, a commit id
          // that may be partial, HEAD)
          // https://api.github.com/repos/react/react/commits/v18.3.1    200
          // https://api.github.com/repos/react/react/commits/nope-ref   422
          // https://api.github.com/repos/lif-zone/nope-repo/commits/main   404
          // a repository that moved (to react/react):
          // https://api.github.com/repos/facebook/react/commits/v18.3.1   301
          // rate limit: 403 with a text (not tested)
          ref: true,
          url: u=>`https://api.github.com/repos/${u.name}/commits/${u.ref}`,
          get_data: data=>data.sha,
          get_date: data=>data.commit.committer.date,
          // its answer for a ref that does not exist
          not_exist_status: 422,
        },
        {
          // branch: the commit of the branch u.ref. 404: its not a branch
          // https://api.github.com/repos/lif-zone/lif-kernel/branches/main   200
          // https://api.github.com/repos/react/react/branches/nope-br   404
          name: 'api.github.com',
          branch: true,
          url: u=>`https://api.github.com/repos/${u.name}/branches/${u.ref}`,
          get_data: data=>data.commit.sha,
          get_date: data=>data.commit.commit.committer.date,
        },
        {
          // at: the last commit of u.ref (a branch, HEAD) that is not after
          // the date u.at. []: it has none
          // https://api.github.com/repos/lif-zone/lif-kernel/commits?per_page=1&until=2025-12-19T19:49:17Z&sha=main   200
          // https://api.github.com/repos/lif-zone/lif-kernel/commits?per_page=1&until=2000-01-01T00:00:00Z&sha=main   200 []
          name: 'api.github.com',
          at: true,
          url: u=>`https://api.github.com/repos/${u.name}/commits?per_page=1&until=${u.at}&sha=${encodeURIComponent(u.ref)}`,
          get_data: data=>data[0]?.sha,
          get_date: data=>data[0]?.commit.committer.date,
        },
        {
          // off: its answer holds also the whole filelist
          name: 'ungh.cc',
          ref: true,
          x_url: u=>`https://ungh.cc/repos/${u.name}/files/${u.ref}`,
          get_data: data=>data.meta.sha,
        },
        {
          // the version table: all the refs (branches, tags), 100 at most
          // [i].ref ('refs/heads/main', 'refs/tags/v1.0'), [i].object.sha,
          // [i].object.type ('commit', or 'tag': an annotated tag, its sha
          // is of the tag and not of its commit)
          // https://api.github.com/repos/lif-zone/lif-kernel/git/matching-refs/
          name: 'api.github.com',
          url: u=>`https://api.github.com/repos/${u.name}/git/matching-refs/?per_page=100`,
          get_data: data=>ver_table_github(data),
        },
      ],
      src_files: [
        {
          name: 'jsdeliver.net',
          // package file listing+size+sha256
          // https://data.jsdelivr.com/v1/packages/gh/jquery/jquery@3.7.1
          // https://data.jsdelivr.com/v1/packages/gh/jquery/jquery@f79d5f1a337528940ab7029d4f8bbba72326f269
          // https://data.jsdelivr.com/v1/packages/gh/lif-zone/lif-coin@de93ceccfe56b8e8631bef8f85f2f252e4d2bf0f
          // https://data.jsdelivr.com/v1/packages/gh/lif-zone/nope-repo@main   404
          // https://data.jsdelivr.com/v1/packages/gh/lif-zone/lif-os@654b54d223295d4090ca192f177ef90314195c3e
          //   403 'Package size exceeded the configured limit of 50 MB'
          url: u=> `https://data.jsdelivr.com/v1/packages/gh/${u.name}${u.ver}`,
          get_data: data=>filelist_jsdelivr(data.files||[], '/', {}),
          // answers 403 for a repository of more than 50MB
          mod_body_blocked: jsdelivr_mod_body_blocked,
        },
        {
          name: 'api.github.com',
          // the whole repository in one answer: tree[i].path, .type
          // (blob/tree/commit), .sha (git hash), .size. truncated: true
          // above 100,000 entries. 60 requests per hour without a login
          // https://api.github.com/repos/lif-zone/lif-os/git/trees/76aaf454f4fde9b27e584be96cda153302b2a2a4?recursive=1
          // https://api.github.com/repos/lif-zone/nope-repo/git/trees/main?recursive=1   404
          url: u=>`https://api.github.com/repos/${u.name}/git/trees/${u.ver.slice(1)}?recursive=1`,
          // a list that was cut is not a filelist
          get_data: data=>!data.truncated && filelist_git(data.tree, 'sha'),
        },
        {
          // tree walk: one directory, by its git hash (the root: by the
          // commit). tree[i].path is the name
          // https://api.github.com/repos/lif-zone/lif-kernel/git/trees/67865560c3301522343abf53dc49ee23c359279d
          name: 'api.github.com',
          walk: true,
          x_url: u=>`https://api.github.com/repos/${u.name}/git/trees/${u.dir_hash||u.ver.slice(1)}`,
          get_data: data=>!data.truncated &&
            filelist_git_dir(data.tree, 'sha', 'path'),
        },
      ],
    },
    'gitlab.com': {
      src_ping: {
        lfile: 'git/gitlab.com/lif-zone/lif-kernel@72caf1daefea6effbaf27e3ebfeb9c993b1a42c0/lif-kernel.service',
        lfile_ver: 'git/gitlab.com/lif-zone/lif-kernel@v2.0.0/lif-kernel.service',
        len: 397,
        url: 'https://gitlab.com/lif-zone/lif-kernel/-/raw/72caf1daefea6effbaf27e3ebfeb9c993b1a42c0/lif-kernel.service',
        url_ver: 'https://gitlab.com/lif-zone/lif-kernel/-/raw/v2.0.0/lif-kernel.service?ref_type=tags',
      },
      src: [{
        name: 'gitlab.com',
        // content-type is always text/plain
        // https://gitlab.com/api/v4/projects/gitlab-org%2Fgitlab-runner/repository/files/docs%2F_index.md/raw?ref=d41e103b8f560e2e1c84f40e30063ed9f53e205e
        // https://gitlab.com/api/v4/projects/lif-zone%2Flif-kernel/repository/files/lif-kernel.service/raw?ref=72caf1daefea6effbaf27e3ebfeb9c993b1a42c0   200
        // https://gitlab.com/api/v4/projects/lif-zone%2Flif-kernel/repository/files/nope.js/raw?ref=72caf1daefea6effbaf27e3ebfeb9c993b1a42c0   404
        url: u=>`https://gitlab.com/api/v4/projects/${encodeURIComponent(u.name)}/repository/files/${encodeURIComponent(u.path.slice(1))}/raw?ref=${u.ver.slice(1)}`,
      }, {
        name: 'statically.io',
        // all failures are without cors
        // https://cdn.statically.io/gl/lif-zone/lif-kernel@72caf1daefea6effbaf27e3ebfeb9c993b1a42c0/lif-kernel.service   200
        // https://cdn.statically.io/gl/lif-zone/lif-kernel@72caf1daefea6effbaf27e3ebfeb9c993b1a42c0/nope.js   404 no cors
        // https://cdn.statically.io/gl/lif-zone/lif-kernel@72caf1daefea6effbaf27e3ebfeb9c993b1a42c0/nope.ts
        //   403 'File type not allowed' no cors
        // https://cdn.statically.io/gl/lif-zone/nope-repo@main/x.js
        //   429 'Rate limit exceeded' no cors (the rate limit, at this test)
        x_url: u=>`https://cdn.statically.io/gl/${u.name}${gh_ver(u)}${u.path}`,
        // answers 429 (without cors) on rate limit
        no_cors_fail: true,
        file_blocked: statically_file_blocked,
      }],
      src_ver: [{
        name: "gitlab.com",
        // commit (works partial sha): id
        // https://gitlab.com/api/v4/projects/gitlab-org%2Fgitlab/repository/commits/dc83328
        // https://gitlab.com/api/v4/projects/gitlab-org%2Fgitlab/repository/commits/dc8332848c7f32dbd0e7eb56a94dd07bcdeabdf4
        // specific tag/branch: id
        // https://gitlab.com/api/v4/projects/gitlab-org%2Fgitlab/repository/commits/master
        // https://gitlab.com/api/v4/projects/gitlab-org%2Fgitlab/repository/commits/v18.11.2-ee
        // https://gitlab.com/api/v4/projects/lif-zone%2Flif-kernel/repository/commits/nope-ref   404
        // https://gitlab.com/api/v4/projects/lif-zone%2Fnope-repo/repository/commits/main   404
        ref: true,
        url: u=>`https://gitlab.com/api/v4/projects/${encodeURIComponent(u.name)}/repository/commits/${u.ref}`,
        get_data: data=>data.id,
        get_date: data=>data.committed_date,
      }, {
        name: "gitlab.com",
        // branch: the commit of the branch u.ref. 404: its not a branch
        // https://gitlab.com/api/v4/projects/gitlab-org%2Fgitlab/repository/branches/master
        branch: true,
        url: u=>`https://gitlab.com/api/v4/projects/${encodeURIComponent(u.name)}/repository/branches/${encodeURIComponent(u.ref)}`,
        get_data: data=>data.commit.id,
        get_date: data=>data.commit.committed_date,
      }, {
        name: "gitlab.com",
        // at: the last commit of u.ref (a branch, HEAD) that is not after
        // the date u.at. []: it has none
        // https://gitlab.com/api/v4/projects/gitlab-org%2Fgitlab-runner/repository/commits?per_page=1&until=2024-01-01T00:00:00Z&ref_name=main
        at: true,
        url: u=>`https://gitlab.com/api/v4/projects/${encodeURIComponent(u.name)}/repository/commits?per_page=1&until=${u.at}&ref_name=${encodeURIComponent(u.ref)}`,
        get_data: data=>data[0]?.id,
        get_date: data=>data[0]?.committed_date,
      }],
      src_files: [{
        name: 'gitlab.com',
        // the whole repository, 100 entries per page: [i].path, [i].type
        // (blob/tree), [i].id (git hash)
        // https://gitlab.com/api/v4/projects/gitlab-org%2Fgitlab-runner/repository/tree?ref=main&recursive=true&per_page=100&page=1
        // one directory:
        // https://gitlab.com/api/v4/projects/gitlab-org%2Fgitlab-runner/repository/tree?ref=main&path=docs
        // a ref that does not exist:
        // https://gitlab.com/api/v4/projects/lif-zone%2Flif-kernel/repository/tree?ref=nope-ref&recursive=true&per_page=100&page=1   404
        url: u=>`https://gitlab.com/api/v4/projects/${encodeURIComponent(u.name)}/repository/tree?ref=${u.ver.slice(1)}&recursive=true&per_page=100&page=${u.page}`,
        get_data: data=>filelist_git(data, 'id'),
        // the answer is in pages: is there a page after this one
        page_next: data=>data.length==100,
        // a larger repository: no filelist
        page_max: 50,
      }, {
        // tree walk: one directory, by its path, 100 entries per page
        // https://gitlab.com/api/v4/projects/gitlab-org%2Fgitlab-runner/repository/tree?ref=main&path=docs&per_page=100&page=1
        name: 'gitlab.com',
        walk: true,
        x_url: u=>`https://gitlab.com/api/v4/projects/${encodeURIComponent(u.name)}/repository/tree?ref=${u.ver.slice(1)}&path=${encodeURIComponent(u.dir.slice(1, -1))}&per_page=100&page=${u.page}`,
        get_data: data=>filelist_git_dir(data, 'id', 'name'),
        page_next: data=>data.length==100,
        page_max: 50,
      }],
    },
  },
  ipfs: {src: [
    {
      name: 'ipfs.io',
      url: u=>`https://ipfs.io/ipfs/${u.cid}${u.path}`,
    },
    {
      name: 'dweb.link',
      url: u=>`https://dweb.link/ipfs/${u.cid}${u.path}`,
    },
  ]},
  local: {src: [{
    name: 'local',
    url: u=>u.path,
  }]},
  https: {src: [{
    name: 'https',
    url: u=>`https://${u.host}${u.path}`,
  }]},
  http: {src: [{
    name: 'http',
    url: u=>`http://${u.host}${u.path}`,
  }]},
  bitcoin: {inscription: {src: [
    {
      name: 'ordiscan.com',
      url: u=>`https://ordiscan.com/content/${u.inscription}`,
    },
    {
      name: 'ord.io',
      url: u=>`https://ord.io/content/${u.inscription}`,
    },
  ]}},
};

// src_ver: the versions of a package. They are not final: versions and tags
// are added, and a branch (or a tag of git) moves.
// - the version table, the lfile <lmod with no version>/--ver: all the
//   versions. npm: the document of the registry (versions, time,
//   dist-tags). git: its refs, by get_data: {refs: {'heads/main': {sha,
//   type}, 'tags/v1.0': ...}, more: true if the table was cut}
// - one ref (a source with ref: true), the lfile <lmod>@<ref>/--ver: get_data
//   gives its commit id
// reg.js fetches; the caller (lpm) parses, by get_data of the source that
// answered (reg.src_ver), and resolves.
// The http cache of the browser is the cache: an answer is used while the
// source says its fresh. If the sources failed, the last answer the browser
// has stored is used, however old (reg.stale). opt.no_cache: asked again
// from the source.
function ver_table_github(data){
  let refs = {};
  for (let r of data){
    refs[str.starts(r.ref, 'refs/').rest] = {sha: r.object.sha,
      type: r.object.type};
  }
  return {refs, more: data.length==100};
}

function reg_get_cdn(u){
  let cdn = reg_cdn_t;
  if (typeof u=='string')
    u = T_lfile_parse(u);
  switch (u.reg){
  case 'npm': return cdn.npm;
  case 'git': return cdn.git[u.host];
  case 'ipfs': return cdn.ipfs;
  case 'local': return cdn.local;
  case 'https': return cdn.https;
  case 'http': return cdn.http;
  case 'bitcoin': return cdn.bitcoin[u.btctype];
  case 'lifcoin': return cdn.lifcoin[u.liftype];
  }
  throw Error('invalid reg '+u.reg);
}

// bitcoin ordinals: 
// /content/547a6709441bc5c9d206150ce5fb7605c28a90c46bd6e4330c4420cb41477aeai0
// /content/99dfe03e22d556dc6e12209403936f840ff0eb542d075cfb0efa7f794192862bi0
// ID = /[a-z0-9]{66}/
// /content/ID
// /.lif/bitcoin/inscription/ID
// fetch from:
// https://ordiscan.com/content/547a6709441bc5c9d206150ce5fb7605c28a90c46bd6e4330c4420cb41477aeai0
// A nice HTML orginal 3D world, movable by mouse:
// https://ordiscan.com/inscription/69458794

export const reg_file_t = O();
// 0 no-cache, 1 cache registry, 2 cache http/https, 3 cache local
let cache_enable = 1;
export function reg_cache_enable(enable){
  cache_enable = enable;
}

// cache: the cache mode of fetch().
// 'force-cache': what the browser has stored for the url (http cache) is
// used, however old, with no request. For what never changes and is asked
// again and again: a filelist of a perm lfile (the http cache is its
// persistent store), and a url of the hash table.
// Not for the fetch of a file by its own url: there the cache headers of the
// cdn do (a year for a file, none for a 404).
// 'no-cache': the source is asked, also if the stored answer is fresh
export function fetch_opt(url, cache){
  let no_cache = url.startsWith('/') ? !cache_enable : false;
  if (no_cache)
    return {headers: {'Cache-Control': 'no-cache'}};
  return cache ? {cache} : {};
}

// cdn_fail: a source whose cdn failed is marked: src.cdn_fail = Date.now().
// It is left out, until all the sources of its list failed: then the list
// (the array in reg_cdn_t) gets cdn_fail_reset_tm = Date.now(), which brings
// them all back. There is no time limit
function src_active(list, src){
  return !(src.cdn_fail>(list.cdn_fail_reset_tm||0));
}
// the sources of list to use: those with a url that filter(src) accepts,
// and that did not fail. All of them failed: all of them are back
function src_collect(list, filter){
  let srcs = list.filter(src=>src.url && (!filter || filter(src)));
  let active = srcs.filter(src=>src_active(list, src));
  if (active.length || !srcs.length)
    return active;
  list.cdn_fail_reset_tm = Date.now();
  return srcs;
}

function reg_pkg_id(lfile){
  let u = T_lfile_parse(lfile);
  assert(!u.submod, 'reg: lfile with a submod: '+lfile);
  u.ver = '';
  return T_lmod_str(u);
}
// the modules that a source blocks: src.mod_blocked_t[pkg_id]. Of the source,
// and not of its name: of a repository of more than 50MB, jsdeliver.net
// blocks the filelist, and sometimes also a file
function src_mod_blocked(src, pkg_id){
  return src.mod_blocked_t?.[pkg_id];
}
function src_mod_blocked_set(src, pkg_id, text){
  src.mod_blocked_t ||= O();
  if (src.mod_blocked_t[pkg_id])
    return;
  src.mod_blocked_t[pkg_id] = text||'blocked';
  clog('reg: '+src.name+' blocks '+pkg_id+', and is not asked for it'
    +' again: '+text_line(text));
}
// the text of an answer in one line, for a log
// Is the cdn of a source alive. A cdn that answers a failure with no cors
// (statically.io: 404, 429) makes fetch() throw: a file that does not exist
// and a cdn that failed look the same (status 0). The ping tells: the ping
// lfile of the registry (src_ping: lfile, len) is asked from this cdn, by
// the url of the source, with no cache of the browser, and its length is
// checked. A good ping is trusted for 3 seconds.
// src_ping is of the sources of src. XXX src_ver_ping, src_files_ping
async function reg_ping({log, cdn, src}){
  let ping = cdn.src_ping;
  if (!ping)
    return false;
  if (src.ping_tm && src.ping_tm+3000>Date.now())
    return true;
  let u = T_lfile_parse(ping.lfile);
  assert(!u.submod, 'reg: lfile with a submod: '+ping.lfile);
  let url = src.url(u), ok = false;
  try {
    D && clog('ping '+url+' for '+log.mod);
    let response = await fetch(url, {cache: 'no-store'});
    ok = response.status==200 && (await response.blob()).size==ping.len;
  } catch(err){}
  if (ok)
    src.ping_tm = Date.now();
  else
    cwarn('cdn ping failed '+src.name+' '+url);
  return ok;
}

// the ping of a cdn failed: the other sources of its list are pinged, and
// those that fail are marked too (all failed: the connection is down, and
// the list is reset when its collected)
async function reg_ping_others({log, cdn, list, src}){
  let others = list.filter(_src=>_src!=src && _src.url && !_src.walk &&
    src_active(list, _src));
  await Promise.all(others.map(async _src=>{
    if (!await reg_ping({log, cdn, src: _src}))
      _src.cdn_fail = Date.now();
  }));
}

// a 403 answer that mod_body_blocked() of the source accepts: a blocked
// package, not a rate limit. The answer is read from a copy of it
async function res_mod_body_blocked(response, mod_body_blocked){
  if (response.status!=403 || !mod_body_blocked)
    return false;
  try {
    return !!mod_body_blocked(await response.clone().text());
  } catch(err){
    return false;
  }
}

// retry: (cache: 'force-cache') an answer that is not 200 is asked again,
// from the source. Not blocked: asking again does not change it
// mod_body_blocked: mod_body_blocked() of the source: an answer of 403 that
// it accepts is fail 'mod_blocked'.
// file_body_blocked: file_body_blocked() of the source: it checks the body
// of a 404 answer, to decide if the source blocks this file (fail
// 'file_blocked'). If not: the file does not exist (not_exist).
// redirect_ok: a redirect is the answer that is asked for (package.json by
// a range: reg_ver_npm_semver()), not a block of the file.
// on_start(): called when the answer started (its headers), or failed.
// The answer: blob, or not_exist, or error with fail (the table of reg_get()).
// fetch() threw: status 0, fail 'failed': reg_get() decides, by the ping
export async function reg_http_get({log, url, cache, retry,
  mod_body_blocked, file_body_blocked, redirect_ok, on_start})
{
  let response, err, blob;
  let slow = eslow(5000, 'fetch '+url);
  try {
    D && clog('fetch '+url+' for '+log.mod);
    response = await fetch(url, fetch_opt(url, cache));
    // a failure may be an old answer, stored by the browser: only the
    // content is forever. ask the cdn itself
    if (retry && response.status!=200 &&
      !await res_mod_body_blocked(response, mod_body_blocked))
    {
      response = await fetch(url, {cache: 'reload'});
    }
  } catch(_err){
    // jsdelivr 503 is due to rate limit appear as fetch-throw
    err = 'module('+log.mod+') failed fetch('+url+'): '+_err;
    clog(err);
    return {error: err, status: 0, fail: 'failed'};
  } finally {
    slow.end();
    on_start?.();
  }
  if (response.status==404){
    if (!file_body_blocked)
      return {status: 404, not_exist: true};
    // esm.sh: a file that it does not serve, or one that does not exist.
    // The text of the answer tells which.
    let text = '';
    try {
      text = await response.text();
    } catch(_err){}
    if (!file_body_blocked(text))
      return {status: 404, not_exist: true};
    err = 'cdn 404 '+url+': '+text_line(text);
    return {status: 404, error: err, fail: 'file_blocked'};
  }
  if (response.status==403){
    // a rate limit, or a blocked package (jsdelivr: a repository of
    // more than 50MB). The text of the answer tells which.
    let text = '';
    try {
      text = await response.text();
    } catch(_err){}
    err = 'cdn 403 '+url+': '+text_line(text);
    if (mod_body_blocked?.(text))
      return {status: 403, error: err, text, fail: 'mod_blocked'};
    cerror(err);
    return {status: 403, error: err, text, fail: 'cdn_fail'};
  }
  if (response.redirected && !redirect_ok){
    // statically redirects jps webp... to raw.githubusercontent.com
    cwarn('reg_http_fetch('+url+') CDN bug: got 302 redirect: '+response.url);
    return {status: response.status, error: 'cdn redirect '+url,
      fail: 'file_blocked'};
  }
  if (response.status!=200){
    err = 'cdn failed fetch '+response.status+' '+url;
    clog(err);
    // 429 5xx: the cdn limits, or is down. another status: not decided
    let fail = response.status==429 || response.status>=500 ? 'cdn_fail' :
      'failed';
    return {status: response.status, error: err, fail};
  }
  let ctype = response.headers.get('content-type');
  try {
    blob = await response.blob();
  } catch(err){
    // the connection broke in the body: as a fetch() that threw
    err = 'fetch('+url+'): '+err;
    clog(err);
    return {error: err, status: 0, fail: 'failed'};
  }
  return {blob, ctype};
}
// multi cdn fetch: asks the cdns of srcs for one thing, in order.
// get(src, on_start): asks one cdn (on_start: of reg_http_get()). Its
// answer is final (good, or does not exist), or it has fail: the next cdn.
// A cdn that did not start to answer in cdn_slow_ms: the next is asked too,
// in parallel. The first final answer wins.
// A cdn that failed is marked here, by its fail (the table of reg_get()).
// pkg_id: for the mark of mod_blocked.
// Returns the final answer, else the last failure, with src: its cdn
let cdn_slow_ms = 3000;
export async function reg_http_get_multi({srcs, get, pkg_id,
  slow_ms = cdn_slow_ms})
{
  let wait = ewait(), i = 0, active = 0, done;
  function next(){
    if (done || i>=srcs.length)
      return false;
    let src = srcs[i++];
    let timer = setTimeout(next, slow_ms);
    active++;
    (async()=>{
      let res;
      try {
        res = await get(src, ()=>clearTimeout(timer));
      } catch(err){
        done = true;
        return void wait.throw(err);
      } finally {
        clearTimeout(timer);
      }
      active--;
      res.src = src;
      if (!res.fail){
        done = true;
        return void wait.return(res);
      }
      let _next = srcs[i]?.name || 'no other source';
      if (res.fail=='mod_blocked')
        src_mod_blocked_set(src, pkg_id, res.text);
      else if (res.fail=='cdn_fail'){
        cwarn('cdn failed '+src.name+'. switching cdn '+_next);
        src.cdn_fail = Date.now();
      } else {
        cwarn('reg: '+src.name+' '+res.fail+' '+(res.url||res.error)+
          '. asking '+_next);
      }
      // the others that are asked now are waited for, before the next
      if (!active && !next() && !done){
        done = true;
        wait.return(res);
      }
    })();
    return true;
  }
  if (!next())
    return;
  return await wait;
}

let reg_filelist_t = O();
// The filelist of a package is forever (its of a perm lfile): its kept in
// the db, the table reg_filelist, a row per package: {lmod, src (the name
// of its source), walk, dirs}. A walk source: the row is stored again with
// every directory that is listed
async function filelist_db_set(t, list){
  if (!cache_enable)
    return;
  await reg_db.set('reg_filelist', {lmod: t.lmod, src: list[t.src].name,
    walk: !!t.walk, dirs: t.dirs});
}
// filelist of a package: {dir: {name: {type: 'file'|'dir', size, sha256,
// git_sha1}}}. dir: '/', '/cjs/'. The hashes: those the source gives.
// sha256: of the content of the file, in hex.
// A source lists all the directories at once (the full list), or one
// directory per request (walk: true, a source of git): a directory that was
// not listed yet is not in the table.
// A source is switched off by the name of its url: x_url.
// git_sha1: the id of the file or directory in git, in hex (for a file:
// see hash_git_sha1()).
// get_data of a src_files source: its answer (a page of it, for a source
// that answers in pages) -> filelist. Of a walk source: -> the entries of
// the directory, {name: entry}
function filelist_jsdelivr(files, dir, dirs){
  let d = dirs[dir] = O();
  for (let f of files){
    if (f.type=='file')
      d[f.name] = {type: 'file', size: f.size, sha256: base64_hex(f.hash)};
    else if (f.type=='directory'){
      d[f.name] = {type: 'dir'};
      filelist_jsdelivr(f.files||[], dir+f.name+'/', dirs);
    }
  }
  return dirs;
}
function filelist_unpkg(files){
  let dirs = {'/': O()};
  for (let f of files){
    let parts = f.path.split('/').slice(1), dir = '/';
    for (let i=0; i<parts.length-1; i++){
      dirs[dir][parts[i]] ||= {type: 'dir'};
      dir += parts[i]+'/';
      dirs[dir] ||= O();
    }
    dirs[dir][parts.at(-1)] = {type: 'file', size: f.size,
      sha256: base64_hex(str.starts(f.integrity||'', 'sha256-')?.rest)};
  }
  return dirs;
}
// a list of a git source: [{path, type: 'blob'|'tree'|'commit', size}], and
// the git hash in the field of name id
function filelist_git(files, id){
  let dirs = {'/': O()};
  for (let f of files){
    let parts = f.path.split('/'), dir = '/';
    for (let i=0; i<parts.length-1; i++){
      dirs[dir][parts[i]] ||= {type: 'dir'};
      dir += parts[i]+'/';
      dirs[dir] ||= O();
    }
    let name = parts.at(-1);
    let hash = {[f[id]?.length==64 ? 'git_sha256' : 'git_sha1']: f[id]};
    if (f.type=='tree'){
      dirs[dir][name] = {type: 'dir', ...hash};
      dirs[dir+name+'/'] ||= O();
    } else if (f.type=='blob')
      dirs[dir][name] = {type: 'file', size: f.size, ...hash};
    // 'commit': a submodule. a dir that is not listed: not known
    else
      dirs[dir][name] = {type: 'dir', no_list: true};
  }
  return dirs;
}
// one directory of a git source (tree walk): [{type, size}], the name of an
// entry in the field of name name, its git hash in the field of name id
function filelist_git_dir(files, id, name){
  let d = O();
  for (let f of files){
    let hash = {[f[id]?.length==64 ? 'git_sha256' : 'git_sha1']: f[id]};
    if (f.type=='tree')
      d[f[name]] = {type: 'dir', ...hash};
    else if (f.type=='blob')
      d[f[name]] = {type: 'file', size: f.size, ...hash};
    else
      d[f[name]] = {type: 'dir', no_list: true};
  }
  return d;
}
function base64_hex(v){
  if (!v)
    return;
  let hex = '';
  for (let c of atob(v))
    hex += c.charCodeAt(0).toString(16).padStart(2, '0');
  return hex;
}
// the entry of the file of path. false: it does not exist (for sure: not in
// the list). undefined: not known (its directory was not listed)
function filelist_lookup(dirs, path){
  let parts = path.split('/').slice(1), dir = '/';
  for (let i=0; i<parts.length; i++){
    let d = dirs[dir];
    if (!d)
      return;
    let e = _O_has(d, parts[i]);
    if (i==parts.length-1)
      return e?.type=='file' ? e : false;
    if (e?.type!='dir')
      return false;
    dir += parts[i]+'/';
  }
  return false;
}
let enable_filelist = 1;
// fetches a list that comes in pages (page_next of the source), from
// lfile_page(page). on_data(data): the get_data of a page.
// Returns an error text, or undefined
async function filelist_pages_get({log, opt, lfile_page, on_data}){
  let src;
  for (let page=1;; page++){
    let reg;
    try {
      reg = await reg_get({log, opt, lfile: lfile_page(page)});
    } catch(e){
      return ''+e;
    }
    if (reg.error)
      return reg.error;
    if (reg.not_exist)
      return 'not_found';
    assert(reg.blob);
    src = reg.src_ver;
    let body;
    try { body = JSON.parse(await reg.blob.text()); }
    catch(e){
      return 'parse err';
    }
    // XXX handle invalid data (get_data throws)
    let data = src.get_data(body);
    if (!data)
      return 'no data';
    on_data(data);
    if (!src.page_next?.(body))
      return;
    if (page>=src.page_max)
      return 'too many pages';
  }
}

// the filelist of the package of lfile: t.dirs, from the first source of
// src_files that works. A source of the full list: page N of the list is
// the lfile --files/<source index>/N. A source of a tree walk (t.walk):
// t.dirs is filled a directory at a time, by filelist_walk()
async function reg_filelist_get({log, lfile, opt}){
  let u = T_lfile_parse(lfile);
  assert(!u.submod, 'reg: lfile with a submod: '+lfile);
  let pkg_lmod = u.lmod;
  let t;
  if (t=reg_filelist_t[pkg_lmod]){
    if (t.wait)
      return await t.wait;
    // a failed fetch of the list is temporary: no_cache retries it
    if (t.dirs || !opt?.no_cache)
      return t;
  }
  function do_ret(err){
    if (err)
      cwarn('reg_filelist fetch failed '+lfile+': '+err);
    t.error = err;
    t.wait.return(t);
    t.wait = null;
    return t;
  }
  t = reg_filelist_t[pkg_lmod] = {lmod: pkg_lmod, dirs: null,
    wait: ewait()};
  // the sources, by their order in src_files: the first that works is
  // used. t.src: its index
  let err = 'no_src';
  let list = t.list = reg_get_cdn(lfile).src_files||[];
  let row = cache_enable && await reg_db.get('reg_filelist', [pkg_lmod]);
  if (row){
    let i = list.findIndex(src=>src.name==row.src);
    // a walk goes on with the source it started with
    if (!row.walk || list[i]?.url && list[i].walk){
      t.src = i;
      t.dirs = row.dirs;
      t.walk = row.walk ? {} : null;
      return do_ret();
    }
  }
  let pkg_id = reg_pkg_id(lfile);
  let ret = await reg_http_get_multi({pkg_id,
    srcs: src_collect(list, _src=>!src_mod_blocked(_src, pkg_id)),
    get: async(src, on_start)=>{
      // its own table: two sources may be asked at once
      let i = list.indexOf(src), _opt = {...opt, on_start};
      // walk: dir -> the wait of its fetch
      let _t = {lmod: pkg_lmod, list, src: i, dirs: {},
        walk: src.walk ? {} : null};
      let error;
      if (src.walk){
        // the root: every lookup needs it, and it tells if the source works
        error = await filelist_dir_get({log, opt: _opt, t: _t, dir: '/'});
      } else {
        error = await filelist_pages_get({log, opt: _opt,
          lfile_page: page=>pkg_lmod+'/--files/'+i+'/'+page,
          on_data: data=>{
            for (let [dir, d] of OE(data))
              OA(_t.dirs[dir] ||= O(), d);
          }});
      }
      return error ? {fail: 'failed', error: 'filelist '+pkg_lmod+': '+error} :
        {t: _t};
    }});
  if (!ret?.t)
    return do_ret(ret?.error||err);
  Object.assign(t, ret.t);
  // a walk source: stored by filelist_dir_get()
  if (!t.walk)
    await filelist_db_set(t, list);
  return do_ret();
}

// tree walk: fetches the directory dir ('/', '/web/') of the filelist t.
// hash: the git hash of the directory (none: the root).
// Page N of the directory is the lfile --dir/<source index>/N<dir>.
// Returns an error text, or undefined
async function filelist_dir_get({log, opt, t, dir, hash}){
  let d = O();
  let err = await filelist_pages_get({log, opt: {...opt, dir_hash: hash},
    lfile_page: page=>t.lmod+'/--dir/'+t.src+'/'+page+dir,
    on_data: data=>Object.assign(d, data)});
  if (err)
    cwarn('reg_filelist dir fetch failed '+t.lmod+dir+': '+err);
  else {
    t.dirs[dir] = d;
    await filelist_db_set(t, t.list);
  }
  return err;
}

// filelist_lookup() by a tree walk: a directory on the way that was not
// listed yet is fetched
async function filelist_walk({log, opt, t, path}){
  let parts = path.split('/').slice(1), dir = '/', hash;
  for (let i=0; i<parts.length; i++){
    if (!t.dirs[dir]){
      // one fetch of a directory, for all that wait for it
      let wait = t.walk[dir] ||= filelist_dir_get({log, opt, t, dir, hash});
      let err = await wait;
      delete t.walk[dir];
      if (err)
        return;
    }
    let e = _O_has(t.dirs[dir], parts[i]);
    if (i==parts.length-1)
      return e?.type=='file' ? e : false;
    if (e?.type!='dir')
      return false;
    if (e.no_list)
      return;
    hash = e.git_sha1||e.git_sha256;
    dir += parts[i]+'/';
  }
  return false;
}

// the entry of the lfile in the filelist: exists. false: does not exist,
// for sure. undefined: not known
async function reg_filelist_has({log, lfile, opt}){
  if (!enable_filelist)
    return;
  let u = T_lfile_parse(lfile);
  assert(!u.submod, 'reg: lfile with a submod: '+lfile);
  let t = await reg_filelist_get({log, lfile, opt});
  if (!t.dirs)
    return;
  if (t.walk)
    return await filelist_walk({log, opt, t, path: u.path});
  return filelist_lookup(t.dirs, u.path);
}

// The hash table: the content that was already fetched, by its hash.
// A new version of a package has mostly the files of the version before it:
// the filelist gives the hash of a file, and a file of that hash that was
// fetched (under another lfile) is taken from the url it was fetched from,
// which the browser has in its http cache (best effort: if it does not, the
// url is fetched again).
// sha256 (of the content, hex) is the canonical hash. The tables:
//   reg_hash: sha256 -> {sha256, git_sha1, git_sha256, url, lfile}
//   reg_git_sha1: git_sha1 -> {git_sha1, sha256}
//   reg_git_sha256: git_sha256 -> {git_sha256, sha256} (no source gives it)
// They are tables of the db of the kernel, which hands its access:
// reg_db_init({get(table, key), set(table, val), first(table, key): the
// first row with a key that is not before key})
let reg_db;
export function reg_db_init(db){
  reg_db = db;
}
// development: true. the hashes that the filelist gives of the content of
// a perm lfile (sha256, git_sha1) are computed from the fetched content and
// compared.
// false: a hash of the filelist is trusted.
// sha256 is computed in any case when the filelist does not give it (no
// filelist, or a filelist of git_sha1): its the canonical hash
let enable_hash_validation = 0;
// 0: for debug. no hash table: a file is fetched from its own url
let enable_hash = 1;
const hash_git_kinds = ['git_sha1', 'git_sha256'];

function hash_sha256(buf){
  return sha256.digest(sha256.Buffer.from(buf)).toHex();
}
// the id of a file in git: git hashes the object it stores, which is the
// content after a header: 'blob <length>\0'
function hash_git_sha1(buf){
  let head = sha1.Buffer.from(str_to_buf('blob '+buf.byteLength+'\0'));
  return sha1.multi(head, sha1.Buffer.from(buf)).toHex();
}

// the row of the content of a file of the filelist (e: its entry)
async function reg_hash_get(e){
  if (!reg_db || !enable_hash)
    return;
  try {
    let sha256 = e.sha256;
    for (let kind of hash_git_kinds){
      if (!sha256 && e[kind])
        sha256 = (await reg_db.get('reg_'+kind, [e[kind]]))?.sha256;
    }
    if (sha256)
      return await reg_db.get('reg_hash', [sha256]);
  } catch(err){
    cerror('reg_hash_get', err);
  }
}

// content was fetched (reg.blob, from reg.url): sets reg.sha256, and adds
// the content to the hash table. e: the entry of the file in the filelist,
// if known
async function reg_hash_set(reg, e){
  let h = {sha256: e?.sha256, git_sha1: e?.git_sha1,
    git_sha256: e?.git_sha256};
  let valid = true;
  if (enable_hash_validation || !h.sha256){
    let buf = await reg.blob.arrayBuffer();
    let calc = {sha256: hash_sha256(buf)};
    if (enable_hash_validation && h.git_sha1)
      calc.git_sha1 = hash_git_sha1(buf);
    for (let [kind, v] of OE(calc)){
      if (h[kind] && h[kind]!=v){
        valid = false;
        cerror('reg hash mismatch '+kind+' '+reg.lfile+' '+reg.url+
          ': filelist '+h[kind]+' content '+v);
      }
      h[kind] = v;
    }
  }
  reg.sha256 = h.sha256;
  // content that is not as listed: not for other lfiles
  if (!reg_db || !enable_hash || !valid)
    return;
  // in the background: the fetch does not wait for the db
  reg_hash_write({...h, url: reg.url, lfile: reg.lfile});
}

async function reg_hash_write(row){
  try {
    for (let kind of hash_git_kinds){
      if (row[kind]){
        await reg_db.set('reg_'+kind,
          {[kind]: row[kind], sha256: row.sha256});
      }
    }
    await reg_db.set('reg_hash', row);
  } catch(err){
    cerror('reg_hash_write', err);
  }
}

export async function reg_git_get({log, lfile}){ assert(0); }
export async function reg_bittorrent_get({log, lfile}){ assert(0); }
// a result that is final: of a perm lfile, its content, or a not_exist by
// the filelist. Any other result is temporary (a failure, a 404 of a cdn,
// which may be a problem of the cdn, a list of versions)
function reg_is_final(reg){
  return lfile_is_perm(reg.lfile) && !!(reg.blob || reg.not_exist_perm);
}

// opt.no_cache: a result that is not final is fetched again
// the answers of a source
// status          how the code sees it      result
// 200             res.ok                    success (blob)
// 404             res.status                not_exist true
// 404 'not found' file_body_blocked(text)   error, fail 'file_blocked'
// 403 'Blocked'   mod_body_blocked(text)    error, fail 'mod_blocked'
// 301 302         res.redirected            error, fail 'file_blocked'
//   (not of package.json by a range: reg_ver_npm_semver())
// 403 429 5xx     res.status                error, fail 'cdn_fail'
// other status    res.status                error, fail 'failed'
// no cors, down   fetch() throws, status 0  error, fail:
//   (also a connection that broke in the body: res.blob() throws)
//   a source with cors on failures          'cdn_fail'
//   no_cors_fail, not a file (no ping)      'failed'
//   no_cors_fail, the ping fails            'cdn_fail'
//   no_cors_fail, the ping is good          'failed'
//     the same, package.json of npm         not_exist true
// 404 of a file that the filelist has       error, fail 'file_blocked'
// 404 of package.json of npm, of a version
//   that the version list has               error, fail 'failed'
// 'mod_blocked'   remembered for this source and module. the next source
// 'file_blocked'  the next source
// 'failed'        the next source
// 'cdn_fail'      the CDN is marked as failed. the next source
export async function reg_get({log, lfile, opt}){
  if (opt?.no_cache){
    let reg = ecache.get_sync(reg_file_t, lfile);
    if (reg && !reg_is_final(reg))
      delete reg_file_t[lfile];
  }
  return await ecache({table: reg_file_t, id: lfile, opt},
    async function run(reg)
{
  let wait, u, get_ver, get_files, fl;
  reg.lfile = lfile;
  reg.log = log;
  u = reg.u = T_lfile_parse(reg.lfile);
  assert(!u.submod, 'reg: lfile with a submod: '+reg.lfile);
  let pkg_id = reg_pkg_id(reg.lfile);
  let perm = lfile_is_perm(u);
  // select cdn
  // npm/react@18.3.0/index.js
  //   http://unpkg.com/react@18.3.0/index.js
  //   http://cdn.jsdelivr.net/npm/react@18.3.0/index.js
  let pkg, v;
  reg.cdn = reg_get_cdn(u);
  // the sources are collected from list, those that filter accepts. src:
  // the sources, when the request names its one source
  let src, list = reg.cdn.src, filter;
  // package.json of npm: the test if a module exists. Every version has it,
  // and no cdn of npm blocks it, so all of them are asked
  let is_npm_pkg = u.reg=='npm' && u.path=='/package.json';
  if (u.path=='/--ver'){
    // with no version: the version table. with one: the commit of this ref
    get_ver = true;
    u.ref = u.ver ? u.ver.slice(1) : undefined;
    list = reg.cdn.src_ver||[];
    filter = _src=>!_src.branch && !_src.at && !!_src.ref==!!u.ref;
    u.path = '';
  } else if (u.path=='/--branch'){
    // the commit of the branch of this name. not_exist: its not a branch
    get_ver = true;
    u.ref = u.ver.slice(1);
    list = reg.cdn.src_ver||[];
    filter = _src=>!!_src.branch;
    u.path = '';
  } else if (v=str.starts(u.path, '/--at/')){
    // the last commit of a branch that is not after a date: --at/<date>
    get_ver = true;
    u.ref = u.ver.slice(1);
    u.at = v.rest;
    list = reg.cdn.src_ver||[];
    filter = _src=>!!_src.at;
    u.path = '';
  } else if (v=str.starts(u.path, '/--dir/')){
    // a directory of the filelist, by a tree walk, from one source:
    // --dir/<source index>/<page><dir>
    get_files = true;
    let [i, page] = v.rest.split('/');
    u.page = +page;
    u.dir = v.rest.slice(i.length+page.length+1);
    u.dir_hash = opt?.dir_hash;
    list = reg.cdn.src_files;
    src = [list[i]];
    u.path = '';
  } else if (v=str.starts(u.path, '/--files/')){
    // the full filelist, from one source: --files/<source index>/<page>
    get_files = true;
    let [i, page] = v.rest.split('/');
    u.page = +page;
    list = reg.cdn.src_files;
    src = [list[i]];
    u.path = '';
    if (lfile_ver_missing(u))
      throw Error('reg_get files missing ver: '+lfile);
  } else {
    if (lfile_ver_missing(u))
      throw Error('reg_get missing ver: '+lfile);
    // check filelist to avoid unnecessary fetches for alt searches.
    // only a perm lfile has a filelist that is final.
    // package.json of npm is asked first, before the filelist: there is no
    // filelist of a version that does not exist
    if (perm && reg.cdn.src_files && !is_npm_pkg){
      fl = await reg_filelist_has({log, lfile, opt});
      if (fl==false){
        // not in the filelist: does not exist, for sure and forever
        reg.not_exist = reg.not_exist_perm = true;
        return reg;
      }
    }
  }
  let ret;
  // a file: not the versions, and not the filelist
  let is_file = !get_ver && !get_files;
  // a list has the file: the filelist, or the version list, for package.json
  // of npm. Without it, the request tests if it exists
  let must_exist = !!fl || is_npm_pkg && await reg_ver_npm_has(u);
  // the content of a perm lfile is hashed, and kept in the hash table
  let is_content = perm && !get_ver && !get_files;
  // the content is already in the cache (due to hash match, from filelist).
  // to to fetch it now from cache use the URL that was used before when
  // was inserted into the cache.
  let h = is_content && fl && await reg_hash_get(fl);
  if (h){
    ret = await reg_http_get({log, url: h.url, cache: 'force-cache',
      retry: true});
    if (ret.blob){
      reg.url = h.url;
      reg.hash_lfile = h.lfile;
      src = [];
    } else
      ret = undefined;
  }
  src ||= src_collect(list, _src=>(!filter || filter(_src)) &&
    (!_src.no_cors_fail || !is_file || must_exist || is_npm_pkg) &&
    !src_mod_blocked(_src, pkg_id) &&
    !(is_file && !is_npm_pkg && _src.file_blocked?.(u.path)));
  // one cdn: its answer, or what its failure means (fail)
  async function src_get(_src, _on_start){
    let on_start = ()=>{
      _on_start();
      opt?.on_start?.();
    };
    let url = _src.url(u), ret;
    let mod_body_blocked = _src.mod_body_blocked;
    let file_body_blocked = is_file && _src.file_body_blocked;
    if (perm && get_files){
      ret = await reg_http_get({log, url, cache: 'force-cache', retry: true,
        mod_body_blocked, on_start});
    } else if (get_ver && opt?.no_cache){
      ret = await reg_http_get({log, url, cache: 'no-cache',
        mod_body_blocked, on_start});
    } else {
      ret = await reg_http_get({log, url, mod_body_blocked,
        file_body_blocked, on_start});
    }
    if (ret.blob) // fetch OK
      return {...ret, url};
    let fail = ret.fail;
    if (ret.not_exist || ret.status && ret.status==_src.not_exist_status){
      if (!is_file || !must_exist){
        return {not_exist: true, url};
      }
      // the filelist has the file: the cdn blocks it. Only the version list
      // has it: not known why the cdn does not (a new version?)
      ret = {status: ret.status, error: 'cdn '+ret.status+' '+url+
        ', that the '+(fl ? 'filelist' : 'version list')+' has'};
      cwarn(ret.error);
      fail = fl ? 'file_blocked' : 'failed';
    } else if (!ret.status){
      // fetch() threw. a source with cors on its failures: the cdn is down
      if (!_src.no_cors_fail)
        fail = 'cdn_fail';
      // no cors on a failure: one of a few. not a file: no ping to tell
      else if (!is_file)
        fail = 'failed';
      else if (!await reg_ping({log, cdn: reg.cdn, src: _src})){
        fail = 'cdn_fail';
        await reg_ping_others({log, cdn: reg.cdn, list, src: _src});
      } else if (is_npm_pkg && !must_exist){
        // the cdn is up, and does not block it: the version does not exist
        return {not_exist: true, url};
      } else {
        // not expected: a list has the version, and no npm cdn blocks it
        if (is_npm_pkg)
          cwarn('reg: invalid: a list has '+lfile+', but failed '+url);
        fail = 'failed';
      }
    }
    assert(fail, 'reg: no fail: '+url);
    return {...ret, fail, url};
  }
  if (src.length){
    ret = await reg_http_get_multi({srcs: src, get: src_get, pkg_id});
    reg.url = ret.url;
    reg.src_ver = ret.src;
    if (ret.not_exist){
      reg.not_exist = true;
      return reg;
    }
  }
  // versions: the sources failed. the last answer that the browser has
  // stored, however old
  for (let _src of !ret?.blob && get_ver ? src : []){
    let url = _src.url(u);
    let stale = await reg_http_get({log, url, cache: 'force-cache'});
    if (!stale.blob)
      continue;
    cwarn('reg '+lfile+': '+_src.name+' failed, using its stored answer');
    ret = stale;
    reg.url = url;
    reg.src_ver = _src;
    reg.stale = true;
    break;
  }
  if (!(reg.blob = ret?.blob)){
    reg.error = ret?.error || 'all cdns failed';
    return reg;
  }
  if (opt?.ctype)
    reg.ctype = ret.ctype;
  if (is_content)
    await reg_hash_set(reg, fl);
  D && clog('fetch OK '+lfile);
  return reg;
}); }

// the memory caches of reg.js are emptied, as at a start of the worker: the
// files, the filelists, the versions, and the marks of the sources that
// failed. The db is not touched
function reg_cdn_fail_clear(o){
  if (!o || typeof o!='object')
    return;
  delete o.cdn_fail;
  delete o.cdn_fail_reset_tm;
  delete o.ping_tm;
  delete o.mod_blocked_t;
  for (let v of Object.values(o))
    reg_cdn_fail_clear(v);
}
export function reg_memory_clear(){
  for (let table of [reg_file_t, reg_filelist_t, reg_ver_t]){
    for (let k in table)
      delete table[k];
  }
  reg_cdn_fail_clear(reg_cdn_t);
}

// reg_ver: the versions of the packages, kept in the db: the table reg_ver,
// a row per package, by its lmod with no version.
// What was received of a version is forever: its not asked again.
// What may change (the table of npm gets new versions, a ref of git moves)
// is kept with the time it was received (tm), and is asked again when
// opt.refresh_tm is after it.
// npm: {lmod, time: {ver: publish date}, tm, semver: {range: {ver, tm}}}
// git: {lmod, refs: {ref: {sha, tm, kind}}, at: {ref: {date: sha}}}. Its
// commits: the table reg_ver_commit, a row per commit
// XXX to be moved to reg_ver.js
let reg_ver_t = O(); // lmod -> {wait, row, commits}

// fn(row), one at a time per package. the row: from the db, once
async function reg_ver_run(id, fn){
  let t = reg_ver_t[id] ||= {};
  let prev = t.wait;
  let wait = t.wait = (async()=>{
    try { await prev; } catch(err){}
    if (!t.row && cache_enable){
      t.row = await reg_db.get('reg_ver', [id]);
      O_mk(t.row?.refs);
      O_mk(t.row?.at);
    }
    return await fn(t.row ||= {lmod: id});
  })();
  return await wait;
}

async function reg_ver_set(row){
  if (cache_enable)
    await reg_db.set('reg_ver', row);
}

// a commit of git: {lmod, sha, date}, a row of the table reg_ver_commit of
// the db, by [lmod, sha]. Its forever: what was read or written is also
// kept in memory, by its full commit id.
// ref: a full commit id, or a short one: the first commit id of the db that
// starts with it
async function reg_commit_get(id, ref){
  let mem = (reg_ver_t[id] ||= {}).commits ||= O();
  if (mem[ref]!=null)
    return {sha: ref, date: mem[ref]};
  if (!cache_enable)
    return;
  let c = ref.length==40 || ref.length==64 ?
    await reg_db.get('reg_ver_commit', [id, ref]) :
    await reg_db.first('reg_ver_commit', [id, ref]);
  if (!c || c.lmod!=id || !c.sha.startsWith(ref))
    return;
  mem[c.sha] = c.date;
  return {sha: c.sha, date: c.date};
}

async function reg_commit_set(id, sha, date){
  ((reg_ver_t[id] ||= {}).commits ||= O())[sha] = date;
  if (cache_enable)
    await reg_db.set('reg_ver_commit', {lmod: id, sha, date});
}

// the version table of a package of npm (lmod: npm/<name>): its row.
// time: of every version that was ever received. tm: when the table was
// received: what was published before it, is there
export async function reg_ver_npm({log, lmod, opt}){
  return await reg_ver_run(lmod, async row=>{
    if (row.tm && !(opt?.refresh_tm>row.tm))
      return row;
    D && clog('reg_ver_npm '+lmod);
    let ver_file = lmod+'/--ver';
    let reg = await reg_get({log, lfile: ver_file, opt});
    if (reg.not_exist)
      return reg;
    if (reg.error)
      throw reg.error;
    let time;
    try {
      time = JSON.parse(await reg.blob.text()).time;
    } catch(err){
      throw Error('invalid version table '+ver_file+': '+err);
    }
    if (!time)
      throw Error('version table with no time '+ver_file);
    row.time = {...row.time, ...time};
    // a stale answer (the source failed): its versions are kept. its not
    // the table of now
    if (!reg.stale)
      row.tm = reg.tm||Date.now();
    await reg_ver_set(row);
    return row;
  });
}

// fast semver: the version of a range of a package of npm (lmod:
// npm/<name>), with no version list. A cdn of npm with semver is asked for
// package.json, with the range in place of the version: it answers with
// package.json of the version that it chose (the cdn chooses, not
// npm_ver_lookup(). its answer may be a little stale).
// The answer is kept in the row of the package: semver: {range: {ver, tm}},
// and is asked again as the version list is (opt.refresh_tm).
// The package.json is put in reg_file_t: it is the next that is asked for.
// undefined: no answer. the version list is to be used. Also when the list
// is already there
export async function reg_ver_npm_semver({log, lmod, range, opt}){
  return await reg_ver_run(lmod, async row=>
{
  let fresh = tm=>tm && !(opt?.refresh_tm>tm);
  let s = row.semver?.[range];
  if (fresh(s?.tm))
    return s.ver;
  if (fresh(row.tm))
    return;
  let u = T_lmod_parse(lmod);
  let cdn = reg_cdn_t.npm;
  let srcs = src_collect(cdn.src, src=>src.semver &&
    !src_mod_blocked(src, lmod));
  let ret = await reg_http_get_multi({srcs, pkg_id: lmod,
    get: async(src, on_start)=>
  {
    let url = src.url({...u, path: '/package.json',
      ver: range ? '@'+encodeURIComponent(range) : ''});
    let ret = await reg_http_get({log, url, redirect_ok: true,
      cache: opt?.no_cache ? 'no-cache' : undefined,
      mod_body_blocked: src.mod_body_blocked, on_start});
    if (!ret.blob && !ret.not_exist && !ret.status && !src.no_cors_fail)
      ret.fail = 'cdn_fail';
    return {...ret, url};
  }});
  // not_exist: no version in the range, or no such package: the list tells
  // which
  if (!ret?.blob)
    return;
  let {src, url} = ret;
  let pkg;
  try {
    pkg = JSON.parse(await ret.blob.text());
  } catch(err){}
  let ver = pkg?.version;
  // an answer that is not of the range (a range that is a tag of npm:
  // 'next'): the list tells
  if (pkg?.name!=u.name || typeof ver!='string' ||
    range && !semver_range_includes(ver, range))
  {
    cwarn('reg: '+src.name+' semver answer not in range '+url+': '+ver);
    return;
  }
  let lfile = lmod+'@'+ver+'/package.json';
  let reg = {id: lfile, tm: Date.now(), wait: ewait(), lfile, log,
    u: T_lfile_parse(lfile), cdn, src_ver: src, blob: ret.blob};
  reg.url = src.url(reg.u);
  await reg_hash_set(reg);
  reg.wait_complete = true;
  reg.wait.return(reg);
  reg_file_t[lfile] ||= reg;
  (row.semver ||= {})[range] = {ver, tm: Date.now()};
  await reg_ver_set(row);
  return ver;
}); }

// is the version of u (a parsed lfile of npm) in the version list that we
// already have. The list is not fetched for it
async function reg_ver_npm_has(u){
  return await reg_ver_run(u.reg+'/'+u.name,
    async row=>!!row.time?.[u.ver.slice(1)]);
}

// the commit of an answer of a version source: {sha, date}. none: an
// answer with no commit is accepted
async function reg_ver_git_parse(reg, none){
  let sha, date;
  try {
    let data = JSON.parse(await reg.blob.text());
    sha = reg.src_ver.get_data(data);
    date = +new Date(reg.src_ver.get_date?.(data));
  } catch(err){
    throw Error('git '+reg.url+' invalid answer: '+err);
  }
  if (none && sha==null)
    return {};
  if (sha?.length!=40 && sha?.length!=64)
    throw Error('git '+reg.url+' sha invalid: '+sha);
  return {sha, date};
}

// the commit of an lmod of git: {lmod (with the commit id), date (of the
// commit), kind}.
// kind: 'commit' (a commit id), 'head' (no ref), and of a name: 'tag' or
// 'branch'. A name that is a full version (1.2.3, v1.2.3) is a tag. Any
// other name is asked from the source as a branch first: its a branch if
// the source has it as one, and a tag if not ('unknown': a source that
// cannot tell)
// A commit id, and the date of a commit: forever (reg_commit_get()).
// A ref (HEAD, a branch, a tag) moves: its asked again when
// opt.refresh_tm is after the time it was received.
// date: a 'head' or a 'branch' gives its last commit that is not after
// this date (forever). It has none: its latest commit, with a warning.
// A 'tag' and a 'commit' are not changed by it.
export async function reg_ver_git({log, lmod, opt, date}){
  let u = T_lmod_parse(lmod);
  assert(!u.submod, 'reg: lmod with a submod: '+lmod);
  let id = u.reg+'/'+u.host+'/'+u.name;
  let ref, _ver = u.ver.slice(1);
  let is_commit = !!u.ver &&
    str.is(u.ver_type, 'final_commitish', 'final');
  if (!u.ver || _ver=='latest')
    ref = 'HEAD';
  else if (is_commit || u.ver_type=='tag')
    ref = _ver;
  else if (u.ver_type=='semver'){
    // XXX need proper semver handling: by the version table
    ref = 'v'+_ver.replace(/^.*semver:[=^~]?/, '');
  } else
    assert(0, 'invalid ver_type');
  let kind = is_commit ? 'commit' : ref=='HEAD' ? 'head' :
    semver_parse(ref.replace(/^v/, '')) ? 'tag' : undefined;
  return await reg_ver_run(id, async row=>{
    let refs = row.refs ||= O();
    let sha, c, r = refs[ref];
    if (is_commit)
      sha = ref;
    else if (r?.kind && !(opt?.refresh_tm>r.tm)){
      sha = r.sha;
      kind = r.kind;
    }
    if (sha)
      c = await reg_commit_get(id, sha);
    if (!c){
      let ver_file, reg;
      // a name that may be a branch: asked as a branch
      if (!kind && (reg_get_cdn(u).src_ver||[]).some(src=>src.branch)){
        ver_file = id+'@'+ref+'/--branch';
        reg = await reg_get({log, lfile: ver_file, opt});
        kind = reg.not_exist ? 'tag' : 'branch';
      }
      kind ||= 'unknown';
      // the commit of the ref, from the source (src_ver of reg_cdn_t)
      if (kind!='branch'){
        ver_file = id+'@'+ref+'/--ver';
        reg = await reg_get({log, lfile: ver_file, opt});
      }
      if (reg.not_exist)
        return reg;
      if (!reg.blob)
        throw 'failed git ver fetch '+ver_file+': '+reg.error;
      let v = await reg_ver_git_parse(reg);
      c = {sha: v.sha, date: v.date||0};
      await reg_commit_set(id, c.sha, c.date);
      // a stale answer (the source failed): only the commit is kept
      if (!reg.stale && !is_commit){
        refs[ref] = {sha: c.sha, tm: reg.tm||Date.now(), kind};
        await reg_ver_set(row);
      }
    }
    // the commit at the date: the latest commit is after it
    let need_at = date && c.date>date && str.is(kind, 'head', 'branch');
    if (need_at && !(reg_get_cdn(u).src_ver||[]).some(src=>src.at)){
      cwarn(id+'@'+ref+': no source of a commit at a date, '+
        'using its latest');
    } else if (need_at){
      let at = (row.at ||= O())[ref] ||= {};
      if (at[date]==null){
        let ver_file = id+'@'+ref+'/--at/'+new Date(date).toISOString();
        let reg = await reg_get({log, lfile: ver_file, opt});
        if (!reg.blob)
          throw 'failed git ver fetch '+ver_file+': '+reg.error;
        let v = await reg_ver_git_parse(reg, true);
        if (v.sha)
          await reg_commit_set(id, v.sha, v.date||0);
        // '': no commit at the date
        if (!reg.stale){
          at[date] = v.sha||'';
          await reg_ver_set(row);
        } else if (v.sha)
          c = {sha: v.sha, date: v.date||0};
      }
      if (at[date])
        c = await reg_commit_get(id, at[date]) || {sha: at[date]};
      else if (at[date]==''){
        cwarn(id+'@'+ref+': no commit at '+
          new Date(date).toISOString()+', using its latest');
      }
    }
    u.ver = '@'+c.sha;
    return {lmod: T_lmod_str(u), date: c.date||undefined, kind};
  });
}

function test_reg(){
  let t;
  t = (lpm_ver, v)=>assert_eq(v, gh_ver(lpm_ver));
  t('', '');
  t('@', '@');
  t('@1.2.3', '@1.2.3');
  t('@semver:=1.2.3', '@=1.2.3');
  0 && t('@^147a849fbc1', '@147a849fbc1'); // XXX git ^commitid
}
test_reg();

