---
title: "Oxmgr: The Rust Process Manager You Can Control From Code"
description: "Oxmgr is a Rust process manager and PM2 alternative. Run services, cron jobs and crash alerts, then control everything from Rust with the new oxmgr-sdk crate."
date: 2026-12-06
tags: [announcement, oxmgr, rust, sdk, pm2-alternative]
keywords: [pm2 alternative, rust process manager, oxmgr sdk, oxmgr-sdk, rust sdk process manager, node.js process manager, manage processes from rust, crash alerts, process manager api]
author: Oxmgr Team
---

If you run anything on a server that is not a container platform, you need something that starts your processes, restarts them when they crash and tells you what happened. For years the default answer in the Node.js world has been PM2. It works, but it is a Node.js application itself, it keeps a lot of memory around, and the moment you want to automate it from your own code you end up parsing CLI output or talking to an undocumented socket.

**Oxmgr** is an open source process manager written in Rust that takes a different approach. It is a single small binary, it manages any language, and since this month it has an official **Rust SDK, `oxmgr-sdk`**, that lets you start, stop, watch and react to your processes from your own programs with typed, async code.

This article covers both: what Oxmgr is and why it is a serious PM2 alternative, and how the SDK turns a process manager into a building block for deploy tools, alerting bots and internal dashboards.

---

## What is Oxmgr?

Oxmgr is a per-user daemon plus a CLI. The daemon starts processes, restarts them according to a policy, runs health checks, rotates logs, collects CPU and memory metrics and runs cron-scheduled jobs. The `oxmgr` CLI, a terminal UI, an optional web dashboard and the SDK all talk to that daemon.

It is **language-agnostic**. Node.js, Bun, Deno, Python, Go, Rust binaries, Java, PHP and plain shell scripts are managed the same way. It runs on **Linux, macOS and Windows**, and existing PM2 `ecosystem.config.js` files work as they are.

The feature set you would expect from a production process manager is there:

- **Restart policies** with exponential backoff and crash-loop protection, so a broken deploy does not burn CPU restarting forever.
- **[Health checks](/docs/health-checks)** that decide when a process is really ready, and readiness gating so a start only succeeds once the app answers.
- **Zero-downtime reloads**, Node.js cluster mode and `SO_REUSEPORT` support.
- **Resource limits** for memory and CPU, enforced through cgroup v2 on Linux.
- **[Scheduled jobs](/docs/scheduled-jobs)**: cron commands that run to completion, with overlap protection and a history of the last runs.
- **[Crash notifications](/docs/notifications)** to Slack, Discord, Telegram, ntfy and plain webhooks, including the last lines of stderr, which is usually the stack trace you need.
- **[A web dashboard](/docs/web-dashboard)** with live status, logs, a process history timeline and job run charts, plus a keyboard-driven terminal UI.
- **Git pull deploys** triggered by a webhook, and **Prometheus metrics** on `/metrics`.
- **Declarative config** in `oxfile.toml` that you apply idempotently, which makes it safe to run from CI.

## Why look for a PM2 alternative at all?

Mostly because of overhead and speed. The Oxmgr project publishes [reproducible benchmarks against PM2](/benchmark), run on GitHub Actions and reported as the median of five runs:

| Metric | Oxmgr | PM2 |
| --- | --- | --- |
| Daemon memory, idle | 5.8 MB | 57 MB |
| Daemon memory, 100 processes | 7 MB | 144 MB |
| Daemon boot | 100.8 ms | 395.1 ms |
| Start 1 process | 3.9 ms | 184.0 ms |
| Crash detected and restarted (new PID visible) | 4.0 ms | 167.7 ms |

On a 1 GB VPS, 137 MB of supervisor overhead is real money. And a crash that is noticed in 4 ms instead of 168 ms means your load balancer sees a much shorter gap.

The other reason is that Oxmgr does not need Node.js. You can supervise a Python worker, a Go API and a Rust binary on a machine that has no JavaScript runtime installed at all.

## Getting started in two minutes

Install it with the package manager you already use:

```bash
npm install -g oxmgr
```

```bash
brew tap empellio/homebrew-tap
brew install oxmgr
```

Scoop, APT, AUR, Nix and prebuilt binaries are available too, see [Installation](/docs/installation).

Describe your services in an `oxfile.toml`:

```toml
version = 1

[defaults]
restart_policy = "on_failure"
max_restarts = 10
stop_timeout_secs = 5

[[apps]]
name = "api"
command = "node server.js"
cwd = "./services/api"
health_cmd = "curl -fsS http://127.0.0.1:3000/health"

[apps.env]
NODE_ENV = "production"
PORT = "3000"

[[apps]]
name = "worker"
command = "python worker.py"
cwd = "./services/worker"

[apps.env]
PYTHONUNBUFFERED = "1"
```

Then apply it and look at what is running:

```bash
oxmgr validate ./oxfile.toml
oxmgr apply ./oxfile.toml
oxmgr list
oxmgr logs api -f
oxmgr ui
```

`apply` is idempotent: it starts new processes, restarts the ones whose config changed and leaves the rest alone. Run it from your deploy pipeline as often as you like.

A nightly backup is one more block with a `schedule`:

```toml
[[apps]]
name = "nightly-backup"
command = "./scripts/backup.sh"
schedule = "0 3 * * *"   # every day at 03:00 UTC
```

And a Slack alert for crashes and failed jobs is a few lines in `notify.toml`:

```toml
[[channel]]
name = "ops"
type = "slack"
url = "https://hooks.slack.com/services/..."
events = ["crashed", "job_failed"]
```

## Security that most process managers skip

Here is a detail that is easy to overlook: a process manager's control channel usually listens on localhost, and **[localhost is not a security boundary](/blog/localhost-not-security-boundary)**. Every user on the machine can reach a local TCP port. If that port accepts commands without authentication, any local user can start processes as you.

Since version 0.7, Oxmgr authenticates both sides of every connection. The daemon creates a random 32-byte key, readable only by its user. On each connection the daemon first proves that it knows the key, and only then does the client send its request, signed with HMAC-SHA256 and bound to fresh nonces. A program squatting the port learns nothing, other users cannot control your daemon, and recorded traffic cannot be replayed.

The SDK implements this protocol in full, so you get the same guarantees without thinking about it.

## Meet oxmgr-sdk: control Oxmgr from Rust

The CLI is great for humans. Programs deserve something better than parsing its output. **[`oxmgr-sdk`](https://crates.io/crates/oxmgr-sdk)** is a typed, async Rust client built on tokio. It covers:

- **Every command**: start, stop, restart, reload, delete, pull, list, status and logs, returning typed `ManagedProcess` structs.
- **The live event stream**: crashes with stderr tails, restarts, health changes, job results and log lines as a Rust `Stream`, with automatic reconnects.
- **The HTTP API**, behind an optional feature: dashboard API, Prometheus metrics and pull webhooks, also through an HTTPS reverse proxy.

It finds the daemon exactly like the CLI does, using the same environment variables and defaults, and it validates options locally with the same rules as `oxmgr start`. A process started from Rust behaves exactly like one started from the terminal and shows up in `oxmgr list` and in the dashboard.

Add it to your project:

```bash
cargo add oxmgr-sdk
cargo add tokio --features macros,rt-multi-thread
cargo add futures-util
```

### Start a service and wait until it is healthy

```rust
use oxmgr_sdk::{Client, HealthCheck, RestartPolicy, StartOptions};

#[tokio::main]
async fn main() -> oxmgr_sdk::Result<()> {
    // Finds the daemon exactly like the oxmgr CLI does.
    let client = Client::new();

    let api = client
        .start(
            StartOptions::new("node server.js")
                .name("api")
                .cwd("/srv/api")
                .env("PORT", "3000")
                .restart_policy(RestartPolicy::Always)
                .health_check(HealthCheck::new("curl -fsS http://127.0.0.1:3000/health"))
                .wait_ready(true), // returns once the health check passes
        )
        .await?;

    println!("{} is {} with pid {:?}", api.name, api.status, api.pid);
    Ok(())
}
```

`wait_ready(true)` is the interesting part. The call only returns once the health check has passed, and the request deadline grows by the readiness timeout automatically. That is exactly what a blue-green deploy needs: start the new version under a new name, wait until it is ready, then stop the old one.

### React to crashes in real time

```rust
use futures_util::StreamExt;
use oxmgr_sdk::{BusEvent, Client, EventFilter, ReconnectPolicy};

let client = Client::new();
let mut events = Box::pin(client.subscribe(
    EventFilter::new()
        .event("process:crashed")
        .event("process:restarting"),
    ReconnectPolicy::default(), // survives daemon restarts
));

while let Some(event) = events.next().await {
    match event? {
        BusEvent::ProcessCrashed { process, data, .. } => {
            eprintln!("{} crashed with {:?}", process.name, data.exit_code);
            for line in data.stderr_tail {
                eprintln!("  | {line}");
            }
        }
        BusEvent::ProcessRestarting { process, data, .. } => {
            eprintln!("{} exited, restarting in {}s", process.name, data.delay_secs);
        }
        _ => {}
    }
}
```

The stream reconnects on its own when the daemon restarts, so this loop can run for months. Filtering happens inside the daemon, which keeps traffic low. Events from a newer daemon that this SDK version does not know arrive as `BusEvent::Unknown` instead of breaking your code.

Two details make this reliable in practice. First, the daemon waits for a process's stdout and stderr to drain before it publishes the exit, so the last line of a stack trace is never missing. Second, an unexpected exit produces `process:restarting` when the daemon is about to restart the process and `process:crashed` when it will not, so you can tell a blip from an outage.

### Wait for one specific event

```rust
use std::time::Duration;
use oxmgr_sdk::{EventFilter, StartOptions};

let online = client.wait_for(
    EventFilter::new().event("process:online").process("worker"),
    Duration::from_secs(15),
    |_| true,
);
let started = client.start(StartOptions::new("python worker.py").name("worker"));
let (event, process) = tokio::try_join!(online, started)?;
println!("{} online at {}", process.name, event.at());
```

Subscribing and acting at the same time with `try_join!` avoids the classic race where the event fires before you start listening.

### Errors you can actually handle

Every error has a stable `ErrorCode`, so you match on codes instead of message strings:

```rust
use oxmgr_sdk::ErrorCode;

match client.delete("old-worker").await {
    Ok(_) => {}
    Err(err) if err.code() == ErrorCode::ProcessNotFound => {} // already gone
    Err(err) => return Err(err),
}
```

Retries are handled for you, and they are safe. Every call runs in two phases. Failures while connecting and authenticating prove the daemon never saw the request, so they are retried with jittered backoff, even for `start` and `delete`. Once the request has been sent, a failure is never retried, so a `start` can never run twice by accident.

### Remote control over HTTP

With the `http` feature, `HttpClient` talks to the dashboard API, locally or through a reverse proxy:

```rust
use oxmgr_sdk::http::HttpClient;
use oxmgr_sdk::LogStream;

let api = HttpClient::builder()
    .base_url("https://ox.example.com")
    .basic_auth("admin", std::env::var("OXMGR_DASHBOARD_PASS").unwrap_or_default())
    .build()?;

let processes = api.list_processes().await?;
let tail = api.tail_logs("api", LogStream::Stderr, 200).await?;
api.restart("api").await?;
let prometheus_text = api.metrics().await?;
```

## What you can build with it

A few ideas that take an afternoon instead of a week:

- **A deploy tool** that starts the new release, waits for readiness, switches traffic and stops the old release, with rollback if the health check never passes.
- **A crash bot** for Slack, Teams or PagerDuty that posts the stack trace with every crash and groups restarts.
- **An internal admin panel** that lists services with CPU and memory, tails logs and restarts things, without giving people SSH.
- **A queue-based autoscaler** that starts and deletes workers depending on queue depth.
- **Integration tests** that run your app under a real supervisor and assert on its lifecycle.

## Built to be trusted

The SDK is tested end to end against a real Oxmgr daemon, not only against mocks: the full lifecycle, scheduled jobs, crashes with stderr tails, reconnects across daemon restarts, 64 concurrent calls, wrong and insecure keys, and interoperability with the CLI in both directions. A mock daemon covers the hostile cases: a squatter on the port, tampered responses, oversized frames and timeouts. CI runs on Linux, macOS and Windows, checks the minimum supported Rust version (1.88) and runs clippy in pedantic mode and `cargo-deny`.

Working on the SDK even turned up a real bug in the daemon: on a very fast crash, the last stderr line could miss the crash event. It is fixed, and the regression test runs in both projects.

## Get started

- Oxmgr on GitHub: https://github.com/Vladimir-Urik/OxMgr
- Documentation: /docs
- Rust SDK documentation: /sdk
- Crate: https://crates.io/crates/oxmgr-sdk
- API reference: https://docs.rs/oxmgr-sdk
- Benchmarks against PM2: /benchmark

If you are moving away from PM2, the [migration guide](/docs/pm2-migration) and `oxmgr import ./ecosystem.config.js` gets your existing setup running in minutes. And if you build something with the SDK, open an issue or a discussion on GitHub and tell us about it. A star on the repository helps more people find the project.

*Oxmgr is MIT licensed and built by [Empellio](https://github.com/empellio).*
