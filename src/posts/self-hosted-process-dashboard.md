---
title: "A Self-Hosted Web Dashboard for Your Processes (No PM2 Plus, No SaaS)"
description: "Run a self-hosted process dashboard on your own server: live CPU and memory, logs, history, job runs and alerts from the Oxmgr daemon, with no PM2 Plus account."
date: 2026-12-03
tags: [oxmgr, dashboard, monitoring, self-hosting, pm2]
keywords: [self hosted process dashboard, pm2 plus alternative, keymetrics alternative, pm2 web dashboard, process manager web ui, self hosted process monitoring, node process dashboard, oxmgr dashboard]
author: Oxmgr Team
---

# A Self-Hosted Web Dashboard for Your Processes

Most people who run Node.js, Python or Go services on a VPS eventually want the same thing: a **self-hosted process dashboard** they can open in a browser to see what is running, what crashed, and what the logs say, without SSHing in. With PM2 the usual answer is PM2 Plus (formerly Keymetrics), a hosted service. With Oxmgr the dashboard is built into the daemon you already run. There is nothing extra to install, no account to create, and no data leaving the machine.

This post covers how to turn it on, how to expose it safely, and what you get in it as of Oxmgr 0.7.0.

## What "built into the daemon" means

The Oxmgr daemon already has a small HTTP API for git pull webhooks and Prometheus `/metrics`. The web dashboard is a React app embedded in the daemon binary and served from that same HTTP address. The browser talks to the daemon over an authenticated WebSocket, so CPU, memory, status changes and log lines arrive live instead of on a page refresh.

Because it is part of the daemon:

- There is no separate agent, collector or database to run.
- It works offline and on air-gapped hosts. Pages load nothing from other hosts.
- It sees exactly what `oxmgr list` sees, including namespaces, health checks and scheduled jobs.

The trade-off is also clear: one dashboard shows one daemon, which means one machine. More on that in the comparison below.

## How to enable the self-hosted dashboard

The dashboard and its `/api/*` routes are **off by default**. Start the daemon with `OXMGR_DASHBOARD=1`:

```bash
OXMGR_DASHBOARD=1 oxmgr daemon run
```

Then open it from the same machine:

```bash
oxmgr ui web            # checks the daemon and opens the browser
oxmgr ui web --no-open  # only print the URL
```

`oxmgr ui web` checks that the daemon actually serves the dashboard before it opens anything, so if you forgot the environment variable you find out right away. The `/metrics` and `/pull/*` routes are not affected by this switch.

By default the HTTP API listens on a high port on `127.0.0.1`, so the dashboard is only reachable from the machine itself. On a laptop or a dev box that is all you need. On a server, the simplest safe way to look at it is an SSH tunnel to that loopback port, which needs no extra configuration on the daemon.

### Running it as a service

If you installed Oxmgr as a system service (see [running Node.js on server startup](/blog/run-nodejs-on-server-startup) and the [system services docs](/docs/system-services)), set `OXMGR_DASHBOARD=1` in the service's environment rather than in your shell. The same goes for the credentials below: the Oxmgr docs recommend keeping the password in the service manager's environment file with restricted permissions, not in shell history or a world-readable file.

## Exposing the dashboard beyond localhost

To reach the dashboard from another machine, bind the HTTP API to a non-loopback address with `OXMGR_API_ADDR`. As soon as you do that, credentials are **required**. Without them the dashboard answers `403`.

```bash
export OXMGR_DASHBOARD=1
export OXMGR_API_ADDR="0.0.0.0:8080"
export OXMGR_DASHBOARD_USER="admin"
export OXMGR_DASHBOARD_PASS="use-a-long-random-password"
oxmgr daemon run
```

Since 0.7.0 the password is always compared as plain text, in constant time. The older `{SHA256}` and `{SHA512}` hash formats are no longer accepted.

With credentials set, the dashboard shows its own sign-in screen. Here is what the daemon does on the security side, according to the docs:

- A successful sign-in sets an `HttpOnly`, `SameSite=Strict` session cookie valid for 12 hours. Signing out revokes it and closes its live connection.
- Five failed sign-ins within a minute lock the login for 30 seconds.
- Without credentials, the dashboard only answers on a loopback listener and only to requests whose `Host` is `localhost`, `127.0.0.1` or `[::1]`, which protects against DNS rebinding.
- Actions require a CSRF header and a same-origin request. The WebSocket upgrade requires a same-origin `Origin`.
- Pages are served with `X-Frame-Options: DENY` and a Content-Security-Policy without inline scripts.
- At most 32 live connections are served at once.

The daemon speaks plain HTTP. If the dashboard is reachable over the internet, put a TLS reverse proxy in front of it. The proxy must pass the original `Host` header and WebSocket upgrades through, and set `X-Forwarded-Proto: https` so the session cookie is marked `Secure`. Our [Nginx and SSL setup guide](/blog/nodejs-vps-setup-nginx-ssl) covers the proxy side.

### Labelling environments

If you run a dashboard on both staging and production, give each one a label in the header so you never restart the wrong thing:

```bash
export OXMGR_DASHBOARD_LABEL="PRODUCTION"
export OXMGR_DASHBOARD_LABEL_COLOR="#ef4444"
```

`OXMGR_DASHBOARD_INTERVAL_MS` controls how often the process list is pushed over the WebSocket (default 2000 ms, clamped to 200 to 10000).

## What the dashboard shows

### Overview and process table

The top of the page is an overview with running and issue counts and live CPU and memory sparklines. Below it, the process table is **grouped by namespace**, with status filters and a search box (press `/` to jump into it). Crashed processes show their last error, the stderr tail, inline in the table, so you often know why something died before you click on it.

### Live logs with colours and JSON

Clicking a process opens a drawer with live logs (stdout and stderr, with a filter and follow mode) and the process details. Since 0.7.0 the log viewer:

- renders ANSI colours, including 256 colours, truecolor and bold, so your coloured `INFO` and `ERROR` lines look the way they do in a terminal,
- pretty-prints JSON log lines with coloured keys and values; the global Pretty JSON switch is off by default so pino, winston or structlog output stays one line per entry, and you click a line to expand it,
- has Wrap, Follow, Timestamps and Pretty JSON controls that are remembered in the browser,
- filters on the text shown on screen, not on the raw line with colour codes.

The drawer has a fullscreen mode (Esc leaves it), a stats toggle and a resize handle that remembers its width. The dashboard also works at phone width.

### History tab

Every process now has a **History** tab: a timeline of starts, stops, crashes with their stderr tail, restarts, health changes and job runs. The daemon stores these events in `history.jsonl` in the Oxmgr home directory, 200 per process, so the timeline survives a page reload and a daemon restart. The Recent events list on the main page is loaded from the same history.

This is the part that most changes how you debug. Instead of asking "when did this start flapping?" and grepping logs, you open the timeline and see the sequence.

### Scheduled jobs and their runs

Oxmgr 0.7.0 added [scheduled jobs](/docs/scheduled-jobs): commands started on a cron schedule that run to completion. In the dashboard they show their `scheduled` status and next run time. Their History tab adds the schedule, the next run, the success rate and a chart of the last runs, so a backup that has failed three nights in a row is visible at a glance.

### Alerts bell and desktop notifications

A bell in the top bar counts unread crashes, failed jobs and failing health checks. It opens a list that leads to each process's history. It can also raise **browser desktop notifications** for new alerts, which your browser asks you to allow the first time. If you keep the dashboard pinned in a tab, this is alerting with zero configuration. For alerts that reach you when the tab is closed, use the daemon's own [Slack, Discord and Telegram notifications](/docs/notifications).

### Actions with confirmation

Stop, restart, reload and restart-all are available from the dashboard, each with a confirmation step, so a stray click does not take production down. Oxmgr supports readiness-aware reloads based on [health checks](/docs/health-checks), which is worth setting up before you start reloading from a browser.

## The API behind it

Everything the dashboard does goes through `/api/*` routes, which you can call from scripts with Basic Auth instead of a cookie. Actions need the CSRF header:

```bash
curl -u admin:secret -H 'X-Oxmgr-Request: 1' \
  -X POST http://127.0.0.1:8080/api/processes/web/restart
```

Useful read endpoints include `/api/processes`, `/api/processes/web/logs?stream=stderr&lines=200` and, since 0.7.0, `/api/history`. Secrets are redacted from the process list.

## Oxmgr dashboard vs PM2 Plus (Keymetrics)

PM2 Plus is a hosted monitoring product from the PM2 team. Your PM2 instances connect out to it, and you view them in a web app run by Keymetrics. Check their site for current plans and prices; we will not guess at them here.

An honest comparison:

| | Oxmgr web dashboard | PM2 Plus |
|---|---|---|
| Where it runs | Inside the Oxmgr daemon on your server | Hosted service |
| Account needed | No | Yes |
| Data leaves the machine | No | Yes, metrics are sent to the service |
| Multiple servers in one view | No, one dashboard per daemon | Yes, that is its main strength |
| Live logs, restart, reload | Yes | Yes |
| Cost | Free, part of Oxmgr | See the PM2 Plus pricing page |

Where PM2 Plus wins: a single place to look at many servers, and nothing to expose or proxy yourself. If you run a fleet and want one pane of glass, that matters.

Where the built-in dashboard wins: there is no third party in the loop, it works on hosts without outbound internet, there is nothing to sign up for, and it is the same binary that runs your processes. For one to a few servers, opening a tab per server is a small price.

If you want fleet-wide charts, Oxmgr's `/metrics` endpoint plugs into Prometheus and Grafana. We walk through that in [Prometheus and Grafana process metrics](/blog/prometheus-grafana-process-metrics). If you are moving over from PM2, the [PM2 migration guide](/docs/pm2-migration) covers importing your ecosystem file.

## FAQ

### Is there a free alternative to PM2 Plus?

Oxmgr's web dashboard is free and self-hosted. It shows live CPU and memory, logs, process history, scheduled job runs and alerts for the processes on one machine. It does not aggregate several servers into one view.

### How do I enable the Oxmgr web dashboard?

Start the daemon with `OXMGR_DASHBOARD=1 oxmgr daemon run`, then run `oxmgr ui web`. It is off by default and listens on loopback unless you set `OXMGR_API_ADDR`.

### Is it safe to expose the dashboard to the internet?

It requires `OXMGR_DASHBOARD_USER` and `OXMGR_DASHBOARD_PASS` on non-loopback addresses and has login throttling, CSRF protection and strict cookies. The daemon speaks plain HTTP, so put a TLS reverse proxy in front of it.

### Can I see logs and restart processes from my phone?

Yes. The dashboard works at phone width, and the process drawer has a compact layout on small screens.
