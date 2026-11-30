---
title: "How to Know When a Cron Job Fails: Run History and Alerts for Scheduled Jobs"
description: "Cron jobs fail silently: no exit code, no history, overlapping runs. Learn how to know when a cron job fails, with run history and alerts from Oxmgr jobs."
date: 2026-12-06
tags: [cron, scheduled-jobs, monitoring, alerting, oxmgr, devops]
keywords: [cron job failure alert, how to know when a cron job fails, monitor cron jobs, cron job not running, cron job exit code, cron job history, prevent overlapping cron jobs, cron job notification slack]
author: Oxmgr Team
---

# How to Know When a Cron Job Fails

The honest answer for most servers is: you don't. A cron job fails at 03:00, nobody is told, and you find out weeks later when someone needs the backup that was never written. If you have ever searched for **how to know when a cron job fails**, this post walks through why cron is so quiet about failures, the usual workarounds, and how Oxmgr 0.7.0 scheduled jobs give you a run history, overlap protection and failure alerts without wrapper scripts.

## Why cron jobs fail silently

Cron does one thing well: it starts a command at a time. Everything after the start is your problem. Three gaps cause most of the pain.

### MAILTO and the lost output

By default cron mails a job's output to the local user. On a modern VPS there is usually no mail transfer agent configured, so that mail goes nowhere. You can set `MAILTO`, but then you need a working outbound mail setup, and you get mail for every run that prints anything, failure or not. Most people end up redirecting output to a file:

```
0 3 * * * /srv/app/scripts/backup.sh >> /var/log/backup.log 2>&1
```

Now the output exists, but nothing reads it. A log file is not an alert.

### The exit code disappears

Cron does not record whether a job succeeded. The exit code of `backup.sh` is gone the moment the process ends. Unless your script explicitly writes it somewhere, there is no record that last Tuesday's run exited with code 1. Combine that with a script that prints nothing on failure and you have a job that looks identical whether it worked or not.

### Overlapping runs

If a job scheduled every 5 minutes sometimes takes 7, cron starts the next run while the previous one is still going. For a backup or a sync, two copies working on the same data at once is a good way to get corrupt output. The usual fix is to wrap the command in `flock`:

```
*/5 * * * * flock -n /tmp/sync.lock /srv/app/scripts/sync.sh
```

It works, but it is one more thing to remember on every line, and a skipped run still leaves no trace.

### The usual workarounds

Teams patch these gaps with a stack of small tools: a wrapper script that captures the exit code, `flock` for overlaps, a curl to a "dead man's switch" service at the end of the script, and a log shipper to make the output searchable. Each piece is reasonable. Together they are a lot of moving parts for "tell me when the backup fails". We compared the broader trade-offs in [Cron Jobs vs Process Managers](/blog/cron-jobs-vs-process-managers).

## Scheduled jobs in Oxmgr

Oxmgr 0.7.0 added scheduled jobs. A scheduled job is a command that is **not kept running**: it starts at each occurrence of a cron expression and runs to completion. Oxmgr supervises the run the same way it supervises a long-running service, so it knows when the run started, how long it took, and how it ended.

### Creating a job from the CLI

```bash
oxmgr start "./scripts/backup.sh" --name nightly-backup --schedule "0 3 * * *"
```

The `--schedule` flag takes a standard five-field cron expression, or six fields with a leading seconds field. `"0 3 * * *"` and `"0 0 3 * * *"` both mean 03:00 UTC every day (oxmgr evaluates schedules in UTC, so convert from your local time).

### Creating a job in an oxfile

For anything you want in version control, put it in your oxfile next to your services:

```toml
[[apps]]
name = "api"
command = "node dist/server.js"
cwd = "/srv/app"

[[apps]]
name = "nightly-backup"
command = "./scripts/backup.sh"
cwd = "/srv/app"
schedule = "0 3 * * *"    # every day at 03:00 UTC

[[apps]]
name = "hourly-report"
command = "python3 reports/hourly.py"
cwd = "/srv/app"
schedule = "15 * * * *"   # at minute 15 of every hour
```

Apply it like any other config:

```bash
oxmgr validate oxfile.toml
oxmgr apply oxfile.toml
```

An invalid cron expression is rejected by `oxmgr start`, `apply`, `import` and `validate`, with the reason and the app name. Weekday names (`MON` to `SUN`) only work in the day-of-week field and month names (`JAN` to `DEC`) only in the month field. The [configuration docs](/docs/configuration) list every other field you can set on an app.

A job cannot also set `cron_restart`, `watch` or `cluster_mode`. Those belong to long-running services.

## What changes compared to crontab

### A `scheduled` status and the next run time

A job is registered with status `scheduled` and does not start until its first occurrence. It shows up in `oxmgr list` with its next run time, so you can see every job on the machine, and when each will fire, in one command:

```bash
oxmgr list
oxmgr status nightly-backup
```

`oxmgr status` on a job shows the next run and the last run. Compare that with crontab, where the closest equivalent is reading `crontab -l` for each user and working out the times in your head.

### The last 20 runs, with exit codes

Each job keeps its **last 20 runs**, with:

- start time,
- duration,
- exit code,
- signal, if the run was killed,
- trigger: `schedule` if cron started it, `manual` if a person did.

That record is what cron never had. "Did the backup run last night, and did it succeed?" becomes a lookup instead of an investigation.

Because the job is a managed process, its output goes to Oxmgr's per-process log files, so you can read it with the usual command:

```bash
oxmgr logs nightly-backup --lines 100
```

### Failed runs are reported, then the schedule continues

A run counts as failed when it exits with a non-zero code or is ended by a signal. A failed run is recorded and reported, and the **next occurrence runs as usual**. A job is never auto-restarted, whatever `restart_policy` says. That is the right behaviour for scheduled work: retrying a failed backup in a tight loop rarely helps, and the next scheduled run is usually the right time to try again.

### Overlapping runs are skipped

If a run is still going when the next occurrence comes due, **that occurrence is skipped**. No `flock`, no lock files. A sync that occasionally runs long simply misses one slot and picks up at the next.

### Run now, pause, resume

Two commands cover the operations you actually need on a job:

```bash
# Run the job now, outside its schedule (recorded with trigger "manual")
oxmgr restart nightly-backup

# Pause the schedule
oxmgr stop nightly-backup

# Resume it (this also runs it right away)
oxmgr restart nightly-backup
```

`oxmgr stop` pauses the schedule until the next `restart`. Since `restart` means "run now", resuming a paused job also starts a run immediately, so keep that in mind for jobs that should only run at their scheduled time. Pausing a cron line usually means commenting it out and hoping you remember to undo it.

## Getting an alert when a cron job fails

The run history tells you what happened when you look. Notifications tell you without looking. Oxmgr's daemon reads `notify.toml` from its home directory (`~/.local/share/oxmgr` on Linux, `~/Library/Application Support/oxmgr` on macOS) and sends messages to Slack, Discord, Telegram, ntfy or any HTTP endpoint.

The `job_failed` event is **on by default**, so a minimal Slack setup is enough to get failure alerts for every job:

```toml
[[channel]]
name = "ops"
type = "slack"
url = "https://hooks.slack.com/services/T000/B000/XXXX"
```

A job failure message contains the job name and what happened, the machine name and the command, the exit code or signal, the run's **duration**, its **trigger** and the **next run** time, plus the last lines the job wrote to stderr. In practice that last part is the error message from your backup tool, right in the chat.

You can also route job messages to a separate channel and include successful runs, which is useful for a job you want positive confirmation of:

```toml
[[channel]]
name = "jobs"
type = "discord"
url = "https://discord.com/api/webhooks/000/XXXX"
events = ["job_failed", "job_succeeded"]
processes = ["nightly-*", "*-report"]
```

`processes` limits a channel to matching names, where `*` matches any text. Check that it works before the next 03:00:

```bash
oxmgr notify test --channel jobs --event job_failed
```

Repeated messages about the same process and event are held back for `cooldown_secs` (60 by default), so a job scheduled every minute that keeps failing does not flood the channel. The full setup for each service is in [Built-in Crash Alerts for Slack, Discord and Telegram](/docs/notifications).

## Seeing job runs in the dashboard

If you run the [web dashboard](/blog/self-hosted-process-dashboard), each job's History tab shows its schedule, the next run, the **success rate** and a **chart of the last runs**. A job that fails every few nights shows up as a pattern you can see, which is much harder to spot in a list of log lines. The bell in the top bar also counts failed jobs alongside crashes and failing health checks, and can raise browser desktop notifications.

## Migrating a crontab line

Taking this crontab:

```
30 2 * * * cd /srv/app && ./scripts/backup.sh >> /var/log/backup.log 2>&1
*/10 * * * * flock -n /tmp/sync.lock /srv/app/scripts/sync.sh
```

The Oxmgr version drops the `cd`, the redirect and the `flock`:

```toml
[[apps]]
name = "backup"
command = "./scripts/backup.sh"
cwd = "/srv/app"
schedule = "30 2 * * *"

[[apps]]
name = "sync"
command = "./scripts/sync.sh"
cwd = "/srv/app"
schedule = "*/10 * * * *"
```

Apply it, remove the crontab lines, and run each job once by hand with `oxmgr restart backup` to confirm it works under the daemon's environment. The [CLI reference](/docs/cli-reference) has the full list of `oxmgr start` flags if you prefer the command line.

## FAQ

### How do I get notified when a cron job fails?

With plain cron you need a wrapper script that checks the exit code and sends a message. With Oxmgr, define the job with `--schedule` or `schedule = "..."` and add a channel to `notify.toml`. The `job_failed` event is sent by default.

### How do I prevent overlapping cron jobs?

In crontab, wrap the command in `flock -n`. Oxmgr scheduled jobs do this for you: if a run is still going when the next occurrence comes due, that occurrence is skipped.

### How can I see the history of a cron job?

Cron keeps none. Oxmgr keeps the last 20 runs of each scheduled job with start time, duration, exit code, signal and trigger. `oxmgr status <job>` shows the last and next run, and the dashboard shows a chart.

### How do I run a scheduled job manually?

`oxmgr restart <job>` runs it immediately. The run is recorded with the trigger `manual`, and the schedule continues as before.
