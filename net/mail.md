# LIF Mail

`mail/in` accepts SMTP on TCP port 25 and queues incoming messages in SQLite.
`mail/out` delivers directly to recipient mail servers by default. An
authenticated SMTP relay is optional. Both services listen on LIF.
The browser uses the service public key and the owner's LIF Wallet.

The mailbox belongs to a whole domain. For `office.pub.site`, the owner of
`dns/office` can read every recipient and send from any address on that
domain. Multiple recipients in the same domain share one queued delivery.
Each domain has its own queue, even if several have the same owner.

**Collecting mail removes it from the server.** Puter saves each message
through its existing local `puter.fs` before requesting deletion. The local
SDK scopes files and KV entries to the wallet owner and mail domain.
Inbox, Archive, Trash, snoozes, Sent copies and user flags live locally.
Other devices and browser origins do not sync these folders. Clearing site
data, losing the browser profile or ending a private browsing session can
erase the only copy. Use one regular browser profile and back it up.

## Run the services

Use Node 22.22 or newer. From a lif-kernel checkout, install the optional
mail dependencies and create a service key once.

```sh
npm install --no-save --package-lock=false smtp-server nodemailer github:lif-zone/lif-wallet
node net/mail_in_s.js --keygen mail.key
```

Keep the file private. Configure both services with the same key file.
Give clients only the printed public key through a trusted channel. Each
request and response is encrypted over LIF. The server and its operator
can read queued mail. Protect the SQLite files, their WAL files and backups.

Example `mail.conf` for one gateway, with paths relative to the working directory.

```json
{
  "domains": ["pub.site"],
  "root_forward": "pub-site-owner",
  "key_file": "mail.key",
  "db": "mail-in.sqlite",
  "out_db": "mail-out.sqlite",
  "hostname": "mx.example.org",
  "host": "0.0.0.0",
  "port": 25,
  "origins": ["https://mail.pub.site"],
  "kv_url": "http://127.0.0.1:8432",
  "uplink": "default",
  "tls": {"cert": "/etc/mail/fullchain.pem", "key": "/etc/mail/privkey.pem"},
  "hourly_limit": 200
}
```

* Use a trusted, synced LIF node with the KV index. If it requires an API
  key, supply it in `LIF_MAIL_KV_API_KEY`. Use loopback or HTTPS. The default
  LIF uplink without `uplink` is local port 1842. Set `"default"` to also
  connect to the public network, or supply your router's WebSocket URL.
* For local SMTP testing set `host` to `127.0.0.1`, `port` to `2525` and omit
  `tls` to disable STARTTLS. On a public receiver use a certificate for the
  MX hostname. Grant only the incoming process permission to bind port 25.
* The default outgoing quota is 200 recipients per domain per hour.

### Domain policy

Use separate `--conf` files for different incoming and outgoing policies.

| `domains` | Scope |
| --- | --- |
| `["pub.site"]` | The root and all LIF names directly under it |
| `["pub.site", "lif.net"]` | Both roots and their LIF names |
| `["office.pub.site"]` | Only this specific mailbox domain |
| `["*"]` or `"*"` | Any domain, with ownership still required for collection and sending |

The incoming SMTP server checks each envelope `RCPT TO` before accepting
the message. It rejects unsupported recipients with 550. It groups accepted
addresses by domain, regardless of the visible To and Cc headers. SMTP
acceptance does not require an existing KV registration. With `"*"`, mail
for an unmapped domain can accumulate without anyone able to collect it.

Both LIF services verify a wallet login bound to the exact domain and the
page key, the signed request and the current KV owner on every operation.
For `mail/out` the authenticated domain must match the SMTP envelope sender
(`MAIL FROM`). The message must have a single bare From address matching
that sender. The outgoing domain list does not restrict recipients.

With `"*"`, a name under a [known LIF gateway](../util.js) such as
`office.pub.site` maps to `dns/office`. To trust another gateway, include
its suffix explicitly, e.g. `"domains": ["*", "private.example"]`.
To log in directly as a gateway root or an unrelated domain, bind the
exact domain to a registered LIF name. This example assigns two domains.

```json
{"domains": ["*"], "roots": {"pub.site": "gateway-owner", "example.org": "office"}}
```

This grants the owner of `dns/office` access to `example.org` on this
service. Only configure mappings for domains you administer. A LIF wallet
signature alone cannot establish control of an unrelated Internet domain.

### Incoming root forwarding

One `root_forward` value applies to every configured root. A bare LIF name
keeps the receiving root and the address before the `@`. Mail addressed
directly to subdomains is unaffected.

```json
{
  "domains": ["pub.site", "lif.net"],
  "root_forward": "pub-site-owner"
}
```

| Recipient | Delivered to |
| --- | --- |
| `admin@pub.site` | `admin@pub-site-owner.pub.site` |
| `admin@lif.net` | `admin@pub-site-owner.lif.net` |
| `admin@office.pub.site` | `admin@office.pub.site` |

Each mailbox has its own queue. To collect the first mailbox, log in as
`admin@pub-site-owner.pub.site` with the wallet that owns `dns/pub-site-owner`.
Forwarding grants no permission to send as the root. Without forwarding,
root mail stays in the root queue and requires a `roots` owner mapping to collect.

Use `"root_forward": "domain-owner@gmail.com"` to send all root mail to
one external address. To choose a different destination per root, supply
a mapping instead.

```json
{
  "domains": ["pub.site", "lif.net"],
  "root_forward": {
    "pub.site": "pub-site-owner",
    "lif.net": "domain-owner@gmail.com"
  }
}
```

All root recipients in one SMTP transaction share one forwarded copy for
that address. The receiver uses direct SMTP or the `relay` configured in
its own file. It preserves the envelope sender and adds a Received header.
It waits for acceptance before acknowledging the incoming message.
A forwarding failure returns SMTP 451 so the sending server can retry.
A retry after partial delivery to multiple destinations can duplicate a
copy that already succeeded.

### Starting the servers

Run in separate processes.

```sh
node net/mail_in_s.js --conf mail.conf
node net/mail_out_s.js --conf mail.conf
```

## Outgoing delivery

Omit `relay` for direct SMTP. Allow outbound TCP port 25 and set `hostname`
to the public name this server should use in EHLO. No SMTP login is needed.
The service groups recipients by domain and uses [MX preference order](https://www.rfc-editor.org/rfc/rfc5321.html#section-5.1).
A domain without MX records uses its own A or AAAA records. A
[null MX](https://www.rfc-editor.org/rfc/rfc7505.html) refuses delivery.
Only public destination addresses are eligible. Nodemailer upgrades to
[STARTTLS](https://nodemailer.com/smtp) when advertised. A receiver without
STARTTLS can receive the message in plaintext.

For an authenticated relay, add this top-level field to the outgoing config.

```json
{"relay": {"host": "smtp.example.org", "port": 465, "user": "mail"}}
```

Set `LIF_MAIL_PASSWORD` in the outgoing process environment. The optional
`relay.pass_env` selects a different environment variable. Port 465 uses
implicit TLS. Other relay ports require STARTTLS. A configured relay must
verify at startup. A relay failure never triggers direct delivery.

Both modes report SMTP acceptance during the request. There is no outgoing
message queue or background retry. On partial success, retry only the
addresses reported as failed. Acceptance does not guarantee inbox placement.

## DNS

Set the MX target to a hostname whose A or AAAA records reach the receiver.
The existing lif-gateway `--conf` accepts this fragment for the root and
all subdomains together. Replace the example target and keep existing
gateway IP and domain settings.

```json
{"domain": "pub.site", "dns": {"all": {"mx": "mx.example.org"}}}
```

Use `dns.sub.mx` to preserve existing root MX routing. A top-level `mx`
overrides the root setting. The gateway's wildcard affects other subdomains
too. The receiver rejects domains outside its allowlist. Verify the coverage
and test SMTP before switching DNS.

## Browser

In `puter-apps/src/email`, Vite needs the optional mail peers installed.
Use a lif-kernel revision containing the `./mail` export. Link the
[local Puter checkout](https://github.com/lif-zone/puter) for its browser
storage module. The LIF launcher already provides this SDK.

```sh
npm install --no-save --package-lock=false github:lif-zone/lif-kernel github:lif-zone/lif-wallet
ln -s "$HOME/puter" node_modules/puter.com
npm run dev
```

For development add the exact Vite origin (e.g. `http://email.puter.localhost:5173`)
to `origins` in both configs. Open `/?mail=lif` or choose **LIF Mail** in the
app. On LIF, publish the updated kernel and Puter Apps and open
[Mail](https://mail.pub.site/?mail=lif). You can prefill the public key
in the webapp's `lif.args.mailKey`. Enter your full email address.
For `me@my-domain.pub.site`, LIF Wallet verifies the name `my-domain`.
The part before `@` is your choice. For a gateway root, select **Use a
different LIF name** and enter the name assigned by the operator.

## Client API

Import `lif-kernel/mail` under either loader. `mail_login({address, server})`
redirects to the wallet. `await mail_resume()` returns the client after approval.

* `await client.list(after)` returns `{items, cursor}` in delivery order, up
  to 100 at a time. Omit `after` initially and pass the returned cursor for
  the next page until it is null. Each item has `seq`, `id`, `received`
  (Unix milliseconds), `size` (bytes) and `read` (0 or 1).
* `await client.read(id)` returns `{sender, recipients, raw}` with the SMTP
  envelope and original MIME bytes as a Uint8Array. It marks the delivery
  as read. It remains available for retry until deleted, even if storage
  failed after download. Puter tracks whether the user opened the mail separately.
* `await client.delete(id)` removes a downloaded delivery. Puter waits for
  the local transaction to commit first. A lost response can cause a retry.
  The browser identifies a retry by the service public key and opaque
  delivery ID. Puter generates its own UUIDv7 filename locally.
* `await client.send(raw, recipients)` takes a CRLF MIME message with a single
  bare From address matching the chosen sender. The service returns accepted
  and rejected recipients. The outgoing service stores quota counts only,
  apart from replay protection.

Wallet approval delegates to a tab key for 24 hours. Each request has a
timestamp, nonce and signature. Both services check the current KV owner
before each operation and deny access when the lookup fails. A transfer
gives the new owner access to deliveries still in the queue. Downloaded
mail stays in the previous owner's browser. Signing out clears the session
key and leaves local mail intact.

This is an initial service. Plan for storage monitoring and retention,
spam filtering, rate limiting at the SMTP edge, backups and sender
authentication before accepting public traffic.
