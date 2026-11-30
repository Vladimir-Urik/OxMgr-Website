---
title: Push Notifications to Your Phone When a Server Process Crashes (ntfy)
description: Get ntfy push notifications on your phone when a server process crashes. Set up a private topic, priority 5 alerts, access tokens and filters with oxmgr.
date: 2026-12-12
tags: [oxmgr, ntfy, alerting, notifications, monitoring, devops]
keywords: [ntfy push notifications, server crash alert phone, ntfy server monitoring, push notification when process crashes, self hosted push notifications, ntfy access token, ntfy topic privacy, process manager alerts]
author: Oxmgr Team
---

# Push Notifications to Your Phone When a Server Process Crashes (ntfy)

Email alerts get buried and chat channels get muted. When a production process crashes at 2 a.m., the alert that actually wakes you up is a push notification on your phone. ntfy is the simplest way to get push notifications from a server process crash without signing up for a paging service: one HTTP request sends a message, and the ntfy app on your phone shows it.

Since version 0.7, oxmgr has built-in notifications, and ntfy is one of its channel types. This guide covers what ntfy is, how to pick a topic nobody can guess, how to configure the `ntfy` channel in oxmgr, how to protect it with an access token, how to make sure only critical apps page you, and how to test the whole chain before you need it.

## What ntfy is

ntfy (pronounced "notify") is an open source publish and subscribe service for notifications over HTTP. The model has three parts:

- **A server.** You can use the public instance at `ntfy.sh` or run your own. The server is a single binary (also available as a Docker image) and is easy to self-host.
- **Topics.** A topic is just a name in the URL path, for example `https://ntfy.sh/my-topic`. Publishing is an HTTP `POST` or `PUT` to that URL. Subscribing means listening on the same URL.
- **Clients.** There are ntfy apps for Android (Google Play and F-Droid) and iOS, plus a web app. You subscribe to a topic in the app and every message published to it shows up as a phone notification.

Messages can carry a title, a priority from 1 (min) to 5 (max), tags (which the apps render as emoji when the tag name matches one) and a click URL. ntfy reads these from HTTP headers such as `Title`, `Priority`, `Tags` and `Click`, which is exactly how oxmgr sends them.

You can try it right now from any shell:

```bash
curl -d "Hello from my server" https://ntfy.sh/some-test-topic-name
```

If your phone is subscribed to `some-test-topic-name`, the message arrives within a second or two.

## Choosing an unguessable topic name

On the public `ntfy.sh` server, topics are not accounts. Anyone who knows a topic name can publish to it and subscribe to it. There is no password unless you reserve the topic (a paid feature on ntfy.sh) or run your own server with access control.

That makes the topic name a shared secret. Do not use `alerts`, `myserver` or your company name. Generate a long random string instead:

```bash
openssl rand -hex 16
# 3f9c2a7e1b0d4c58a6e2f71d9b34c0e8
```

Then use a topic like `oxmgr-3f9c2a7e1b0d4c58a6e2f71d9b34c0e8`. A prefix you recognise plus 128 random bits is practical to type once into the app and impossible to guess.

Keep in mind what the messages contain. oxmgr includes the process name, the command, the host name, and the last lines the process wrote to stderr. Stack traces sometimes contain connection strings, internal hostnames or user data. Anyone who learns the topic name on a public server can read those messages, and they pass through the ntfy server in either case. If that is a concern, self-host ntfy and lock it down (covered below).

## Setting up the oxmgr ntfy channel

oxmgr reads notification settings from `notify.toml` in its home directory (`$OXMGR_HOME`). The defaults are:

- Linux: `~/.local/share/oxmgr`
- macOS: `~/Library/Application Support/oxmgr`
- Windows: `%LOCALAPPDATA%\oxmgr`

Create the file with a single ntfy channel:

```toml
# ~/.local/share/oxmgr/notify.toml

# How this machine is named in messages (defaults to OXMGR_DASHBOARD_LABEL, then the host name)
host = "prod-eu-1"

[[channel]]
name = "phone"
type = "ntfy"
url = "https://ntfy.sh/oxmgr-3f9c2a7e1b0d4c58a6e2f71d9b34c0e8"
```

Then restrict its permissions, because it contains your topic URL (and, later, tokens):

```bash
chmod 600 ~/.local/share/oxmgr/notify.toml
```

The daemon re-reads `notify.toml` when it changes, so there is no restart. Check that oxmgr sees the channel:

```bash
oxmgr notify list
```

With no `events` list, a channel gets the default events:

| Event        | Sent when                                                 |
| ------------ | --------------------------------------------------------- |
| `crashed`    | a process exited unexpectedly and will not be restarted   |
| `errored`    | a process hit its crash-loop limit or failed to restart   |
| `unhealthy`  | a health check started failing (once, until it recovers)  |
| `job_failed` | a run of a scheduled job failed                           |

Three more events are off by default: `recovered`, `restarting` and `job_succeeded`. You can opt into them per channel with `events = [...]`.

## Priority 5 and tags: what lands on your phone

For ntfy, oxmgr sets the headers itself, so you do not have to template anything:

- **Title:** the process and what happened, plus the machine, for example "api-gateway crashed on prod-eu-1".
- **Priority:** 5 (max) for failures: `crashed`, `errored` and `job_failed`. In the current source, `unhealthy` is sent at 4, `restarting` at 3, and `recovered` and `job_succeeded` at 2.
- **Tags:** `rotating_light` for failures, `warning` for warnings, `white_check_mark` for recoveries and successful jobs. The apps turn these into emoji in front of the title.
- **Click:** if you set `dashboard_url` at the top of `notify.toml`, tapping the notification opens your dashboard.

The message body carries the details: exit code, signal, uptime, restart count, namespace (or duration, trigger and next run for jobs), and the tail of stderr.

The priority split is what makes ntfy useful as a pager. In the ntfy Android app, priority 5 notifications get a longer vibration pattern and a pop-over, and Android's notification settings for the app let you decide which priority levels may break through Do Not Disturb. On iOS, how loud a notification is depends on the system notification settings for the ntfy app. Either way, a crash looks different from a routine "job finished" message, so you can let failures through and keep the rest quiet.

## Only page for critical apps: the processes filter

If you run ten apps on a server, you probably do not want your phone to buzz because a preview environment crashed. The `processes` key limits a channel to matching process names, and `*` matches any text:

```toml
[[channel]]
name = "on-call phone"
type = "ntfy"
url = "https://ntfy.sh/oxmgr-3f9c2a7e1b0d4c58a6e2f71d9b34c0e8"
processes = ["api-*", "payments-*", "nightly-backup"]
events = ["crashed", "errored", "job_failed"]
```

This channel only fires for processes named like `api-gateway`, `payments-worker` or exactly `nightly-backup`, and only for the three failure events. Note that `unhealthy` is left out here on purpose: a flapping health check is worth knowing about, but you might prefer to see it in Slack rather than on your lock screen.

You can combine several channels in one file. A common setup is a noisy channel for the team and a quiet one for the phone:

```toml
[[channel]]
name = "team"
type = "slack"
url = "https://hooks.slack.com/services/T000/B000/XXXX"
events = ["crashed", "errored", "unhealthy", "recovered", "job_failed", "job_succeeded"]

[[channel]]
name = "on-call phone"
type = "ntfy"
url = "https://ntfy.sh/oxmgr-3f9c2a7e1b0d4c58a6e2f71d9b34c0e8"
processes = ["api-*", "payments-*"]
events = ["crashed", "errored"]
```

If you previously wired alerts yourself through the event socket, as in our [Slack and Discord crash alert walkthrough](/blog/crash-alerts-slack-discord), the built-in channels replace that script.

## Cooldown: no notification storms

A process that crashes, restarts and crashes again can produce a lot of events. oxmgr holds back repeated messages about the same process and event for `cooldown_secs`, which defaults to 60 seconds. It is a top-level setting in `notify.toml`:

```toml
host = "prod-eu-1"
cooldown_secs = 300   # at most one message per process and event every 5 minutes
```

Two more behaviours keep the noise down. A health check that keeps failing alerts once until it recovers. And a crash that oxmgr restarts does not send `crashed` at all (that event means the process will not be restarted, and `restarting` is off by default); if the restarts keep failing and the process hits its crash-loop limit, you get one `errored`. Tuning restart behaviour is covered in [why a Node.js app keeps crashing](/blog/nodejs-app-keeps-crashing).

## Protected topics: access tokens through headers

If you self-host ntfy (or reserve a topic on ntfy.sh), you can require authentication to publish. ntfy accepts an access token as a Bearer token in the `Authorization` header. oxmgr channels have a `headers` table for exactly this:

```toml
[[channel]]
name = "on-call phone"
type = "ntfy"
url = "https://ntfy.example.com/oxmgr-alerts"
headers = { "Authorization" = "Bearer tk_your_ntfy_access_token" }
processes = ["api-*", "payments-*"]
```

The custom headers are sent along with the `Title`, `Priority` and `Tags` headers oxmgr adds. This is one more reason to keep `notify.toml` at mode `600`.

### A minimal self-hosted ntfy with access control

On your own ntfy server, deny anonymous access by default in `server.yml`:

```yaml
base-url: "https://ntfy.example.com"
auth-file: "/var/lib/ntfy/user.db"
auth-default-access: "deny-all"
```

Then create a user for oxmgr, give it write access to one topic, and issue a token:

```bash
ntfy user add oxmgr
ntfy access oxmgr oxmgr-alerts write-only
ntfy token add oxmgr
```

Create a second user with read access for your phone and sign in with it in the ntfy app. Now nobody can read or publish to `oxmgr-alerts` without credentials, and the server only knows what you send it.

One detail for iPhone users: iOS push goes through Apple's servers, and a self-hosted ntfy forwards a poll request through `ntfy.sh` to trigger instant delivery. The ntfy docs describe this as setting `upstream-base-url: "https://ntfy.sh"` on your server. According to the ntfy docs, the upstream server only receives a poll request, not your message content.

## Testing with oxmgr notify test

Do not wait for a real crash to find out your phone is not subscribed. oxmgr can send a sample message:

```bash
# A sample crash to every channel
oxmgr notify test

# Only the ntfy channel
oxmgr notify test --channel "on-call phone"

# Check how a failed job looks
oxmgr notify test --channel "on-call phone" --event job_failed
```

If nothing arrives:

1. Check that `oxmgr notify list` shows the channel. A typo in `type` or a TOML syntax error is the usual cause.
2. Publish manually with `curl` to the same URL (with the same `Authorization` header). If that fails too, the problem is between the server and ntfy, not oxmgr.
3. Read the daemon log. Failed deliveries are logged as `notification to <channel> failed: ...` and are not retried. The daemon log lives at `logs/daemon.log` under `$OXMGR_HOME`.

The fact that failed deliveries are not retried is worth knowing: if the ntfy server is down at the moment of a crash, that message is gone. For anything critical, send to two channels (for example ntfy plus Slack), or pair push alerts with an external uptime check as described in our [self-hosted uptime and incident timeline guide](/blog/self-hosted-uptime-incident-timeline).

## A note on topic privacy

To sum up the privacy side:

- On public `ntfy.sh`, the topic name is the only protection. Use a long random name and treat the URL like a password.
- The stderr tail in each message may contain sensitive data. Read a few of your own crash logs and decide whether you are comfortable with that passing through a third-party server.
- Self-hosting ntfy with `auth-default-access: "deny-all"` and tokens gives you real access control and keeps message content on your infrastructure.
- If a topic URL leaks (pasted into a ticket, committed to a repository), change the topic in `notify.toml` and in the app. The daemon picks up the file change on its own.

## FAQ

### Is ntfy free to use for server alerts?

Yes. ntfy is open source and you can self-host it at no cost. The public `ntfy.sh` server can be used for free within its rate limits, which crash alerts from a few servers rarely come close to. Paid plans add reserved topics and higher limits.

### How do I get a notification on my phone when a Linux process crashes?

Run the process under a manager that knows when it crashed, then send the event to a push service. With oxmgr, add a `[[channel]]` with `type = "ntfy"` and your topic URL to `notify.toml`, subscribe to the same topic in the ntfy app, and run `oxmgr notify test` to confirm.

### Can someone else read my ntfy notifications?

On `ntfy.sh`, anyone who knows the topic name can subscribe to it, unless you reserve the topic. Use a long random topic name, or self-host ntfy with authentication and access tokens.

### How do I stop getting too many alerts from one crashing service?

Raise `cooldown_secs` in `notify.toml` (the default is 60), limit the phone channel to failure events with `events`, and limit it to critical apps with `processes`. Fixing the restart loop itself is the real cure; see the [configuration docs](/docs/configuration) for restart settings and the [CLI reference](/docs/cli-reference) for the `notify` commands.
