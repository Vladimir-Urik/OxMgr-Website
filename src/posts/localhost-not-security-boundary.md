---
title: "Localhost Is Not a Security Boundary: How Local Daemons Get Abused (and How Oxmgr 0.7 Locks Its IPC)"
description: Localhost is not a security boundary. See how unauthenticated local daemons get abused and how oxmgr 0.7 secures its IPC with a per-install key and HMAC.
date: 2026-12-18
tags: [security, oxmgr, ipc, linux, devops, localhost]
keywords: [localhost security boundary, local daemon security, dns rebinding localhost, unauthenticated localhost service, ipc authentication hmac, port squatting attack, localhost port security, secure local daemon]
author: Oxmgr Team
---

# Localhost Is Not a Security Boundary: How Local Daemons Get Abused (and How Oxmgr 0.7 Locks Its IPC)

"It only listens on 127.0.0.1" is one of the most common justifications for shipping a daemon without authentication. It feels safe: the port is not reachable from the internet, so who could talk to it? The honest answer is: quite a lot of things. Localhost is not a security boundary between users, between containers, or between your browser and the services on your machine.

This post walks through the ways unauthenticated local daemons get abused, and then shows exactly what oxmgr 0.7 changed to close those gaps in its own CLI to daemon channel, plus the protections the web dashboard has had since 0.6.

## Why localhost is not a security boundary

A loopback address restricts who can reach a port by network location. It says nothing about who is asking. Every one of the following is "on localhost".

### Other local users

A TCP port bound to `127.0.0.1` is reachable by every process on the machine, regardless of which user runs it. Unlike a Unix domain socket, which has file permissions, a TCP listener has no notion of ownership. On a shared server, a CI runner, a university machine, or a VPS where several services run as separate users (as they should, see [running Node.js as a non-root user](/blog/run-nodejs-as-non-root)), any of those users can connect.

If the daemon behind that port executes commands on request, every local user can execute commands as the daemon's user. That turns a careful separation of service accounts into decoration.

### Containers sharing the host network

A container started with host networking (for example `docker run --network host`) shares the host's network namespace, including the loopback interface. Its `127.0.0.1` is the host's `127.0.0.1`. A compromised container in that mode can reach every loopback-only service on the host, even though the container's processes are not host users at all.

### SSRF from your own web apps

If any application on the server has a server-side request forgery bug (a "fetch this URL for me" feature that does not validate the target), an attacker on the internet can make it send requests to `http://127.0.0.1:<port>/`. Loopback-only HTTP services are the classic SSRF target for exactly this reason.

### Browsers and DNS rebinding

Your browser runs on localhost too, and it executes code from every site you visit. For HTTP services this opens two attacks:

- **Cross-site requests.** A malicious page can send simple requests (a form `POST`, an image load) to `http://127.0.0.1:<port>`. The page cannot read the response because of the same-origin policy, but the request still arrives and is still executed. If the local service performs actions on such requests, that is a cross-site request forgery against localhost.
- **DNS rebinding.** The attacker's domain first resolves to the attacker's server, which serves a page. Then the DNS record is switched to `127.0.0.1` with a short TTL. The browser still considers the page and the domain the same origin, so scripts on the page can now send requests to your local service and read the responses. The one thing that gives it away is the `Host` header, which still contains the attacker's domain.

Browsers have started restricting requests from public sites to private addresses, but support and enforcement differ between browsers and versions. A local HTTP service should not depend on it.

### Port squatting

The last attack runs in the opposite direction. If a daemon's port number is predictable and the daemon is not running yet (after a reboot, after a crash, before the service manager starts it), another local user can bind that port first. Now the clients connect to the impostor. Every request the client sends goes to the attacker, including whatever secrets the requests carry, and the impostor can return fake answers.

Authentication on the server alone does not fix this. The client also has to verify that it is talking to the real server before it sends anything sensitive.

## What was wrong with oxmgr's IPC before 0.7

oxmgr's CLI talks to the daemon over a TCP port on `127.0.0.1`. The port number follows from the UID, so it is predictable. Before 0.7, the daemon ran any request it received. The v0.7.0 changelog is direct about the consequences:

- another local user, or a container sharing the host network, could start arbitrary commands as the daemon's user, stop or delete processes, or shut the daemon down;
- a process that took the port before the daemon started received every request the CLI sent, including the environment variables of started processes;
- the daemon buffered a request of unbounded size: a client that sent data without a newline made the daemon's memory grow with every byte (sending 512 MB raised it from 13 MB to over 500 MB).

That is the full list of localhost risks above (other users, host-network containers, port squatting, resource exhaustion), in one daemon.

## How oxmgr 0.7 authenticates its IPC

The fix makes both sides prove knowledge of a shared secret before anything useful happens.

### A per-installation key

On first use, oxmgr creates a random key in `<OXMGR_HOME>/daemon.key` with mode `0600`, readable only by the owning user. If the key file is accessible to other users, oxmgr refuses it, because whoever can read the key can control the daemon. Other local users cannot read the key, so they cannot authenticate, even though they can still open a TCP connection to the port.

### Challenge and response, server first

Each connection runs a four-step handshake based on HMAC-SHA256 with fresh random nonces from both sides:

```text
1. CLI    -> daemon : hello, client nonce
2. daemon -> CLI    : hello, server nonce, proof = HMAC(key, "server-hello", nonces)
3. CLI    -> daemon : request body, proof = HMAC(key, "request", nonces, body)
4. daemon -> CLI    : response body, proof = HMAC(key, "response", nonces, body)
```

The order matters:

- **The daemon proves itself first.** The CLI sends its request only after the daemon has shown that it knows the key. A process squatting the port cannot produce that proof, so it learns nothing: no commands, no environment variables. The CLI reports that the address is held by a process that does not answer as an oxmgr daemon.
- **The client proves itself before anything runs.** The daemon executes a request only after verifying the CLI's proof. Another local user, a host-network container or an SSRF request cannot produce it.
- **Every request and response is signed for that connection.** Because the HMAC covers both nonces and the body, a captured message cannot be replayed on another connection, and a modified body fails verification in either direction.

The HMAC input is length-prefixed, so two different sequences of fields can never produce the same input to the MAC.

### Limits against resource exhaustion

Authentication does not help if an attacker can exhaust the daemon before the handshake completes. 0.7 adds hard limits:

- the handshake frame is capped at 1 KiB and a request at 1 MiB, and longer lines are rejected without being buffered;
- the handshake and the request must arrive within 10 seconds;
- at most 64 clients can be in that phase at once.

An unauthenticated peer can therefore hold at most a bounded amount of memory and connection slots for a bounded time.

### What this does and does not cover

To be precise about the scope:

- The protocol authenticates and integrity-protects messages. It does not encrypt them. On loopback that is a reasonable trade-off, since reading another user's loopback traffic requires root.
- Anyone who can read `daemon.key` can control the daemon. That is the owning user and root, both of whom could control the daemon's processes anyway.
- This is about the IPC channel between the CLI and the daemon. The optional HTTP API (`/metrics`, `/pull/*` webhooks, the web dashboard) has its own authentication, covered below.

### Upgrading

The IPC protocol change is breaking: a 0.7 CLI cannot talk to a daemon started by an older release. After upgrading, run this once:

```bash
oxmgr daemon stop
```

It falls back to the old protocol just to stop a leftover daemon, and the next command starts the new one. Scripts that spoke the line-delimited JSON protocol to the daemon port directly must use the CLI instead. If you want machine-readable output, `oxmgr list --json` is the supported route (see [scripting oxmgr with JSON and jq](/blog/process-manager-json-jq-scripting)). Installation and upgrade steps are in the [installation docs](/docs/installation).

## The dashboard: an HTTP service on localhost

The web dashboard, added in 0.6.0, is exactly the kind of local HTTP service that browsers and DNS rebinding can reach, so it was built with those attacks in mind. It is off by default and only enabled with `OXMGR_DASHBOARD=1`. Its protections, from the 0.6.0 changelog and the dashboard docs:

- **Host header checks.** Without credentials configured, the dashboard only answers on a loopback listener, and only to requests whose `Host` is `localhost`, `127.0.0.1` or `[::1]`. A DNS rebinding page arrives with the attacker's domain in `Host` and gets a `403`.
- **Credentials required off loopback.** When `OXMGR_API_ADDR` is not a loopback address, `OXMGR_DASHBOARD_USER` and `OXMGR_DASHBOARD_PASS` are required; otherwise the dashboard answers `403`.
- **HttpOnly session cookie.** Signing in sets an `HttpOnly`, `SameSite=Strict` cookie valid for 12 hours. Scripts on the page cannot read it, and cross-site requests do not carry it. Behind a TLS proxy that sends `X-Forwarded-Proto: https`, the cookie is also marked `Secure`.
- **CSRF guards.** `POST` requests require an `X-Oxmgr-Request` header, which a cross-origin page cannot send without a CORS preflight, and a same-origin `Origin` when the browser sends one. The WebSocket upgrade requires a same-origin `Origin`, which blocks cross-site WebSocket hijacking.
- **Sign-in throttling.** Five failed sign-ins within a minute lock the login for 30 seconds.
- **Constant-time comparison.** Credentials are checked in constant time, so response timing does not leak how much of a guess was right. Since 0.7, both the user name and the password are compared this way, and the password is always plain text (the old `{SHA256}` and `{SHA512}` hash formats were removed); keep it in a service environment file with restricted permissions.
- **Framing and content.** Pages are served with `X-Frame-Options: DENY` and a Content-Security-Policy without inline scripts, and the dashboard loads nothing from other hosts.

If you want the dashboard reachable from outside the machine, keep it on loopback and put a TLS reverse proxy in front. The details, including why the proxy must pass the original `Host` header, are in [exposing a process dashboard safely](/docs/web-dashboard).

## A checklist for any local daemon

Whether you write daemons or just run them, these questions catch most of the problems above:

1. **Who can connect?** If it is a TCP port, assume every local user and every host-network container can. Prefer a Unix socket with tight permissions where the platform allows, or authenticate every connection.
2. **Does the client verify the server?** If the port is predictable and the client sends secrets, port squatting is a real risk.
3. **Is it HTTP?** Then check the `Host` header, require a custom header or token for state-changing requests, and check `Origin` on WebSocket upgrades.
4. **Are reads bounded?** Every read from an unauthenticated peer needs a size cap and a deadline.
5. **Where does the secret live?** A key file must be readable only by its owner, and the software should refuse it otherwise.

## FAQ

### Is a service bound to 127.0.0.1 safe from other users?

No. Any process on the machine can connect to a TCP port on `127.0.0.1`, whatever user it runs as. Loopback binding keeps remote hosts out; it does not separate local users. Use authentication or a Unix socket with file permissions.

### What is a DNS rebinding attack on localhost?

A malicious site points its domain at `127.0.0.1` after the page has loaded, so the browser lets the page's scripts talk to a local service as if it were the same origin. Local HTTP services defend against it by rejecting requests whose `Host` header is not a loopback name.

### Do I need to do anything after upgrading oxmgr to 0.7?

Run `oxmgr daemon stop` once so the old daemon exits; the next CLI command starts a 0.7 daemon and creates `daemon.key` if needed. If you had scripts talking to the daemon port directly, switch them to the CLI, for example `oxmgr list --json`.

### Is the oxmgr IPC traffic encrypted?

No. It is authenticated and signed with HMAC-SHA256, which prevents unauthorized requests, replay and tampering. The traffic stays on the loopback interface, which other users cannot read without root.
