---
name: lif-net-pages
description: Make pages of a LIF app talk to each other over lifnet, with no server - listen and connect on a topic, connect to all the pages, keep shared data in sync with Yjs. Use when a LIF app needs users to see each other (chat, shared editing, presence), or when replacing the WebSocket server of a ported app.
---

# Pages that talk to each other

LIF has no app server. Pages reach each other over lifnet: every page is
connected to its LIF server, and the servers pass the messages.

## The API

```js
import {lifnet, rg_id_get} from 'lif-kernel/lifnet';
```

| Call | Meaning |
|---|---|
| `rg_id_get()` | the id of this page in lifnet |
| `lifnet.listen(topic, ({msg, sock})=>...)` | this page serves `topic`. Called for every page that connects. `msg.params`: what the other side sent. Its return value is the answer of the connect. Returns `{close()}` |
| `await lifnet.connect(topic, params, opt)` | connect to ONE page that serves `topic`. Returns `{sock, rg, ret}` or `{error}`. `rg.id`: the id of that page |
| `await lifnet.call(topic, params)` | connect, take the answer, close |

`opt` of `connect()`: `timeout` (ms, default 3000), `rg_block: rg=>true`
to skip a page, `sock_init: sock=>...` to set the methods of the sock
before the connect.

A sock, the same on both sides:

| Call | Meaning |
|---|---|
| `sock.method(name, params=>...)` | answer calls and notifies of `name` |
| `sock.notify(name, params)` | send, no answer |
| `await sock.call(name, params)` | send, and wait for the answer. `{error}` on a failure |
| `sock.on('close', ()=>...)` | the other page closed or went away |
| `sock.close()` | |

Messages are JSON. Send binary data as base64.

## Connect to all the pages

`connect()` reaches one page. To reach all: call it again and again, and
block the pages that are already connected, until it fails:

```js
async function connect_next(){
  let known = new Set([rg_id_get()]);
  links.forEach(link=>known.add(link.rg_id));
  let {sock, rg, error} = await lifnet.connect(topic, {}, {
    rg_block: rg=>known.has(rg.id),
    sock_init: sock=>sock_init(sock),
  });
  if (error)
    return false;
  // tell who we are, and take its state
  ...
  return true;
}
```

Run this scan all the time (every 3 seconds): for a page that could not
be reached, and after the network was down. A page that joins later
connects to the others by its own scan.

Two pages that start at the same moment connect to each other twice.
Allow it: keep a set of links, and count a user as gone only when its
last link closed.

## Shared data: Yjs

With no server, no page is the owner of the data. Every page holds all of
it, and the edits are merged. [Yjs](https://github.com/yjs/yjs) does it:
an edit is an "update" (bytes), and updates can arrive in any order, and
twice.

- On a connect, both sides send their whole state:
  `Y.encodeStateAsUpdate(ydoc)`.
- After it, every local update goes to all the links:
  `ydoc.on('update', (update, origin)=>...)`. Mark local edits with an
  `origin`, and send only those.
- An update that arrives: `Y.applyUpdate(ydoc, update)`.
- **The first content** must be the very same update in all the pages, or
  every page that joins adds its own copy. Make it in a `Y.Doc` with a
  fixed `clientID`.

```json
"lif": {"dependencies": {"yjs": "^13.6.33", "lib0": "^0.2.99"}}
```

## Where it works

- Pages of the same `serve`: yes.
- Pages of two servers that are peers (`--peer`): yes.
- It was not tested on the public LIF network.

## Limits to tell the user

- Whoever knows the topic can connect: no login, no encryption of its own.
  Put a name that others cannot guess in the topic, or check who connects.
- Nothing is saved: the data is gone when the last page closes. Save it
  in the browser (IndexedDB) if it must stay.

## Example

`src/collab_lif.js` of
[colab-editor](https://github.com/lif-zone/colab-editor): shared editing
of a Quill document, with users and cursors, in about 200 lines.
