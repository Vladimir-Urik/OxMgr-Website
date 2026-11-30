<script lang="ts">
	import CodeBlock from '$lib/components/CodeBlock.svelte';
	import { isPublished } from '$lib/posts';

	const guides = [
		{ slug: 'built-in-crash-alerts-slack-discord-telegram', title: 'Crash alerts for Slack, Discord and Telegram' },
		{ slug: 'ntfy-push-alerts-server-crashes', title: 'Push notifications to your phone with ntfy' },
		{ slug: 'process-events-webhook-automation', title: 'Send process events to n8n or Home Assistant' },
		{ slug: 'crash-alerts-slack-discord', title: 'Build your own alerts from the event socket' }
	].filter((guide) => isPublished(guide.slug));

	const config = `# notify.toml in the oxmgr home directory
host = "prod-eu-1"                          # name of this machine in messages
dashboard_url = "https://ops.example.com"   # link added to every message
cooldown_secs = 60                          # quiet time per process and event

[[channel]]
name = "ops"
type = "slack"
url = "https://hooks.slack.com/services/T000/B000/XXXX"

[[channel]]
name = "dev"
type = "discord"
url = "https://discord.com/api/webhooks/000/XXXX"
events = ["crashed", "errored", "job_failed", "job_succeeded"]

[[channel]]
name = "on-call phone"
type = "ntfy"
url = "https://ntfy.sh/my-private-topic"
processes = ["api-*", "payments-*"]

[[channel]]
name = "telegram"
type = "telegram"
bot_token = "123456:ABC..."
chat_id = "-1001234567890"

[[channel]]
name = "audit"
type = "webhook"
url = "https://example.com/hooks/oxmgr"
headers = { "Authorization" = "Bearer my-secret" }`;

	const test = `oxmgr notify list                                   # channels and what they receive
oxmgr notify test                                   # sample crash to every channel
oxmgr notify test --channel dev --event job_failed  # one channel, another sample`;

	const payload = `{
  "source": "oxmgr",
  "version": "0.7.0",
  "event": "crashed",
  "title": "api-gateway crashed",
  "host": "prod-eu-1",
  "at": 1796061885,
  "process": {
    "id": 7,
    "name": "api-gateway",
    "namespace": "prod",
    "command": "node dist/server.js",
    "cwd": "/srv/api"
  },
  "facts": { "Exit code": "1", "Uptime": "3h 12m", "Restarts": "2", "Namespace": "prod" },
  "stderr_tail": ["Error: connect ECONNREFUSED 10.0.0.12:5432"],
  "dashboard_url": "https://ops.example.com"
}`;

	const channels = [
		{ type: 'slack', needs: 'url (incoming webhook)', notes: 'Color-coded attachment with fields, stderr block and a dashboard link.' },
		{ type: 'discord', needs: 'url (channel webhook)', notes: 'Embed with color, inline fields, stderr block and timestamp.' },
		{ type: 'telegram', needs: 'bot_token, chat_id', notes: 'HTML message through the Bot API.' },
		{ type: 'ntfy', needs: 'url (topic URL)', notes: 'Push to phones: title, priority 5 for failures, tags. Self-hosted or ntfy.sh.' },
		{ type: 'webhook', needs: 'url', notes: 'JSON POST to any endpoint; add headers for a token.' }
	];

	const events = [
		{ key: 'crashed', when: 'a process exited unexpectedly and will not be restarted', def: true },
		{ key: 'errored', when: 'a process hit its crash-loop limit or failed to restart', def: true },
		{ key: 'unhealthy', when: 'a health check started failing (once, until it recovers)', def: true },
		{ key: 'job_failed', when: 'a run of a scheduled job failed', def: true },
		{ key: 'recovered', when: 'a failing health check passes again', def: false },
		{ key: 'restarting', when: 'oxmgr is about to restart a process after an exit', def: false },
		{ key: 'job_succeeded', when: 'a run of a scheduled job finished successfully', def: false }
	];
</script>

<svelte:head>
	<title>Notifications: Oxmgr Docs</title>
	<meta name="description" content="Send Oxmgr crash, health check and failed job alerts to Slack, Discord, Telegram, ntfy or any webhook, with the exit code and stderr, configured in notify.toml." />
	<link rel="canonical" href="https://oxmgr.empellio.com/docs/notifications" />
	<meta property="og:title" content="Oxmgr Notifications" />
	<meta property="og:description" content="Crash and job alerts to Slack, Discord, Telegram, ntfy and webhooks, built into the Oxmgr daemon." />
	<meta property="og:url" content="https://oxmgr.empellio.com/docs/notifications" />
</svelte:head>

<div class="mb-10 sm:mb-12">
	<p class="section-label">Documentation</p>
	<h1 class="section-title text-3xl sm:text-4xl lg:text-5xl mb-4">Notifications</h1>
	<p class="text-zinc-400 text-base sm:text-lg leading-relaxed max-w-2xl">
		Oxmgr tells you when a process crashes, gives up restarting, starts failing its health check, or a scheduled job fails.
		Messages go to Slack, Discord, Telegram, ntfy or any HTTP endpoint and carry the exit code and the stderr that explains it.
	</p>
</div>

<div class="space-y-12">
	<div>
		<h2 class="doc-heading">Configure channels</h2>
		<p class="doc-text mb-4">
			Create <code class="code-inline">notify.toml</code> in the Oxmgr home directory (<code class="code-inline">OXMGR_HOME</code>;
			by default <code class="code-inline">~/.local/share/oxmgr</code> on Linux, <code class="code-inline">~/Library/Application Support/oxmgr</code>
			on macOS, <code class="code-inline">%LOCALAPPDATA%\oxmgr</code> on Windows). The daemon re-reads it when it changes, so no restart is needed.
		</p>
		<CodeBlock code={config} language="toml" filename="notify.toml" />
		<p class="doc-text mt-4">
			The file contains webhook URLs and tokens: keep it readable only by you, for example with <code class="code-inline">chmod 600 notify.toml</code>.
			<code class="code-inline">host</code> defaults to <code class="code-inline">OXMGR_DASHBOARD_LABEL</code>, then the machine's host name.
		</p>
	</div>

	<div>
		<h2 class="doc-heading">Channel types</h2>
		<div class="card overflow-x-auto">
			<table class="w-full text-sm min-w-[560px]">
				<thead>
					<tr class="border-b border-zinc-800 bg-zinc-900/50">
						<th class="text-left px-4 py-3 font-mono text-zinc-400 font-medium text-xs">type</th>
						<th class="text-left px-4 py-3 font-mono text-zinc-400 font-medium text-xs">Needs</th>
						<th class="text-left px-4 py-3 font-mono text-zinc-400 font-medium text-xs">Message</th>
					</tr>
				</thead>
				<tbody>
					{#each channels as row}
						<tr class="border-b border-zinc-800/60 last:border-0">
							<td class="px-4 py-3 font-mono text-rust text-xs whitespace-nowrap align-top">{row.type}</td>
							<td class="px-4 py-3 font-mono text-zinc-300 text-xs align-top">{row.needs}</td>
							<td class="px-4 py-3 text-zinc-400 text-sm">{row.notes}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<p class="doc-text mt-4">
			Every channel can add <code class="code-inline">headers</code> (an ntfy access token, a webhook secret), limit
			<code class="code-inline">events</code>, and limit <code class="code-inline">processes</code> by name, where
			<code class="code-inline">*</code> matches any text (<code class="code-inline">"api-*"</code>, <code class="code-inline">"*-worker"</code>).
		</p>
	</div>

	<div>
		<h2 class="doc-heading">Events</h2>
		<div class="card overflow-x-auto">
			<table class="w-full text-sm min-w-[520px]">
				<thead>
					<tr class="border-b border-zinc-800 bg-zinc-900/50">
						<th class="text-left px-4 py-3 font-mono text-zinc-400 font-medium text-xs">events value</th>
						<th class="text-left px-4 py-3 font-mono text-zinc-400 font-medium text-xs">Sent when</th>
						<th class="text-left px-4 py-3 font-mono text-zinc-400 font-medium text-xs">Default</th>
					</tr>
				</thead>
				<tbody>
					{#each events as row}
						<tr class="border-b border-zinc-800/60 last:border-0">
							<td class="px-4 py-3 font-mono text-rust text-xs whitespace-nowrap align-top">{row.key}</td>
							<td class="px-4 py-3 text-zinc-400 text-sm">{row.when}</td>
							<td class="px-4 py-3 text-sm {row.def ? 'text-emerald-400' : 'text-zinc-600'}">{row.def ? 'yes' : 'no'}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<p class="doc-text mt-4">
			Repeats about the same process and event are held back for <code class="code-inline">cooldown_secs</code> (60 by default), so a
			crash loop does not flood a channel. A health check that keeps failing alerts once until it recovers.
		</p>
	</div>

	<div>
		<h2 class="doc-heading">Test the setup</h2>
		<CodeBlock code={test} language="bash" filename="terminal" />
		<p class="doc-text mt-3">
			Failed deliveries are logged by the daemon (<code class="code-inline">notification to &lt;channel&gt; failed</code>) and are not retried.
		</p>
	</div>

	<div>
		<h2 class="doc-heading">What a message contains</h2>
		<ul class="space-y-2 text-zinc-400 text-sm list-disc pl-5">
			<li>the process name, what happened, the machine name and the command</li>
			<li>exit code, signal, uptime, restart count and namespace; for jobs the duration, trigger and next run</li>
			<li>the last lines the process wrote to stderr: stack traces, panics, tracebacks</li>
			<li>a link to the dashboard when <code class="code-inline">dashboard_url</code> is set</li>
		</ul>
	</div>

	<div>
		<h2 class="doc-heading">Webhook payload</h2>
		<p class="doc-text mb-4">
			<code class="code-inline">type = "webhook"</code> posts this JSON, so you can feed n8n, Home Assistant or your own API:
		</p>
		<CodeBlock code={payload} language="json" filename="POST body" />
	</div>

	{#if guides.length}
		<div class="border border-zinc-800/70 rounded bg-zinc-900/30 px-5 py-4">
			<h3 class="text-sm font-semibold text-zinc-300 mb-2">Guides</h3>
			<ul class="space-y-1.5 text-sm">
				{#each guides as guide}
					<li><a href="/blog/{guide.slug}" class="text-zinc-300 hover:text-white underline underline-offset-2">{guide.title}</a></li>
				{/each}
			</ul>
		</div>
	{/if}
</div>
