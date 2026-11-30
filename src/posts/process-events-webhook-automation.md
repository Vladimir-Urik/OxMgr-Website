---
title: "Send Process Crash Events to n8n, Home Assistant or Your Own API with Webhooks"
description: Send process crash webhooks from oxmgr to n8n, Home Assistant or your own API. The exact JSON payload, bearer token headers, and Express and FastAPI receivers.
date: 2026-12-30
tags: [webhooks, automation, n8n, home-assistant, monitoring, oxmgr]
keywords: [process crash webhook, webhook on process crash, n8n webhook trigger, home assistant webhook automation, webhook bearer token authentication, express webhook receiver, fastapi webhook endpoint, server crash notification automation]
author: Oxmgr Team
---

# Send Process Crash Events to n8n, Home Assistant or Your Own API

Chat alerts are the obvious place for crash notifications, and oxmgr already sends them to Slack, Discord, Telegram and ntfy. Sometimes you want something else to happen when a process crashes: open a ticket, flash a light, write the event to a database, or start an n8n workflow that collects diagnostics. A process crash webhook is the general answer. oxmgr posts a JSON document to any URL you give it, and whatever sits behind that URL decides what to do. This guide covers the webhook channel, the exact payload, authenticating it with a bearer token, and three receivers: n8n, Home Assistant and a small Express or FastAPI service.

If you only need messages in Slack or Discord, [crash alerts for Slack and Discord](/blog/crash-alerts-slack-discord) is the shorter path.

## The Webhook Channel

Notifications are configured in `notify.toml` in the oxmgr home directory (`~/.local/share/oxmgr` on Linux, `~/Library/Application Support/oxmgr` on macOS, `%LOCALAPPDATA%\oxmgr` on Windows, or `$OXMGR_HOME` if you set it). A webhook channel needs a name, `type = "webhook"` and a URL:

```toml
host = "prod-eu-1"
dashboard_url = "https://oxmgr.example.com"

[[channel]]
name = "automation"
type = "webhook"
url = "https://n8n.example.com/webhook/oxmgr-events"
headers = { "Authorization" = "Bearer 3f9c2a7e5d4b41a8" }
events = ["crashed", "errored", "unhealthy", "recovered", "job_failed"]
processes = ["api-*", "*-worker"]
```

- `headers` adds HTTP headers to every request. Use it for a bearer token or a shared secret.
- `events` chooses which events the channel receives. Without it you get the defaults: `crashed`, `errored`, `unhealthy` and `job_failed`. The optional ones are `recovered`, `restarting` and `job_succeeded`.
- `processes` limits the channel to matching process names, with `*` as a wildcard.
- `host` names the machine in the payload (it defaults to `OXMGR_DASHBOARD_LABEL`, then the host name), and `dashboard_url` is included as a link.

The daemon re-reads the file when it changes, so no restart is needed. Keep it private, since it holds tokens:

```bash
chmod 600 ~/.local/share/oxmgr/notify.toml
oxmgr notify list
oxmgr notify test --channel automation --event crashed
```

`oxmgr notify test` sends a sample message, which is exactly what you need while building the receiving side.

### What each event means

| `event` | Sent when |
| --- | --- |
| `crashed` | a process exited unexpectedly and will not be restarted |
| `errored` | a process hit its crash-loop limit or failed to restart |
| `unhealthy` | a health check started failing (once, until it recovers) |
| `recovered` | a failing health check passes again |
| `restarting` | oxmgr is about to restart a process after an exit |
| `job_failed` | a run of a scheduled job failed |
| `job_succeeded` | a run of a scheduled job finished successfully |

Repeated messages about the same process and event are held back for `cooldown_secs` (60 by default), so a crash loop does not flood your endpoint.

## The Webhook Payload

oxmgr sends a `POST` with `Content-Type: application/json` and a `User-Agent` of `oxmgr/<version>`. The body looks like this:

```json
{
  "source": "oxmgr",
  "version": "0.7.0",
  "event": "crashed",
  "title": "api-gateway crashed",
  "host": "prod-eu-1",
  "at": 1796061885,
  "process": {
    "id": 7,
    "name": "api-gateway",
    "namespace": "prod",
    "command": "node dist/server.js",
    "cwd": "/srv/api"
  },
  "facts": {
    "Exit code": "1",
    "Uptime": "3h 12m",
    "Restarts": "2",
    "Namespace": "prod"
  },
  "stderr_tail": ["Error: connect ECONNREFUSED 10.0.0.12:5432"],
  "dashboard_url": "https://oxmgr.example.com"
}
```

Field notes for writing a receiver:

- `event` is the machine-readable key from the table above. Branch on this, not on `title`.
- `at` is a Unix timestamp in seconds.
- `facts` is a flat map of human-readable labels to string values. For processes it carries things like exit code, signal, uptime, restart count and namespace; for scheduled jobs it carries duration, trigger and next run. Treat the keys as display data and do not depend on a specific key being present.
- `stderr_tail` is a list of the last lines the process wrote to stderr: the stack trace, panic or traceback.
- `dashboard_url` is `null` when you did not set it.

Delivery is fire and forget. Each request has a 10 second timeout, a failed delivery is logged by the daemon (`notification to <channel> failed: ...`) and is **not retried**. Your receiver should answer quickly with a 2xx status and do slow work afterwards.

## Verifying the Request on the Receiving Side

oxmgr does not sign payloads. Authentication is whatever you put in `headers`, so the receiver should:

1. Compare the `Authorization` header (or your custom header) with the expected value using a constant-time comparison.
2. Check `source` equals `oxmgr` as a cheap sanity check.
3. Serve the endpoint over HTTPS so the token is not sent in clear text across the internet.

Generate a long random token rather than inventing one:

```bash
openssl rand -hex 32
```

## Receiver 1: n8n

n8n is a good fit when the reaction is a workflow: post to several places, create an issue, query a database, wait and check again. The setup in general terms:

1. Create a workflow and add a **Webhook** trigger node. Set the HTTP method to `POST` and give it a path such as `oxmgr-events`.
2. Set **Authentication** to **Header Auth** and create a credential with name `Authorization` and value `Bearer <your token>`. n8n then rejects requests without the matching header.
3. Copy the URL. n8n shows a test URL (containing `/webhook-test/`) that only works while you are listening in the editor, and a production URL (containing `/webhook/`) that works once the workflow is active. Put the production URL in `notify.toml`.
4. Add an **IF** or **Switch** node on the event field. The webhook node puts the request body under `body`, so the expression is `$json.body.event` inside n8n's expression brackets.
5. Branch: `crashed` and `errored` open an issue in your tracker, `job_failed` emails the owner of the job, `recovered` closes the issue.

While building it, click "Listen for test event" in n8n, temporarily point the channel at the test URL and run `oxmgr notify test --channel automation`. You get a real sample payload to map fields against.

## Receiver 2: Home Assistant

Home Assistant can trigger automations from webhooks, which makes a physical crash alert easy: turn a lamp red, or send a notification through the Home Assistant mobile app. Add an automation in YAML:

```yaml
alias: oxmgr process crashed
triggers:
  - trigger: webhook
    webhook_id: oxmgr-7d1f6c0b9a2e4f13
    allowed_methods:
      - POST
    local_only: true
conditions:
  - condition: template
    value_template: "{{ trigger.json.event in ['crashed', 'errored'] }}"
actions:
  - action: notify.mobile_app_my_phone
    data:
      title: "{{ trigger.json.title }}"
      message: "{{ trigger.json.host }}: {{ trigger.json.stderr_tail | last | default('no stderr') }}"
  - action: light.turn_on
    target:
      entity_id: light.desk_lamp
    data:
      color_name: red
mode: queued
```

Older Home Assistant versions use `trigger:`, `platform: webhook` and `service:` instead of `triggers:`, `trigger: webhook` and `action:`; the UI editor writes the right form for your version.

The URL for `notify.toml` is your Home Assistant address plus `/api/webhook/<webhook_id>`:

```toml
[[channel]]
name = "home"
type = "webhook"
url = "http://homeassistant.local:8123/api/webhook/oxmgr-7d1f6c0b9a2e4f13"
events = ["crashed", "errored", "recovered"]
```

Two things to know. Home Assistant webhooks do not check an `Authorization` header: the webhook ID is the secret, so make it long and random. And `local_only: true` (the default) accepts requests only from your local network, which is right when oxmgr runs on a machine at home. For a VPS sending to Home Assistant, you would need `local_only: false` and external access, which exposes the webhook to anyone who learns the ID.

## Receiver 3: Your Own API

When you want to store events, a tiny service is enough. Both examples check the bearer token in constant time and append each event to an SQLite table.

### Express

```javascript
// receiver.js
import express from "express";
import crypto from "node:crypto";
import Database from "better-sqlite3";

const TOKEN = process.env.OXMGR_WEBHOOK_TOKEN;
const db = new Database("events.db");
db.exec(`CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY,
  at INTEGER, host TEXT, event TEXT, process TEXT, payload TEXT
)`);
const insert = db.prepare(
  "INSERT INTO events (at, host, event, process, payload) VALUES (?, ?, ?, ?, ?)"
);

function authorized(header = "") {
  const expected = Buffer.from(`Bearer ${TOKEN}`);
  const given = Buffer.from(header);
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

const app = express();
app.use(express.json({ limit: "256kb" }));

app.post("/hooks/oxmgr", (req, res) => {
  if (!authorized(req.get("authorization"))) return res.sendStatus(401);
  const body = req.body;
  if (body?.source !== "oxmgr") return res.sendStatus(400);

  insert.run(body.at, body.host, body.event, body.process?.name, JSON.stringify(body));
  res.sendStatus(204);
});

app.listen(4100, "127.0.0.1");
```

### FastAPI

```python
# receiver.py
import json
import os
import secrets
import sqlite3

from fastapi import FastAPI, Header, HTTPException, Request

TOKEN = os.environ["OXMGR_WEBHOOK_TOKEN"]
db = sqlite3.connect("events.db", check_same_thread=False)
db.execute(
    "CREATE TABLE IF NOT EXISTS events ("
    "id INTEGER PRIMARY KEY, at INTEGER, host TEXT, event TEXT, process TEXT, payload TEXT)"
)

app = FastAPI()


@app.post("/hooks/oxmgr", status_code=204)
async def oxmgr_hook(request: Request, authorization: str = Header(default="")):
    if not secrets.compare_digest(authorization, f"Bearer {TOKEN}"):
        raise HTTPException(status_code=401)
    body = await request.json()
    if body.get("source") != "oxmgr":
        raise HTTPException(status_code=400)
    db.execute(
        "INSERT INTO events (at, host, event, process, payload) VALUES (?, ?, ?, ?, ?)",
        (body["at"], body["host"], body["event"],
         (body.get("process") or {}).get("name"), json.dumps(body)),
    )
    db.commit()
```

Run it with `uvicorn receiver:app --host 127.0.0.1 --port 4100`, and test it before pointing oxmgr at it:

```bash
curl -i -X POST http://127.0.0.1:4100/hooks/oxmgr \
  -H "Authorization: Bearer $OXMGR_WEBHOOK_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"source":"oxmgr","event":"crashed","host":"test","at":1796061885,"process":{"name":"api"}}'
```

Then `sqlite3 events.db "select at, host, event, process from events order by id desc limit 10"` gives you a crash history you can query.

### Where to run the receiver

Run the receiver on a different machine from the processes it watches, or at least accept that it cannot report its own crash. If it runs under the same oxmgr daemon, it will be restarted like any other service, but the notification about its own crash has nowhere to go. A second channel to ntfy or Slack covers that gap. For SQLite as the store, see [SQLite in production for small apps](/blog/sqlite-in-production-small-apps).

## The Low-Level Alternative: the Event Socket

Webhooks carry the notification events listed above, filtered and rate-limited. If you need every lifecycle change, log line or health transition, as it happens, oxmgr also has an event bus on a Unix socket (Linux and macOS). The CLI streams it as NDJSON:

```bash
oxmgr events --json
oxmgr events -f "process:*" -f "health:*" --json
oxmgr events -p api --json | jq -c 'select(.event == "process:crashed")'
```

That is the better route for a local agent that forwards events into your own system, without HTTP in between. The event names and protocol are covered in [the oxmgr event bus](/blog/process-manager-event-bus), and the full command list is in the [CLI reference](/docs/cli-reference).

Choose the webhook when the receiver is remote, when you want oxmgr to do the filtering and cooldowns, and when a missed message is acceptable. Choose the socket when you need the full stream on the same machine.

## FAQ

### How do I get a webhook when a process crashes?

Add a channel with `type = "webhook"` and your URL to `notify.toml` in the oxmgr home directory. By default it receives `crashed`, `errored`, `unhealthy` and `job_failed` events as a JSON `POST`. Run `oxmgr notify test --channel <name>` to send a sample.

### How do I secure a webhook endpoint?

Use HTTPS, send a long random token in a header (`headers = { "Authorization" = "Bearer ..." }` in oxmgr), and compare it on the receiver with a constant-time function such as `crypto.timingSafeEqual` or `secrets.compare_digest`. Reject requests without it before parsing anything else.

### How do I trigger a Home Assistant automation from a webhook?

Create an automation with a webhook trigger and a random `webhook_id`, then send a `POST` to `/api/webhook/<webhook_id>` on your Home Assistant instance. The JSON body is available in templates as `trigger.json`.

### Does oxmgr retry failed webhook deliveries?

No. Each delivery has a 10 second timeout, and a failure is logged by the daemon and not retried. Keep the receiver fast and available, or use the event socket with `oxmgr events --json` when you need every event.
