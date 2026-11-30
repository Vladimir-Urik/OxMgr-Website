---
title: "Making JSON and Colored Logs Readable: pino, structlog and ANSI Colors"
description: Read JSON logs and ANSI colored logs on a server without the noise. jq, pino-pretty, less -R, NO_COLOR, and how the oxmgr dashboard renders both for you.
date: 2026-12-24
tags: [logging, json, node.js, python, devops, oxmgr]
keywords: [readable json logs, ansi color codes in log files, pino-pretty, structlog json logs, jq parse json logs, less -R ansi colors, NO_COLOR environment variable, remove ansi escape codes from logs]
author: Oxmgr Team
---

# Making JSON and Colored Logs Readable

Production logs tend to end up in one of two unreadable shapes. Either every line is a dense JSON object from pino, winston, structlog, zap or slog, or the file is full of `[32m` and `[0m` fragments because something printed ANSI colors into a file instead of a terminal. This guide covers how to make JSON logs and colored logs readable: why each format exists, how to read them on a server with `jq`, `pino-pretty` and `less -R`, how the oxmgr web dashboard renders them, and when you should turn colors off.

## Why Applications Log JSON

Structured logging means every log line is a machine-readable record instead of a sentence. Most mature logging libraries do this by default or with one setting:

- **pino** (Node.js) writes one JSON object per line, with `level`, `time`, `pid`, `hostname` and `msg` fields.
- **winston** (Node.js) can do the same with `format.json()`.
- **structlog** (Python) renders events as JSON with `JSONRenderer`.
- **zap** (Go) has a production config that emits JSON.
- **slog** (Go standard library) ships a `JSONHandler`.

A typical pino line looks like this:

```json
{"level":30,"time":1798103400123,"pid":4121,"hostname":"web-1","req":{"method":"POST","url":"/api/orders"},"orderId":"ord_812","msg":"order created"}
```

That is great for machines. Loki, Elasticsearch, Datadog and `jq` can filter on `orderId` or `level` without fragile regular expressions. It is less great for a human at 2am, because the one field you care about is buried in the middle of a 300 character line. If you want the background on structured logging and rotation, see [Node.js log management in production](/blog/nodejs-log-management).

## Why ANSI Colors End Up in Log Files

ANSI escape sequences are how a program tells a terminal to change color. `ESC[31m` switches to red, `ESC[1m` to bold, `ESC[0m` resets. A terminal interprets them. A file just stores the bytes.

Most color libraries check whether stdout is a TTY and turn colors off when it is not. That check fails or is bypassed more often than you would expect:

- **`FORCE_COLOR` is set** somewhere, often copied from a CI config, so chalk-based tools color unconditionally.
- **The logger colors without checking.** Some framework loggers, such as the default NestJS logger, color their output unless `NO_COLOR` is set.
- **A dev formatter runs in production.** `pino-pretty` used as a transport, or structlog's `ConsoleRenderer`, left enabled because the same config runs everywhere.
- **The ESC byte gets stripped in transit.** Some log pipelines drop the non-printable `ESC` character, leaving bare sequences like `[1;31mFATAL[0m` in the text.

The result is a log file where a stack trace reads like `[31mError[39m: connect ECONNREFUSED`.

## Reading JSON Logs on a Server

### jq: filter and reshape

`jq` is the standard tool. Pretty-print a whole file:

```bash
jq . app.out.log
```

Show only the fields you care about, one line per entry:

```bash
jq -r '"\(.time) \(.level) \(.msg)"' app.out.log
```

Filter by level (pino uses numbers: 40 is warn, 50 is error, 60 is fatal):

```bash
jq -c 'select(.level >= 50)' app.out.log
```

Real log files usually mix JSON with plain lines, for example a startup banner or a crash trace printed by the runtime. Plain `jq` stops at the first line it cannot parse. Read raw lines and try to parse each one instead:

```bash
jq -R 'fromjson? // .' app.out.log
```

Lines that are valid JSON are parsed, everything else is passed through as a string. To follow a live process managed by oxmgr:

```bash
oxmgr logs api -f | jq -R 'fromjson? // .'
```

### pino-pretty: the human view for pino

`pino-pretty` turns pino lines into colored, aligned output. Pipe into it rather than enabling it inside the app, so production keeps writing JSON:

```bash
npx pino-pretty < app.out.log
oxmgr logs api -f | npx pino-pretty
```

Useful options:

```bash
npx pino-pretty --translateTime SYS:standard --ignore pid,hostname < app.out.log
```

### structlog: JSON in production, console in development

For Python, structlog lets you choose the renderer. A common pattern is to pick based on whether stdout is a terminal:

```python
import sys
import structlog

renderer = (
    structlog.dev.ConsoleRenderer()
    if sys.stdout.isatty()
    else structlog.processors.JSONRenderer()
)

structlog.configure(
    processors=[
        structlog.processors.add_log_level,
        structlog.processors.TimeStamper(fmt="iso"),
        renderer,
    ]
)

log = structlog.get_logger()
log.info("order created", order_id="ord_812")
```

Under a process manager stdout is a pipe, not a TTY, so you get JSON. In your terminal you get colors. The same `jq` commands then work for Python and Node.js services alike.

### less -R: read colored logs as colors

If a log file already contains ANSI codes, `less` shows them as `ESC[31m` by default. The `-R` flag passes color sequences through to your terminal:

```bash
less -R app.err.log
```

If you just want them gone, strip them with `sed`:

```bash
sed -E 's/\x1b\[[0-9;]*[A-Za-z]//g' app.err.log > app.err.clean.log
```

That pattern works with GNU sed. On macOS, `perl -pe 's/\e\[[0-9;]*[A-Za-z]//g'` is the portable choice. Neither handles the stripped-ESC case, where only `[31m` is left, which is one reason a viewer that understands both forms is useful.

## Colored and JSON Logs in the oxmgr Web Dashboard

oxmgr 0.7.0 reworked the log viewer in the web dashboard so that both kinds of logs are readable without leaving the browser. If you have not enabled the dashboard yet, start the daemon with it switched on and open it:

```bash
OXMGR_DASHBOARD=1 oxmgr daemon run
oxmgr ui web
```

Click a process to open its drawer. The log viewer lives there.

### ANSI colors, including stripped sequences

The viewer renders ANSI colors instead of printing them:

- the 16 standard and bright colors
- the 256 color palette
- truecolor (24 bit RGB)
- bold

It also recognises sequences whose ESC byte was stripped in transit, so `[1;31mFATAL[0m` shows a bold red `FATAL` rather than garbage. The parser is careful about what it treats as a code. Only a bracket, digits and a final `m` count, and not when the bracket closes, so ordinary log text like `[Nest]`, `[5m]`, `[10s]` or `[2h]` stays as written. An earlier version swallowed those; 0.7.0 fixed it.

### JSON detection with colored keys and values

When a line is a JSON object, the viewer detects it and colors keys and values so the structure is visible at a glance. Strings, numbers, booleans and nulls get different colors, which makes it much easier to spot the `"level":50` or the `"err"` object in a long pino line.

### Pretty JSON switch and click to expand

There is a global **Pretty JSON** switch that pretty-prints every JSON line across multiple indented lines. It is **off by default**, on purpose: applications that log every line as JSON (pino, winston, structlog) would otherwise turn a screen of 40 entries into a screen of 3. With the switch off, each entry stays on one line, and you **click a single line** to expand it into indented form. Click again to collapse it. In practice that is how you read JSON logs: scan the one-line view, expand the entry that looks wrong.

### Filter matches the visible text

The filter box matches the text you see on screen, not the raw bytes. Searching for `INFO request` finds a line where `INFO` is printed in color, even though the raw line has escape codes between the two words. With plain `grep` on the file, that search would miss.

### Wrap, Follow, Timestamps and the stream switch

The toolbar has four toggles plus a stream switch:

- **Wrap** wraps long lines instead of scrolling sideways.
- **Follow** keeps the view pinned to the newest line as output arrives.
- **Timestamps** shows or hides the time next to each line.
- **Pretty JSON** as described above.
- **stdout / stderr** switches between the two streams. A crashed process opens on stderr, since that is where the stack trace usually is.

The toggles are remembered in the browser, so you set them once. The viewer keeps the most recent 5000 lines. The same drawer has a fullscreen mode (Esc leaves it) for long traces.

For crashes specifically, the dashboard's error banner and the process details now show plain text instead of raw color codes. If you mostly debug from stderr, [debugging crashes with the stderr tail](/blog/debug-crashes-stderr-tail) covers that workflow.

## When to Disable Colors in Production

Colors in log files are not always wrong. The question is who reads the logs.

### Turn colors off when machines read the logs

If logs are shipped to Loki, Elasticsearch, CloudWatch or any search tool, escape codes are noise. They break exact-match queries, inflate storage, and show up as garbage in alerts. Most tools honour one of two environment variables:

- **`NO_COLOR`**: an informal standard. When it is set to any non-empty value, compliant programs do not emit color.
- **`FORCE_COLOR=0`**: understood by chalk and the `supports-color` family used by many Node.js tools.

Set both in your oxfile for services whose logs leave the box:

```toml
[[apps]]
name = "api"
command = "node dist/server.js"

[apps.env]
NO_COLOR = "1"
FORCE_COLOR = "0"
NODE_ENV = "production"
```

See the [configuration reference](/docs/configuration) for all oxfile fields. If you ship logs to Grafana, [shipping logs to Loki](/blog/ship-logs-to-loki-grafana) shows the rest of the pipeline.

Also remove dev formatters from the production path. Run `pino-pretty` as a pipe when you read logs, not as a transport inside the service, and let structlog choose `JSONRenderer` when stdout is not a TTY.

### Keep colors when people read the logs

On a small server where the main readers are you and the oxmgr dashboard or `less -R`, colors help. Red errors and yellow warnings are faster to spot than numeric levels. Since the dashboard renders ANSI and the filter matches visible text, colored output costs you little there. A reasonable split:

| Situation | Colors | Format |
| --- | --- | --- |
| Logs shipped to a search backend | off (`NO_COLOR=1`) | JSON |
| Single VPS, read in dashboard or terminal | optional | JSON or text |
| Local development | on | pretty console |
| CI output | on, if the CI renders ANSI | text |

The one thing to avoid is mixing: colored text inside JSON string values (for example a colored message passed to a JSON logger). That breaks both `jq` filtering and color rendering.

## A Quick Checklist

1. Log JSON in production with pino, structlog, zap or slog.
2. Read it with `jq -R 'fromjson? // .'` or `pino-pretty` as a pipe.
3. Use `less -R` for files that already contain colors.
4. Set `NO_COLOR=1` and `FORCE_COLOR=0` for services whose logs go to a search backend.
5. Use the oxmgr dashboard log viewer for day to day reading: one line per entry, click to expand, filter on what you see.

## FAQ

### How do I remove ANSI escape codes from a log file?

Use `sed -E 's/\x1b\[[0-9;]*[A-Za-z]//g' file.log` with GNU sed, or `perl -pe 's/\e\[[0-9;]*[A-Za-z]//g' file.log` on macOS. To stop them at the source, set `NO_COLOR=1` (and `FORCE_COLOR=0` for chalk-based tools) in the environment of the process.

### How do I make pino JSON logs readable?

Pipe them through `pino-pretty`: `npx pino-pretty < app.log`, or `oxmgr logs api -f | npx pino-pretty` for live output. Keep pino writing JSON in production and only prettify when reading.

### Why does my log file show [32m and [0m?

Those are ANSI color codes whose ESC byte was dropped somewhere in the pipeline. A program wrote colors even though its output was not a terminal, usually because `FORCE_COLOR` is set or the logger colors unconditionally. The oxmgr dashboard renders them as colors anyway, and `NO_COLOR=1` stops them.

### How do I read JSON logs with jq when some lines are not JSON?

Use `jq -R 'fromjson? // .' app.log`. The `-R` flag reads raw lines, `fromjson?` parses the ones that are JSON, and `// .` passes the rest through unchanged. For more jq recipes against oxmgr output, see [scripting oxmgr with JSON and jq](/blog/process-manager-json-jq-scripting).
