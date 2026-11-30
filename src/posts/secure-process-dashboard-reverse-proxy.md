---
title: "Expose a Process Dashboard Safely: Caddy or Nginx, HTTPS and Authentication"
description: Expose a process dashboard safely behind a Caddy or Nginx reverse proxy with HTTPS, WebSocket support, correct Host headers, authentication and IP allow-lists.
date: 2026-12-21
tags: [oxmgr, security, caddy, nginx, https, reverse-proxy, dashboard]
keywords: [expose process dashboard safely, caddy reverse proxy websocket, nginx reverse proxy websocket, nginx certbot https, secure admin dashboard reverse proxy, reverse proxy host header, tailscale admin dashboard, oxmgr dashboard https]
author: Oxmgr Team
---

# Expose a Process Dashboard Safely: Caddy or Nginx, HTTPS and Authentication

A process dashboard is an admin panel for your server. It shows every process, its logs and its environment, and it has buttons that stop and restart production. Exposing a process dashboard safely means treating it like any other admin interface: HTTPS only, real authentication, and ideally not reachable from the whole internet at all.

This guide uses the oxmgr web dashboard as the example. The pattern is the same for most self-hosted dashboards: keep the app on loopback, put Caddy or Nginx in front for TLS, pass the right headers through, and add a network restriction if you can.

## How the oxmgr dashboard is served

The dashboard is served by the oxmgr daemon on its HTTP API address, `OXMGR_API_ADDR`, which is loopback by default. The same address also serves the `/metrics` endpoint and `/pull/*` git webhooks. The dashboard and its `/api/*` routes are off unless the daemon runs with `OXMGR_DASHBOARD=1`.

The rules that matter for a reverse proxy, from the dashboard docs:

- Without credentials, the dashboard only answers on a loopback listener, and only to requests whose `Host` header is `localhost`, `127.0.0.1` or `[::1]`. This protects against DNS rebinding.
- When `OXMGR_API_ADDR` is not a loopback address, `OXMGR_DASHBOARD_USER` and `OXMGR_DASHBOARD_PASS` are required; without them it answers `403`.
- With credentials, the dashboard has its own sign-in screen and an `HttpOnly`, `SameSite=Strict` session cookie. The cookie is marked `Secure` when the proxy sends `X-Forwarded-Proto: https`.
- Live updates use a WebSocket at `/api/ws`. The upgrade requires an `Origin` that matches the `Host` header.
- The daemon itself speaks plain HTTP. TLS is the proxy's job.

The consequence: once a proxy forwards requests with your public domain in `Host`, the dashboard refuses them unless credentials are configured. That is intended. A dashboard reachable through a public domain must have a password, even behind a proxy.

## Step 1: Keep the daemon on loopback and set credentials

Pick an explicit address so the proxy config does not depend on a default. The docs only say the default is a high localhost port, so we choose our own here; any free port works:

```bash
OXMGR_API_ADDR=127.0.0.1:9900
```

If the daemon runs as a systemd user service (which is what `oxmgr service install` sets up on Linux, as `~/.config/systemd/user/oxmgr.service`), put the variables in an environment file readable only by you:

```bash
mkdir -p ~/.config/oxmgr
cat > ~/.config/oxmgr/dashboard.env <<'EOF'
OXMGR_DASHBOARD=1
OXMGR_API_ADDR=127.0.0.1:9900
OXMGR_DASHBOARD_USER=admin
OXMGR_DASHBOARD_PASS=replace-with-a-long-random-password
OXMGR_DASHBOARD_LABEL=PRODUCTION
EOF
chmod 600 ~/.config/oxmgr/dashboard.env
```

Generate the password with something like `openssl rand -base64 32`. Since 0.7 the password is always compared as plain text (in constant time); the old `{SHA256}` and `{SHA512}` hash formats are no longer accepted, so restricted file permissions are what protect it.

Load the file with a drop-in, so your change survives a reinstall of the unit:

```bash
systemctl --user edit oxmgr.service
```

```ini
[Service]
EnvironmentFile=%h/.config/oxmgr/dashboard.env
```

```bash
systemctl --user restart oxmgr.service
oxmgr ui web --no-open    # prints the dashboard URL
```

User services stop when you log out unless lingering is enabled for the user (`sudo loginctl enable-linger <user>`). The [system services docs](/docs/system-services) cover service installation on each platform, and [environment variables in production](/blog/nodejs-environment-variables-production) covers secret handling in general.

Check that nothing is listening publicly:

```bash
ss -ltnp | grep 9900
# LISTEN 0 1024 127.0.0.1:9900 ...
```

If you see `0.0.0.0:9900` or `*:9900`, stop and fix `OXMGR_API_ADDR` before going further.

## Step 2a: Caddy with automatic HTTPS

Caddy is the shortest path. It obtains and renews certificates from Let's Encrypt (or ZeroSSL) on its own, proxies WebSockets without extra configuration, passes the original `Host` header to the upstream by default, and sets `X-Forwarded-Proto`.

Point a DNS record such as `oxmgr.example.com` at the server, open ports 80 and 443, and write `/etc/caddy/Caddyfile`:

```text
oxmgr.example.com {
	encode gzip

	# Not needed by the dashboard; keep them off the public internet.
	@internal path /metrics /pull/*
	respond @internal 404

	reverse_proxy 127.0.0.1:9900
}
```

```bash
sudo systemctl reload caddy
```

The `@internal` block is optional. `/metrics` and `/pull/*` have their own secret, but if you do not need them through this domain, there is no reason to expose them. If you use git webhooks through this hostname, drop the `/pull/*` part.

Do not add `header_up Host ...` to rewrite the host. The default behaviour, passing the original `Host`, is what the dashboard expects.

## Step 2b: Nginx with certbot

With Nginx you write the WebSocket and header handling yourself. Put this in `/etc/nginx/sites-available/oxmgr` (or `/etc/nginx/conf.d/oxmgr.conf`):

```nginx
# WebSocket upgrade helper (http context)
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}

server {
    listen 80;
    server_name oxmgr.example.com;

    location = /metrics { return 404; }

    location / {
        proxy_pass http://127.0.0.1:9900;
        proxy_http_version 1.1;

        # The dashboard checks Host and Origin; pass the original Host.
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;

        # WebSocket upgrade for /api/ws
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;

        # Keep idle live-update connections open
        proxy_read_timeout 1h;
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/oxmgr /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d oxmgr.example.com
```

`certbot --nginx` obtains a certificate, adds the `listen 443 ssl` lines and certificate paths to this server block, and can add a redirect from HTTP to HTTPS (choose the redirect). After that, `$scheme` is `https` for real traffic, so the dashboard's session cookie gets the `Secure` flag. Renewal runs from the timer or cron job the certbot package installs; `sudo certbot renew --dry-run` checks it.

Two Nginx details that break dashboards in practice:

- **Without the Upgrade and Connection headers,** Nginx does not pass the WebSocket handshake, and the dashboard loads but never updates.
- **`$host` drops the port.** On the standard port 443 that is what you want, because the browser's `Origin` has no port either. If you serve the dashboard on a non-standard port such as 8443, use `proxy_set_header Host $http_host;` so the port is kept and still matches the `Origin` the browser sends.

For a broader look at proxy choices, see the [reverse proxy and process manager comparison](/blog/reverse-proxy-process-manager-comparison), and for a full server setup with Nginx, the [Node.js VPS setup guide](/blog/nodejs-vps-setup-nginx-ssl).

## Step 3: Restrict who can reach it

A password and TLS make the dashboard safe to expose. Not exposing it to everyone is better still. If you have fixed office or VPN egress addresses, allow only those.

Caddy:

```text
oxmgr.example.com {
	@denied not remote_ip 203.0.113.10 198.51.100.0/24
	respond @denied 403

	reverse_proxy 127.0.0.1:9900
}
```

Nginx, inside the `server` block:

```nginx
allow 203.0.113.10;
allow 198.51.100.0/24;
deny all;
```

If Caddy or Nginx sits behind another proxy or a CDN, the client address it sees is the CDN's, and you need the real-IP configuration for that provider first.

### Alternative: a VPN or an SSH tunnel instead of a public domain

For a dashboard that only a few people use, the safest public exposure is none.

- **SSH tunnel.** No proxy, no certificate, nothing exposed. On your laptop:

  ```bash
  ssh -N -L 9900:127.0.0.1:9900 deploy@your-server
  ```

  Then open `http://localhost:9900`. The `Host` header is `localhost`, which the dashboard accepts on a loopback listener, and the traffic is encrypted by SSH.

- **Tailscale or WireGuard.** Put the server and your devices on a private network. You can keep the dashboard on loopback and run Caddy or Nginx bound to the VPN interface address only, or bind `OXMGR_API_ADDR` to the VPN address directly. In the second case the address is not loopback, so credentials are required, and the traffic is plain HTTP inside the encrypted tunnel, so the cookie will not be marked `Secure`. Tailscale also offers `tailscale serve`, which can put HTTPS in front of a local port inside your tailnet; check its documentation for the exact syntax of your version, and make sure it passes the original `Host` header.

## What not to do

Some setups look like they work and are not safe:

- **Do not bind `OXMGR_API_ADDR=0.0.0.0:...` without TLS.** oxmgr requires credentials in that case, but they then travel as plain HTTP: the sign-in request, the session cookie and any Basic Auth header can be read by anyone on the path. Also check that your firewall would not have exposed the port anyway.
- **Do not rewrite `Host` to `127.0.0.1` or `localhost` in the proxy.** It might seem like a fix for the `403`, and that is the danger: if no credentials are configured, the dashboard then sees what looks like a local request, and your process list and logs become reachable for anyone who can reach the proxy. Pass the original `Host` and configure credentials instead.
- **Do not skip `X-Forwarded-Proto`.** Without it, the dashboard does not know the browser used HTTPS and does not mark the session cookie `Secure`.
- **Do not put the dashboard password in shell history or a world-readable unit file.** Use an environment file with mode `600`, as above.
- **Do not reuse the dashboard password.** It controls every process on the machine.

## Verify the result

From outside the server:

```bash
# HTTP should redirect to HTTPS
curl -sI http://oxmgr.example.com | head -n 3

# The API refuses unauthenticated requests
curl -s -o /dev/null -w '%{http_code}\n' https://oxmgr.example.com/api/processes

# With credentials (Basic Auth is accepted for scripts)
curl -s -u admin:your-password https://oxmgr.example.com/api/processes | head -c 200

# The dashboard port itself is not reachable
nc -vz -w 3 your-server-ip 9900
```

Then open the dashboard in a browser, sign in, and watch a process's live logs. If logs and the process table update, the WebSocket path works. In the browser's developer tools, the session cookie should show `HttpOnly`, `Secure` and `SameSite=Strict`. Five wrong passwords in a row should lock the login for 30 seconds.

For what the dashboard itself shows once it is running, see [the live process dashboard and event socket](/blog/live-process-dashboard-event-socket).

## FAQ

### How do I put a dashboard behind HTTPS with Caddy?

Point a domain at the server and write a site block with `reverse_proxy 127.0.0.1:<port>`. Caddy gets the certificate automatically, passes the original `Host` header, sets `X-Forwarded-Proto` and proxies WebSockets without extra settings.

### Why does my dashboard return 403 behind a reverse proxy?

The oxmgr dashboard rejects requests whose `Host` is not a loopback name unless `OXMGR_DASHBOARD_USER` and `OXMGR_DASHBOARD_PASS` are set. Configure credentials and keep passing the original `Host`; do not rewrite it to `localhost`.

### How do I proxy WebSockets with Nginx?

Use `proxy_http_version 1.1` and forward the `Upgrade` and `Connection` headers, usually with a `map` on `$http_upgrade`. Increase `proxy_read_timeout` so idle live connections are not cut after 60 seconds.

### Is an SSH tunnel enough for an admin dashboard?

For a small team, yes. `ssh -L` keeps the dashboard on loopback, encrypts the traffic and needs no public DNS, certificate or proxy. A VPN such as Tailscale or WireGuard is the next step up when several people need regular access.
