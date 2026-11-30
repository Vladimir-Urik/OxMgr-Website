---
title: "node-cron vs crontab vs a Process Manager: Where Should Scheduled Jobs Live?"
description: node-cron vs crontab vs systemd timers vs a process manager for scheduled jobs. Duplicate runs, lost logs, overlapping runs, alerts, and a decision table.
date: 2026-12-27
tags: [cron, scheduling, node.js, python, devops, oxmgr]
keywords: [node-cron vs crontab, node-cron production, node-cron runs twice, cron job duplicate runs cluster, apscheduler multiple workers, celery beat vs cron, systemd timer vs cron, scheduled jobs node.js, cron job logs exit code]
author: Oxmgr Team
---

# node-cron vs crontab vs a Process Manager

Every app eventually needs something to run on a schedule: a nightly backup, an hourly report, a cleanup of expired sessions. The question of node-cron vs crontab vs a process manager comes up as soon as that job matters, because each option fails in a different way. In-process schedulers run twice when you scale. Crontab loses your logs. systemd timers are solid but verbose. This post compares the options honestly, including where oxmgr's scheduled jobs fit and where they do not, and ends with a decision table.

If you want the broader question of cron versus long-running services, read [cron jobs vs process managers](/blog/cron-jobs-vs-process-managers) first. This post is specifically about where the scheduled job itself should live.

## The Three Places a Scheduled Job Can Live

1. **Inside your application process.** node-cron or node-schedule in Node.js, APScheduler in Python. The schedule is code that runs in your web server or worker.
2. **In the operating system scheduler.** A line in crontab, or a systemd timer paired with a service unit.
3. **In the process manager.** The same tool that keeps your web server alive also starts the job on schedule, records its runs and reports failures. Celery beat sits between 1 and 3: a dedicated scheduler process that you run under something else.

## In-Process Schedulers: node-cron, node-schedule, APScheduler

In-process schedulers are the easiest to start with:

```javascript
import cron from "node-cron";

cron.schedule("0 3 * * *", async () => {
  await cleanupExpiredSessions();
});
```

```python
from apscheduler.schedulers.background import BackgroundScheduler

scheduler = BackgroundScheduler()
scheduler.add_job(cleanup_expired_sessions, "cron", hour=3)
scheduler.start()
```

No server config, the job shares your database pool and models, and it is in version control. The problems show up in production.

### Duplicate runs when the app is scaled

The schedule runs once per process. If you run four instances of your API, whether through Node.js cluster mode, PM2 instances, oxmgr `cluster_mode`, gunicorn with four workers, or two servers behind a load balancer, the cleanup runs four times at 03:00. For a cleanup that is wasted work. For "charge subscriptions" or "send the daily digest email" it is a real incident.

The usual workarounds are all extra moving parts: an environment flag so only instance 0 schedules jobs, a distributed lock in Redis or Postgres, or a "leader" election. APScheduler's documentation explicitly warns about running the scheduler in multiple worker processes for this reason.

### The job dies with the web process

A deploy, a crash or an out-of-memory kill of the web server also kills any job that was running inside it. A backup that takes 20 minutes and gets interrupted by a deploy at minute 15 is simply gone, and the scheduler will not run it again until the next occurrence. The reverse also hurts: a job that leaks memory or blocks the event loop degrades the web server it lives in.

### Visibility depends on you

An in-process job has no exit code and no separate log stream. If it throws, you see it only if you wrapped it in a try/catch that logs. "Did the job run last night?" means searching the web server's logs for a message you hopefully wrote.

### Celery beat

Celery beat is a dedicated scheduler process that enqueues tasks for Celery workers. It solves the "job dies with the web process" problem and runs tasks on workers with retries. Its rule is that exactly one beat process must run: start two and every task is scheduled twice. You still need something to keep that one process alive, which is where a process manager comes in. See [Celery workers in production](/blog/celery-workers-production) for that setup.

## System Crontab

Crontab is everywhere and has run jobs reliably for decades:

```bash
0 3 * * * /srv/app/scripts/backup.sh
```

It runs the job as a separate process, so scaling the web app does not duplicate it and a deploy does not kill it. The weaknesses are about everything around the run.

### Missing logs and exit codes

Cron mails a job's output to the user if a mail transfer agent is configured. On most modern servers it is not, so the output is discarded. The exit code is not recorded anywhere you would look. You end up writing this:

```bash
0 3 * * * /srv/app/scripts/backup.sh >> /var/log/backup.log 2>&1
```

which gives you output but still no record of whether it succeeded, and no rotation for that file.

### A different environment

Cron runs with a minimal environment: a short `PATH`, no shell profile, none of the variables your app has. "Works when I run it, fails in cron" is almost always `node`, `python` or an environment variable not being found.

### Overlapping runs

Cron starts the job at each occurrence whether the previous run finished or not. A job scheduled every 5 minutes that occasionally takes 7 will overlap, and two copies of a migration or import running at once can corrupt data. The standard fix is `flock`:

```bash
*/5 * * * * flock -n /tmp/import.lock /srv/app/scripts/import.sh
```

### No alerts

Nothing tells you a cron job failed. You find out when the backup you need is not there. Fixing that needs an external heartbeat service or a wrapper script.

## systemd Timers

systemd timers fix most of cron's problems at the cost of two unit files:

```ini
# /etc/systemd/system/backup.service
[Unit]
Description=Nightly backup

[Service]
Type=oneshot
WorkingDirectory=/srv/app
ExecStart=/srv/app/scripts/backup.sh
```

```ini
# /etc/systemd/system/backup.timer
[Unit]
Description=Run backup nightly

[Timer]
OnCalendar=*-*-* 03:00:00
Persistent=true

[Install]
WantedBy=timers.target
```

Output goes to the journal, the exit status is recorded, `systemctl list-timers` shows the next run, and a oneshot service that is still running is not started a second time. `Persistent=true` even runs a missed occurrence after the machine was off, which cron and most alternatives do not do. Alerts need an `OnFailure=` unit that you write yourself. It is a good option if you already live in systemd and do not mind the ceremony per job.

## Scheduled Jobs in a Process Manager (oxmgr)

oxmgr 0.7.0 added scheduled jobs: a command that is not kept running, but started at each occurrence of a cron expression and run to completion. From the CLI:

```bash
oxmgr start "./scripts/backup.sh" --name nightly-backup --schedule "0 3 * * *"
```

Or in an oxfile, next to the services it belongs to:

```toml
[[apps]]
name = "api"
command = "node dist/server.js"
cwd = "/srv/app"
cluster_mode = true

[[apps]]
name = "nightly-backup"
command = "./scripts/backup.sh"
cwd = "/srv/app"
schedule = "0 3 * * *"    # every day at 03:00 UTC

[[apps]]
name = "session-cleanup"
command = "node dist/jobs/cleanup.js"
cwd = "/srv/app"
schedule = "*/15 * * * *" # every 15 minutes
```

Apply it with `oxmgr apply ./oxfile.toml`. Both five-field cron expressions and six-field ones with seconds are accepted. All fields are in the [configuration reference](/docs/configuration).

How this addresses the problems above:

- **No duplicate runs from scaling.** The job is its own entry, separate from the `api` service. The API can run in cluster mode on every core and the job still runs once. A scheduled job itself cannot use `cluster_mode`, `watch` or `cron_restart`.
- **Independent of the web process.** The job is its own process. Restarting or reloading `api` does not touch a running backup.
- **Same environment as your services.** The job runs with the `cwd` and `env` you give it in the oxfile, the same way your services do, instead of cron's minimal environment.
- **Logs and exit codes.** Output goes to the job's own stdout and stderr logs, readable with `oxmgr logs nightly-backup`. The last 20 runs are kept with start time, duration, exit code, signal and trigger (`schedule` or `manual`).
- **Overlap protection.** If a run is still going when the next occurrence comes due, that occurrence is skipped. No `flock` needed.
- **Visibility.** Jobs have their own `scheduled` status. `oxmgr list` shows the next run time, `oxmgr status nightly-backup` shows the next and last run, and the web dashboard shows a chart of recent runs with a success rate.
- **Alerts.** A failed run (non-zero exit or a signal) triggers a `job_failed` notification to Slack, Discord, Telegram, ntfy or a webhook. Successful runs can be reported too with `job_succeeded`.

Day to day control uses the normal commands:

```bash
oxmgr restart nightly-backup   # run it now
oxmgr stop nightly-backup      # pause the schedule until the next restart
oxmgr status nightly-backup    # next run, last run
oxmgr logs nightly-backup      # output of recent runs
```

A failed run is recorded and the next occurrence runs as usual. Jobs are never auto-restarted after a failure, whatever `restart_policy` says, which is what you want: a backup that failed at 03:00 should not loop until 03:05.

What oxmgr does not do: it has no equivalent of systemd's `Persistent=true`, so no catch-up run is documented for an occurrence missed while the daemon was down. If missing a run is unacceptable, make the job idempotent and check the run history, or use a systemd timer for that job. Setting up the alerts is covered in [monitoring cron jobs with failure alerts](/blog/monitor-cron-jobs-failure-alerts).

## Decision Table

| Concern | node-cron / APScheduler | crontab | systemd timer | oxmgr scheduled job |
| --- | --- | --- | --- | --- |
| Runs once when app is scaled | no, once per process | yes | yes | yes |
| Survives web deploys and crashes | no | yes | yes | yes |
| Logs captured | in app logs, if you log | only if redirected | journal | per-job log files |
| Exit code recorded | no | no | yes | yes, last 20 runs |
| Overlapping runs prevented | depends on library | no, use `flock` | yes | yes, occurrence skipped |
| Failure alerts | write your own | write your own | `OnFailure=` unit | built in (`job_failed`) |
| Next run visible | no | no | `systemctl list-timers` | `oxmgr list`, dashboard |
| Catch-up after downtime | no | no | `Persistent=true` | no |
| Config lives with the app | yes (code) | no | no | yes (oxfile) |
| Setup effort | lowest | low | medium | low |

## Which One Should You Use?

- **Keep it in-process** when the job is tiny, idempotent, and the app runs as exactly one process. Refreshing an in-memory cache every minute is a fine node-cron job. The moment you scale to more than one instance, move it out.
- **Use crontab** for host-level chores that have nothing to do with your app, such as certificate renewal hooks or `apt` cleanups, especially if they already exist.
- **Use a systemd timer** when a missed run must be caught up after downtime, or when the job needs systemd sandboxing features.
- **Use a process manager's scheduled jobs** when the job belongs to the app: it uses the app's code, `cwd` and environment, you want its logs and exit codes next to the services, and you want to be told when it fails. This is the common case for backups, reports, imports and cleanups on a single VPS.
- **Use Celery beat or a queue scheduler** when jobs are many, need retries and should run on a pool of workers. Run the single beat process under your process manager.

A practical migration path from node-cron: move the job body into its own script (`dist/jobs/cleanup.js`) that connects, does the work and exits with a non-zero code on failure. Delete the `cron.schedule` call from the server. Add the script as a scheduled job. The job now runs once regardless of how many API instances you run, and its failures show up as alerts instead of silent log lines.

## FAQ

### Why does my node-cron job run twice?

Because the schedule is registered in every process that loads the code. With cluster mode, multiple PM2 or oxmgr instances, or several servers, each process runs the job. Move the job into a separate scheduled process, or guard it with a lock so only one instance runs it.

### Is node-cron good for production?

For small, idempotent tasks in an app that runs as one process, yes. For jobs that must run exactly once, take a long time, or need logs and alerts, a separate scheduled process (crontab, a systemd timer or a process manager's scheduled job) is more reliable.

### How do I see the logs and exit code of a cron job?

With plain crontab you have to redirect output to a file yourself, and the exit code is not recorded. systemd timers record both in the journal. In oxmgr, `oxmgr logs <job>` shows the output and `oxmgr status <job>` shows the last run, with the exit code kept for the last 20 runs.

### How do I stop cron jobs from overlapping?

In crontab, wrap the command in `flock -n /tmp/job.lock`. systemd will not start a oneshot service that is still running. oxmgr skips an occurrence when the previous run is still going.
