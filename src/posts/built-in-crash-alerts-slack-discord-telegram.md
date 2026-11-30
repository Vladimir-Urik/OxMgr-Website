---
title: "Built-in Crash Alerts for Slack, Discord and Telegram (Five Lines of TOML)"
description: "Get crash alerts in Slack, Discord or Telegram straight from Oxmgr 0.7: one notify.toml file, per-channel filters, cooldowns and stderr in each message."
date: 2026-12-09
tags: [oxmgr, alerting, slack, discord, telegram, monitoring]
keywords: [crash alerts slack, discord webhook crash alert, telegram bot server alerts, process crash notification, node app crash alert, slack incoming webhook alerts, self hosted alerting, oxmgr notifications]
author: Oxmgr Team
---

# Built-in Crash Alerts for Slack, Discord and Telegram

In July we published [Send a Slack or Discord Alert When Your App Crashes](/blog/crash-alerts-slack-discord): a small Node.js script that subscribed to Oxmgr's event socket and forwarded crash events to a webhook. It worked, but it also meant one more process to supervise, a debounce you had to write yourself, and a reconnect loop for when the daemon restarted.

Oxmgr 0.7.0 makes that script unnecessary. **Crash alerts for Slack, Discord and Telegram** (plus ntfy and plain webhooks) are now built into the daemon. You describe channels in one TOML file and the daemon sends the messages. This post shows the file, the events, the filters, and how to get a webhook URL or bot token for each service.

## The five-line version

Create `notify.toml` in the Oxmgr home directory:

- Linux: `~/.local/share/oxmgr/notify.toml`
- macOS: `~/Library/Application Support/oxmgr/notify.toml`
- Windows: `%LOCALAPPDATA%\oxmgr\notify.toml`

(If you set `OXMGR_HOME`, it goes there instead.)

```toml
host = "prod-eu-1"

[[channel]]
name = "ops"
type = "slack"
url = "https://hooks.slack.com/services/T000/B000/XXXX"
```

That is it. No daemon restart: the daemon re-reads the file when it changes. From now on, a crash, a process that gives up restarting, a health check that starts failing and a failed scheduled job all post to that Slack channel.

The file contains webhook URLs and tokens, so make it readable only by you:

```bash
chmod 600 ~/.local/share/oxmgr/notify.toml
```

## Check it before you need it

Two commands make sure the setup works before the next real crash:

```bash
oxmgr notify list
oxmgr notify test
oxmgr notify test --channel ops --event job_failed
```

`oxmgr notify list` prints each channel with its type, target, the events it receives and the processes it is limited to, plus the host name used in messages. With no file, it prints an example to start from. `oxmgr notify test` sends a sample crash to every channel; `--channel` picks one and `--event` sends a different sample.

If a delivery fails later, the daemon logs it (`notification to <channel> failed: ...`) and does not retry.

## The events

Each channel can choose which events it receives with an `events` list. Without one, it gets the defaults.

| `events` value  | Sent when                                                | Default |
| --------------- | -------------------------------------------------------- | ------- |
| `crashed`       | a process exited unexpectedly and will not be restarted  | yes     |
| `errored`       | a process hit its crash-loop limit or failed to restart  | yes     |
| `unhealthy`     | a health check started failing (once, until it recovers) | yes     |
| `job_failed`    | a run of a scheduled job failed                          | yes     |
| `recovered`     | a failing health check passes again                      | no      |
| `restarting`    | oxmgr is about to restart a process after an exit        | no      |
| `job_succeeded` | a run of a scheduled job finished successfully           | no      |

The defaults are the events that need a human. `restarting` is off by default on purpose: if Oxmgr restarts a process and it comes back, that is the process manager doing its job, and a ping for every restart trains people to ignore the channel. Turn it on for a dev channel if you want to see flapping. `unhealthy` needs a [health check](/docs/health-checks) configured on the process; it fires once and stays quiet until the process recovers, at which point `recovered` fires if you subscribed to it. The `job_failed` and `job_succeeded` events come from [scheduled jobs](/blog/monitor-cron-jobs-failure-alerts), also new in 0.7.0.

## Routing: several channels, globs and cooldown

A realistic setup sends different things to different places:

```toml
host = "prod-eu-1"
dashboard_url = "https://oxmgr.example.com"
cooldown_secs = 60

# Everything important, for the team
[[channel]]
name = "ops"
type = "slack"
url = "https://hooks.slack.com/services/T000/B000/XXXX"

# Developers also want to see restarts and job results
[[channel]]
name = "dev"
type = "discord"
url = "https://discord.com/api/webhooks/000/XXXX"
events = ["crashed", "errored", "restarting", "job_failed", "job_succeeded"]

# Only customer-facing services wake someone up
[[channel]]
name = "on-call"
type = "telegram"
bot_token = "123456:ABC..."
chat_id = "-1001234567890"
events = ["crashed", "errored"]
processes = ["api-*", "payments-*"]
```

What each setting does:

- **`host`** names this machine in messages. It defaults to `OXMGR_DASHBOARD_LABEL`, then the host name. Set it when you have several servers posting to one channel.
- **`dashboard_url`** adds a link to every message. Point it at your [self-hosted dashboard](/blog/self-hosted-process-dashboard) and the alert takes you straight to the logs.
- **`cooldown_secs`** is the minimum time between two messages about the same process and event on a channel (60 seconds by default). A boot loop gives you one message, not twenty.
- **`processes`** limits a channel to matching process names. `*` matches any text, so `"api-*"` catches `api-gateway` and `api-worker`, and `"*-worker"` catches every worker.

Two more channel types exist. `type = "ntfy"` with a topic URL pushes to your phone through ntfy: it sets a title, priority 5 for failures, and tags, so the phone can alert loudly for crashes only. `type = "webhook"` posts a JSON payload to any URL, with optional `headers`, for your own tooling.

## What the messages contain

Every message has:

- the process name and what happened (for example `api-gateway crashed`), the machine name and the command,
- facts: exit code, signal, uptime, restart count and namespace for processes, or duration, trigger and next run for jobs,
- the last lines the process wrote to stderr, with colour codes stripped: the stack trace, panic or traceback that explains the crash,
- a link to the dashboard when `dashboard_url` is set.

Slack and Discord messages carry a colour bar: red for crashes and failures, amber for warnings (`restarting`, `unhealthy`), green for recoveries and successful jobs. Telegram gets the same content as formatted text with the stderr lines in a code block.

The stderr tail is the part that makes these alerts useful. "api-gateway crashed, exit code 1" tells you to go look. "api-gateway crashed" followed by `Error: connect ECONNREFUSED 10.0.0.12:5432` tells you the database is down before you open a terminal. We covered why this works for any language in [Debugging Crashes with stderr_tail](/blog/debug-crashes-stderr-tail).

## Getting a Slack incoming webhook URL

Slack posts from outside sources through **incoming webhooks**, which belong to a Slack app:

1. Go to the Slack API site and create a new app for your workspace.
2. In the app's settings, enable **Incoming Webhooks**.
3. Add a new webhook to the workspace and pick the channel the alerts should go to.
4. Copy the webhook URL. It starts with `https://hooks.slack.com/services/`.

Paste it as `url` in a `type = "slack"` channel. Each webhook posts to one channel; for a second Slack channel, add a second webhook and a second `[[channel]]` block. Treat the URL as a secret: anyone who has it can post to your channel.

## Getting a Discord webhook URL

Discord webhooks are created per text channel:

1. Open the settings of the channel that should receive alerts (you need permission to manage webhooks on the server).
2. Go to the integrations section and create a new webhook. Give it a name such as "oxmgr".
3. Copy the webhook URL. It starts with `https://discord.com/api/webhooks/`.

Use it as `url` in a `type = "discord"` channel.

## Getting a Telegram bot token and chat id

Telegram needs two values: a bot token, which identifies the bot that sends the messages, and a chat id, which says where they go.

1. In Telegram, open a chat with **@BotFather**, send `/newbot` and follow the prompts. BotFather replies with a token that looks like `123456:ABC...`. That is `bot_token`.
2. Start a chat with your new bot and send it any message, or add the bot to a group and post a message there.
3. Find the chat id by calling the Bot API's `getUpdates` method with your token, for example:

```bash
curl "https://api.telegram.org/bot123456:ABC.../getUpdates"
```

In the JSON response, look for `"chat"` and its `"id"`. A private chat has a positive number; group ids are negative, like the `-1001234567890` in the example above. That is `chat_id`.

```toml
[[channel]]
name = "telegram"
type = "telegram"
bot_token = "123456:ABC..."
chat_id = "-1001234567890"
```

Send a test with `oxmgr notify test --channel telegram` to confirm the bot can post in that chat.

## Built-in crash alerts vs the DIY script

If you are running the forwarder from the [earlier post](/blog/crash-alerts-slack-discord), here is what moves into the daemon:

| | DIY forwarder | Built-in notifications |
|---|---|---|
| Extra process to supervise | Yes | No |
| Reconnect after daemon restart | Your code | Not needed |
| Debounce of boot loops | Your code | `cooldown_secs` |
| Unhealthy alert once until recovery | Your code | Built in |
| Per-channel event and process filters | Your code | `events`, `processes` |
| Slack, Discord, Telegram, ntfy formats | Your code | Built in |
| Scheduled job failures | Not available | `job_failed` |

The event socket is still there and still the right tool for custom logic, such as writing events to a database for an [incident timeline](/blog/self-hosted-uptime-incident-timeline). For "tell me when it breaks", the TOML file is enough. To migrate: create `notify.toml`, run `oxmgr notify test`, then `oxmgr delete alerter` (or whatever you named the forwarder).

## FAQ

### How do I get a Slack notification when my Node.js app crashes?

Run the app under Oxmgr 0.7 or later and add a `type = "slack"` channel with an incoming webhook URL to `notify.toml`. Crashes are sent by default, with the exit code, uptime and the last stderr lines.

### Can I send server alerts to Telegram?

Yes. Create a bot with BotFather, find the chat id with the Bot API's `getUpdates`, and add a `type = "telegram"` channel with `bot_token` and `chat_id`.

### How do I stop alert spam when a process keeps crashing?

Oxmgr holds back repeated messages about the same process and event for `cooldown_secs` (60 by default), and a failing health check alerts only once until it recovers. Use `events` and `processes` to send only what matters to each channel.

### Do I need to restart the daemon after editing notify.toml?

No. The daemon re-reads the file when it changes. Run `oxmgr notify list` to see what it loaded.
