---
title: "Oxmgr 0.7.0: Scheduled Jobs, Crash Notifications, Process History and an Authenticated Daemon"
description: "Oxmgr 0.7.0 adds scheduled jobs with run history, crash notifications for Slack, Discord and Telegram, a process history timeline and an authenticated daemon."
date: 2026-11-30
tags: [announcement, oxmgr, release, scheduled-jobs, notifications, security]
keywords: [oxmgr 0.7.0, oxmgr release, oxmgr changelog, oxmgr scheduled jobs, oxmgr notifications, process manager crash alerts, process manager cron jobs, oxmgr upgrade]
author: Oxmgr Team
---

# Oxmgr 0.7.0: Scheduled Jobs, Crash Notifications and Process History

Oxmgr **0.7.0** is the release where the process manager stops being only a supervisor for long-running services. It now runs **scheduled jobs** with a run history, sends **crash notifications** to Slack, Discord, Telegram, ntfy and plain webhooks, keeps a **process history** that survives a daemon restart, and puts an **alerts bell** in the web dashboard. Under the hood, the CLI and the daemon now **authenticate each other**, which closes a real local attack path.

There are two breaking changes, both small, and one step you have to take after upgrading. They are covered in the upgrade section at the end of this post.

## Scheduled jobs

Until now, a backup script or a nightly report lived in crontab, next to Oxmgr but outside of it. In 0.7.0 you can hand it to Oxmgr:

```bash
oxmgr start "./scripts/backup.sh" --name nightly-backup --schedule "0 3 * * *"
```

Or in an oxfile:

```toml
[[apps]]
name = "nightly-backup"
command = "./scripts/backup.sh"
cwd = "/srv/app"
schedule = "0 3 * * *"    # every day at 03:00 UTC
```

A scheduled job is not kept running. It starts at each occurrence of the cron expression and runs to completion. What you get on top of plain cron:

- Jobs have their own `scheduled` status, and the next run time shows up in `oxmgr list`, `oxmgr status` and the dashboard.
- The last **20 runs** are kept with start time, duration, exit code, signal, and whether the schedule or a person started the run.
- A failed run is reported (see notifications below), and the next occurrence runs as usual.
- If a run is still going when the next one comes due, that occurrence is **skipped**, so a slow backup never overlaps with itself.
- `oxmgr restart <job>` runs the job now. `oxmgr stop <job>` pauses the schedule until the next `restart`.

A scheduled job cannot also use `cron_restart`, watch mode or cluster mode. If you were using `cron_restart` to restart a service on a timer, that still works and is a different thing: it restarts a process that is meant to keep running. We wrote a longer piece on that distinction in [Cron Jobs vs Process Managers](/blog/cron-jobs-vs-process-managers).

### Five-field cron expressions

Both `cron_restart` and `schedule` now accept the standard **five-field** cron format as well as the six-field format with a leading seconds field. `"0 3 * * *"` and `"0 0 3 * * *"` mean the same thing.

## Notifications for Slack, Discord, Telegram, ntfy and webhooks

Crashes, a process that gave up restarting, failing health checks and failed jobs can now be sent straight from the daemon. Configuration lives in `notify.toml` in the Oxmgr home directory:

```toml
[[channel]]
name = "ops"
type = "slack"
url = "https://hooks.slack.com/services/T000/B000/XXXX"

[[channel]]
name = "dev"
type = "discord"
url = "https://discord.com/api/webhooks/000/XXXX"
events = ["crashed", "errored", "job_failed", "job_succeeded"]
processes = ["api-*", "*-worker"]
```

Each channel can filter by `events` and by `processes` (with `*` wildcards). Slack and Discord messages are colour coded and carry the exit code, signal, uptime, restart count and the last stderr lines. ntfy messages set a title, priority and tags, so a phone can ring loudly for crashes and stay quiet for the rest.

Some details that keep it from turning into noise:

- Repeated alerts about the same process are held back for `cooldown_secs` (60 by default).
- A health check that keeps failing alerts **once** until it recovers.
- The file is re-read when it changes, without a daemon restart.

Two new commands help you check the setup:

```bash
oxmgr notify list
oxmgr notify test
oxmgr notify test --channel dev --event job_failed
```

If you built the Node.js forwarder from our earlier post on [crash alerts for Slack and Discord](/blog/crash-alerts-slack-discord), this replaces it. A full walkthrough with Slack, Discord and Telegram setup is in [Built-in Crash Alerts for Slack, Discord and Telegram](/docs/notifications).

## Process history

The daemon now keeps the lifecycle events of every process (starts, stops, crashes with their stderr tail, restarts, health changes, job runs) in `history.jsonl` in the Oxmgr home directory, 200 events per process. Because it is on disk, the history survives a page reload and a daemon restart.

In the dashboard, the process drawer has a new **History** tab with a timeline. For a scheduled job it also shows the schedule, the next run, the success rate and a chart of the last runs. The dashboard's Recent events list is now loaded from the same history, and a new `GET /api/history` endpoint serves it to your own tools.

## Alerts in the dashboard

A bell in the dashboard's top bar counts unread crashes, failed jobs and failing health checks. It opens a list that leads to each process's history, and it can raise browser desktop notifications for new alerts. If you keep the dashboard open in a tab during the day, this is the lightest possible alerting setup: no `notify.toml` at all.

## A better log viewer

Thanks to **@aldok10** in [#123](https://github.com/Vladimir-Urik/OxMgr/pull/123), the dashboard's log viewer now:

- renders ANSI colours (16 colours, 256 colours, truecolor and bold, also when the ESC byte was stripped in transit),
- pretty-prints JSON log lines with coloured keys and values, with a global Pretty JSON switch and click to expand or collapse a single line,
- adds Wrap, Follow, Timestamps and Pretty JSON controls that are remembered in the browser.

The process drawer gained a fullscreen mode (Esc leaves it), a stats toggle, a resize handle with a remembered width, and a compact layout on small screens.

## Nix flake

Oxmgr now ships a Nix flake (`flake.nix`) for building it and for a development shell, plus Nix installation instructions in the README:

```bash
nix run github:Vladimir-Urik/OxMgr
nix profile install github:Vladimir-Urik/OxMgr
```

Thanks to **@b6d5b38e0d7ae6bd0d951815cd92df43** in [#119](https://github.com/Vladimir-Urik/OxMgr/pull/119) and [#122](https://github.com/Vladimir-Urik/OxMgr/pull/122), who made their first contribution with this release.

## Security: the CLI and the daemon authenticate each other

This is the change we would ask you to read even if you skip everything else.

The daemon's IPC endpoint is a TCP port on `127.0.0.1`. Every local user can reach it, and its number follows from the UID. Before 0.7.0 the daemon ran any request it received. On a shared host, another local user (or a container sharing the host network) could start arbitrary commands as the daemon's user, stop or delete processes, or shut the daemon down. In the other direction, a process that grabbed the port before the daemon started received every request the CLI sent, including the environment variables of started processes.

In 0.7.0 both sides prove knowledge of a per-installation key stored in `daemon.key` in the Oxmgr home directory. The key file is created with mode `0600`, and a key file other users can access is refused. The proof is an HMAC-SHA256 challenge and response with fresh nonces. The CLI sends its request only after the daemon has proven the key, and every request and response is signed for that connection.

A second fix hardens the same endpoint against memory exhaustion. A client that sent data without a newline used to make the daemon's memory grow with every byte: 512 MB sent raised it from 13 MB to over 500 MB. Requests are now capped at 1 MiB (the handshake at 1 KiB), the handshake and request must arrive within 10 seconds, and at most 64 clients can be in that phase at once.

## Fixes

- **Invalid `cron_restart` expressions are rejected.** Previously an invalid expression was accepted and silently never scheduled a restart. `oxmgr start`, `apply`, `import` and `validate` now reject it with the reason, naming the app.
- **No more raw colour codes in the crash banner.** The dashboard's error banner for a crashed process showed codes like `[1;31mFATAL[0m`. It now shows the plain text, as do the process details.
- **No second daemon on a busy host.** The CLI decided the daemon was not running when it did not answer a ping within 250 ms and then tried to start a second one. A busy daemon (on a slow host or CI runner) now gets a second, 3-second ping first.
- **Faster log viewer.** It no longer re-runs colour-code stripping and JSON parsing over all 5000 kept lines whenever a new line arrives, and the dashboard keeps working when the browser blocks `localStorage` (private windows).
- **Builds with `sysinfo` 0.40.** `System::new_all()` now returns a `Result`, and the daemon handles the error instead of failing to compile. Fixed by @aldok10 in [#123](https://github.com/Vladimir-Urik/OxMgr/pull/123).
- **Process checks refresh one PID.** Checking whether a process is alive, or still the one Oxmgr started, no longer scans the whole system. On Windows each check used to build a full `sysinfo` snapshot of every process, CPU and disk, which could stall the daemon long enough that a CLI command took it for dead and failed with `the address is held by another process that does not answer as an oxmgr daemon`. Only the one PID is refreshed now, with just the fields that are compared.
- **Bracketed log text is kept.** In the log viewer, text such as `[5m]`, `[10s]` or `[2h]` is no longer swallowed as an escape sequence, and the log filter matches the text shown on screen instead of the raw line with its colour codes (searching `INFO request` now finds a coloured `INFO` line). Fixed in [#123](https://github.com/Vladimir-Urik/OxMgr/pull/123).

## Other changes

- The log viewer's **Pretty JSON** switch is now **off by default**, so applications that log every line as JSON (pino, winston, structlog) stay one line per entry. Click a line to expand it.
- The end-to-end tests are marked `#[ignore]` instead of skipping themselves when `OXMGR_RUN_E2E` is unset, so `cargo test` reports them as ignored rather than passed. Run them with `cargo test --test e2e_cli -- --ignored`; CI does.
- The dashboard is now built with Vite 8 (Rolldown) and TypeScript 7. `vite.config.ts` uses `build.rolldownOptions` and `codeSplitting: false` in place of the deprecated `rollupOptions` and `inlineDynamicImports`. The embedded `app.js` and `app.css` keep their fixed names.

### Dependencies

- `croner` bumped from 4.0.2 to 5.0.1 (see the upgrade notes, it is stricter).
- `nix` bumped from 0.31.3 to 0.32.0, with its `hostname` feature, used to name the machine in notifications.
- `ureq` 3.5 added (rustls, no native TLS) to send notifications over HTTPS.
- `sysinfo` bumped from 0.39.6 to 0.40.1 by @dependabot in [#114](https://github.com/Vladimir-Urik/OxMgr/pull/114), and `json5` from 1.3.4 to 1.3.7 by @dependabot in [#115](https://github.com/Vladimir-Urik/OxMgr/pull/115).
- `Cargo.lock` refreshed (among others `sysinfo` 0.40.5, `clap` 4.6.10, `regex` 1.13.2, `anyhow` 1.0.105).
- Dashboard tooling: `vite` 8.4.0, `@vitejs/plugin-react` 6.3.0, `typescript` 7.0.2, `@types/react` 19.3.3.

## Upgrading to Oxmgr 0.7.0

```bash
npm install -g oxmgr@latest
# or
brew upgrade oxmgr
```

Then do these three checks.

### 1. Stop the old daemon once

The IPC protocol changed, so a 0.7 CLI cannot talk to a daemon started by an older release. It reports that the address is held by a process that does not answer as an oxmgr daemon. Run this once after upgrading:

```bash
oxmgr daemon stop
```

It falls back to the old protocol to stop the leftover daemon, and the next command starts the new one. If you have scripts that spoke the line-delimited JSON protocol to the daemon port directly, they must use the CLI instead.

### 2. Dashboard password is plain text only

`OXMGR_DASHBOARD_PASS` is now always compared as plain text. The supervisord-style `{SHA256}` and `{SHA512}` base64 hashes are no longer accepted. Both the user name and the password are compared in constant time. If you used a hash, replace it with the plain password and keep it in the service manager's environment file with restricted permissions.

### 3. Check your cron patterns

croner 5 rejects cron patterns that used to run on an unintended schedule:

- weekday names (`MON` to `SUN`) are only accepted in the day-of-week field,
- month names only in the month field,
- a bare `L` in the day-of-week field is an error.

A `cron_restart` pattern that relied on the old behaviour no longer schedules restarts: the daemon logs `failed to calculate next cron restart` and keeps the process running without them. Since invalid expressions are now rejected with a reason, running `oxmgr validate oxfile.toml` is a quick way to check your config before you restart the daemon. The [configuration reference](/docs/configuration) and the [CLI reference](/docs/cli-reference) cover the rest of the options.

## FAQ

### Do I need to restart my processes after upgrading to 0.7.0?

You need to stop the old daemon once with `oxmgr daemon stop`, because the IPC protocol changed. The next `oxmgr` command starts the new daemon.

### Can Oxmgr replace crontab?

For jobs where you care whether they succeeded, yes. `--schedule` runs a command at each cron occurrence, keeps the last 20 runs, skips overlapping runs and can notify you when a run fails. See [How to Know When a Cron Job Fails](/docs/scheduled-jobs).

### Does Oxmgr send crash alerts to Slack without extra tools?

Yes. Since 0.7.0 the daemon sends notifications itself, configured in `notify.toml`. Slack, Discord, Telegram, ntfy and generic webhooks are supported.

### Where is the process history stored?

In `history.jsonl` in the Oxmgr home directory, 200 events per process. The dashboard reads it through `GET /api/history`.

The full changelog is on [GitHub](https://github.com/Vladimir-Urik/OxMgr). Thanks to everyone who contributed code, reports and reviews to this release.
