---
name: lif-cdn
description: How lif-kernel fetches packages from cdns (jsdelivr, esm.sh, unpkg, npm, GitHub, GitLab) in reg.js - the cdn table, the terms for failures, how to check a cdn with curl, how to add or turn off a cdn. Use when a package or a file fails to fetch, a cdn is slow or blocks, or when changing reg.js.
---

# The cdns of lif-kernel

`reg.js` fetches every file of every package. It runs in the service
worker. The table `reg_cdn_t` at its top lists, per registry (`npm`, `git`
by host, ...), who to ask.

## Terms

Use these words, in answers and in comments:

- **cdn**: one entry of a list of `reg_cdn_t`. Also a registry or an API
  (registry.npmjs.com, api.github.com).
- **lfile**: the name of a file in LIF: `npm/react@18.3.1/index.js`,
  `git/github.com/user/repo@main/file.js`. Its url in a page:
  `/.lif/<lfile>`.
- **lmod**: the package part: `npm/react@18.3.1`.
- **perm**: an lfile with a full version. Its content never changes.
- **filelist**: the list of the files of a version of a package.

## The table

| List | What it gives |
|---|---|
| `src` | the files |
| `src_ver` | the versions of a package (npm: with their dates) |
| `src_files` | the filelist of a version |
| `src_ping` | a small file that always exists: tells if a cdn is up |

The cdns of a list are asked in their order, until one answers. Fields of
a cdn:

| Field | Meaning |
|---|---|
| `name` | for the log |
| `url: u=>...` | the url of the parsed lfile `u` (`u.name`, `u.ver`, `u.path`) |
| `x_url` | the cdn is turned off: no `url`, so it is not asked and not pinged. Turn on: rename to `url` |
| `no_cors_fail: true` | its failures come without cors headers: `fetch()` throws, the status is not known |
| `semver: true` | npm: `package.json` with a range in place of the version gives the `package.json` of the version that the cdn chose |
| `file_blocked: path=>` | paths that the cdn never serves (dot files, some extensions) |
| `file_body_blocked: text=>` | a 404 whose text says "not served", not "does not exist" |
| `mod_body_blocked: text=>` | a 403 whose text says that the whole package is blocked |

Above every `url` there are sample urls with their status, as comments.
They are the proof of how the cdn behaves. Keep them true.

## The answers

`reg_get()` returns one of:

| Answer | Meaning | Next |
|---|---|---|
| `blob` | the content | done |
| `not_exist` | the file does not exist | done |
| err, `fail: 'file_blocked'` | this cdn does not serve this file | the next cdn |
| err, `fail: 'mod_blocked'` | this cdn does not serve this package. Remembered | the next cdn |
| err, `fail: 'cdn_fail'` | the cdn is down or limits (403 429 5xx, or no ping). It is marked | the next cdn |
| err, `fail: 'failed'` | cannot be told | the next cdn |

A block is only what was detected: a rule of the table, or a 404 of a file
that the filelist has. The full table is the comment above `reg_get()`.

For npm the order is: `package.json` of the version (it tests if the
version exists: no cdn blocks it), then the filelist, then the files.

## Fast semver

The version of a range of an npm package (`react@^18.2.0`) is found in one
of two ways:

- **The version list** (default): the list of the package is fetched from
  `src_ver`, and `npm_ver_lookup()` chooses the highest version in the
  range. The list is big (react: 1.4MB).
- **Fast semver** (`enable_fast_semver = 1` in `kernel.js`):
  `reg_ver_npm_semver()` asks a cdn with `semver: true` for `package.json`
  with the range in place of the version. The cdn chooses the version: it
  is read from `version` of the answer. One small request, and the
  `package.json` is kept for the request that comes next.

Fast semver is not used for the webapp itself, and not with
`dep_at_publish` (a cdn does not choose by a date). It falls back to the
version list when the cdn has no answer: a 404, an answer that is not in
the range (a tag of npm: `next`), all the cdns failed.

Differences: the answer may be a little stale, and no version gives the
`latest` tag of npm, not the highest version.

The answer is kept in the `reg_ver` row of the package (`semver: {range:
{ver, tm}}`), and is asked again after `/.lif/kernel/ver_refresh`, as the
version list is.

## Check a cdn by hand

```
curl -s -m 5 -o /dev/null -D - -H 'Origin: http://localhost' URL
```

Read:

- the status.
- `access-control-allow-origin`: missing on a failure means "no cors":
  in the browser `fetch()` throws.
- `location`: a redirect. `reg.js` takes a redirect of a file as a block
  (not of `package.json` by a range: see fast semver).
- `cache-control`: how long the browser keeps the answer.

Rules:

- `-m 5`: stop every check after 5 seconds. A cdn that needs 3 seconds for
  a 70KB file on a fast connection is a broken cdn. Do not wait to see how
  it ends.
- Check the cases that matter: a file that exists, one that does not, a
  package that does not exist, a dot file, a big file.
- One day of checks is not "how the cdn behaves". Write the date.
- Put no personal detail in a request.

## Known behaviour

- **jsdelivr**, a GitHub repository over 50MB: the filelist is a 403
  "Package size exceeded", and sometimes also a file.
- **esm.sh**: does not serve dot files and dot directories.
- **unpkg**: failures come without cors.
- **statically.io**: turned off (`x_url`) on 16 Dec 2026: 1.3KB/s.
- **A version range** (`react@^18.2.0/package.json`, checked 18 Dec 2026):
  esm.sh and unpkg answer with a 302 to the version, jsdelivr answers
  directly. The browser keeps the answer 60 seconds (unpkg), 10 minutes
  (esm.sh), 7 days (jsdelivr). A range with no version: 404.
  registry.npmjs.com gives an error for a range.
- **registry.npmjs.com**: the version list has the whole `package.json` of
  every version. react: 1.4MB, 3049 versions.

## Change reg.js

- Add a cdn: an entry with `name` and `url`, and the sample urls with
  their status above it. Add the flags that its failures need.
- Test `reg_get()` in node with a fake `fetch()` that plays the cdn: every
  case of the table above. Then one load in a browser.
- Run the self-tests: `node --input-type=module -e "await
  import('./kernel.js')"`.
