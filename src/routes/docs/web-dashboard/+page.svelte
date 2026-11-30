<script lang="ts">
	import CodeBlock from '$lib/components/CodeBlock.svelte';
	import { isPublished } from '$lib/posts';

	const enable = `# start the daemon with the dashboard on
OXMGR_DASHBOARD=1 oxmgr daemon run

# open it in your browser
oxmgr ui web

# or only print the URL (useful over SSH)
oxmgr ui web --no-open`;

	const credentials = `export OXMGR_DASHBOARD=1
export OXMGR_API_ADDR="0.0.0.0:9900"
export OXMGR_DASHBOARD_USER="admin"
export OXMGR_DASHBOARD_PASS="use-a-long-random-password"
oxmgr daemon run`;

	const label = `export OXMGR_DASHBOARD_LABEL="production"
export OXMGR_DASHBOARD_LABEL_COLOR="#ef4444"`;

	const sshTunnel = `# on your laptop: forward the dashboard port from the server
ssh -L 9900:127.0.0.1:9900 you@your-server
# then open http://127.0.0.1:9900 locally`;

	const views = [
		{
			src: '/dashboard/overview.jpg',
			title: 'Overview',
			text: 'Running and failing processes, live CPU and memory, a table grouped by namespace with status filters and search (press /). Crashed processes show their last error inline; scheduled jobs show when they run next.'
		},
		{
			src: '/dashboard/logs.jpg',
			title: 'Live logs',
			text: 'stdout and stderr stream in as they are written, with ANSI colors (16, 256 and truecolor). JSON lines get colored keys and values; turn on Pretty JSON or click a line to expand it. Filter, Follow, Wrap and Timestamps are remembered per browser.'
		},
		{
			src: '/dashboard/history.jpg',
			title: 'History and job runs',
			text: 'The History tab is a timeline of starts, stops, crashes (with their stderr), restarts, health changes and job runs. For a scheduled job it adds the schedule, the next run, the success rate and a chart of the last runs.'
		},
		{
			src: '/dashboard/alerts.jpg',
			title: 'Alerts',
			text: 'The bell in the top bar counts unread crashes, failed jobs and failing health checks. Each alert opens the process history, and the panel can turn on browser desktop notifications for new alerts.'
		}
	];

	const settings = [
		{ key: 'OXMGR_DASHBOARD', desc: 'Set to 1 (or true, yes, on) to serve the dashboard and its /api routes. Off by default.' },
		{ key: 'OXMGR_API_ADDR', desc: 'Address the dashboard, metrics and pull webhooks listen on (host:port). Loopback by default.' },
		{ key: 'OXMGR_DASHBOARD_USER', desc: 'Sign-in user name. Required, together with the password, when OXMGR_API_ADDR is not a loopback address.' },
		{ key: 'OXMGR_DASHBOARD_PASS', desc: 'Sign-in password, compared as plain text in constant time. Hashed {SHA256}/{SHA512} values are not accepted.' },
		{ key: 'OXMGR_DASHBOARD_INTERVAL_MS', desc: 'How often the process list is pushed to the browser. Default 2000, clamped to 200 to 10000.' },
		{ key: 'OXMGR_DASHBOARD_LABEL', desc: 'Environment label in the header, for example production or staging.' },
		{ key: 'OXMGR_DASHBOARD_LABEL_COLOR', desc: 'Color of that label, for example #ef4444.' }
	];

	const api = [
		{ path: '/api/session', method: 'GET', desc: 'Session state and dashboard settings (401 when signed out)' },
		{ path: '/api/login', method: 'POST', desc: 'Sign in with username, password and remember; sets the session cookie' },
		{ path: '/api/logout', method: 'POST', desc: 'Revoke the session' },
		{ path: '/api/processes', method: 'GET', desc: 'All processes as JSON, secrets redacted' },
		{ path: '/api/processes/:name', method: 'GET', desc: 'One process' },
		{ path: '/api/processes/:name/logs', method: 'GET', desc: 'Log tail: ?stream=stdout|stderr&lines=200' },
		{ path: '/api/processes/:name/stop', method: 'POST', desc: 'Stop (all stops every process)' },
		{ path: '/api/processes/:name/restart', method: 'POST', desc: 'Restart (all restarts every process); runs a scheduled job now' },
		{ path: '/api/processes/:name/reload', method: 'POST', desc: 'Reload one process' },
		{ path: '/api/history', method: 'GET', desc: 'Lifecycle events, newest first: ?process=NAME&limit=100 (max 500)' },
		{ path: '/api/ws', method: 'GET', desc: 'WebSocket with live process lists, events and log lines' }
	];
</script>

<svelte:head>
	<title>Web Dashboard: Oxmgr Docs</title>
	<meta name="description" content="Enable and secure the Oxmgr web dashboard: live process status, colored logs, process history, scheduled job runs and alerts, served by the daemon itself." />
	<link rel="canonical" href="https://oxmgr.empellio.com/docs/web-dashboard" />
	<meta property="og:title" content="Oxmgr Web Dashboard" />
	<meta property="og:description" content="A browser dashboard built into the Oxmgr daemon: live status, logs, history, job runs and alerts. Off by default, password protected when exposed." />
	<meta property="og:url" content="https://oxmgr.empellio.com/docs/web-dashboard" />
</svelte:head>

<div class="mb-10 sm:mb-12">
	<p class="section-label">Documentation</p>
	<h1 class="section-title text-3xl sm:text-4xl lg:text-5xl mb-4">Web Dashboard</h1>
	<p class="text-zinc-400 text-base sm:text-lg leading-relaxed max-w-2xl">
		The daemon serves a browser dashboard with live process status, logs, process history, scheduled job runs
		and alerts. It ships in the same binary, needs no agent or account, and is off until you turn it on.
	</p>
</div>

<div class="space-y-12">
	<div>
		<h2 class="doc-heading">Turn it on</h2>
		<p class="doc-text mb-4">
			Start the daemon with <code class="code-inline">OXMGR_DASHBOARD=1</code>. Without it the dashboard and its
			<code class="code-inline">/api</code> routes do not answer; <code class="code-inline">/metrics</code> and
			<code class="code-inline">/pull</code> webhooks are not affected by the switch.
		</p>
		<CodeBlock code={enable} language="bash" filename="terminal" />
		<p class="doc-text mt-4">
			By default the dashboard listens on a loopback address, so it is only reachable from the server itself. On a
			remote server, forward the port over SSH instead of opening it to the internet:
		</p>
		<div class="mt-4">
			<CodeBlock code={sshTunnel} language="bash" filename="terminal" />
		</div>
		<p class="doc-text mt-3">
			The port is an example: set <code class="code-inline">OXMGR_API_ADDR=127.0.0.1:9900</code> on the server to pin it.
		</p>
	</div>

	<div>
		<h2 class="doc-heading">What it shows</h2>
		<div class="grid gap-8">
			{#each views as view}
				<figure class="m-0">
					<div class="rounded-lg border border-zinc-800 overflow-hidden bg-zinc-950">
						<img src={view.src} alt="Oxmgr web dashboard: {view.title}" width="1440" height="900" loading="lazy" decoding="async" class="block w-full h-auto" />
					</div>
					<figcaption class="mt-3">
						<h3 class="doc-subheading mb-1">{view.title}</h3>
						<p class="doc-text">{view.text}</p>
					</figcaption>
				</figure>
			{/each}
		</div>
		<p class="doc-text mt-6">
			Stop, restart, reload and restart-all ask for confirmation. For a <a href="/docs/scheduled-jobs" class="text-zinc-300 hover:text-white underline underline-offset-2">scheduled job</a>
			the buttons become <em>Run now</em> and <em>Pause</em>. The dashboard works at phone width.
		</p>
	</div>

	<div>
		<h2 class="doc-heading">Exposing it beyond localhost</h2>
		<p class="doc-text mb-4">
			When <code class="code-inline">OXMGR_API_ADDR</code> is not a loopback address, a user name and password are required;
			without them the dashboard answers 403.
		</p>
		<CodeBlock code={credentials} language="bash" filename="terminal" />
		<ul class="mt-5 space-y-2 text-zinc-400 text-sm list-disc pl-5">
			<li>The dashboard has its own sign-in screen. A session is an <code class="code-inline">HttpOnly</code>, <code class="code-inline">SameSite=Strict</code> cookie valid for 12 hours; scripts can send Basic Auth instead.</li>
			<li>Five failed sign-ins within a minute lock the login for 30 seconds. Credentials are compared in constant time.</li>
			<li>Without credentials, only loopback requests whose <code class="code-inline">Host</code> is <code class="code-inline">localhost</code>, <code class="code-inline">127.0.0.1</code> or <code class="code-inline">[::1]</code> are answered (DNS rebinding protection).</li>
			<li><code class="code-inline">POST</code> requests need the <code class="code-inline">X-Oxmgr-Request</code> header and a same-origin <code class="code-inline">Origin</code>; the WebSocket requires a same-origin <code class="code-inline">Origin</code>.</li>
			<li>The daemon speaks plain HTTP. Put a TLS reverse proxy in front that passes the original <code class="code-inline">Host</code> header and WebSocket upgrades, and sets <code class="code-inline">X-Forwarded-Proto: https</code> so the cookie is marked <code class="code-inline">Secure</code>.</li>
		</ul>
		{#if isPublished('secure-process-dashboard-reverse-proxy')}
			<p class="doc-text mt-4">
				Step-by-step Caddy and Nginx setups: <a href="/blog/secure-process-dashboard-reverse-proxy" class="text-zinc-300 hover:text-white underline underline-offset-2">Expose a process dashboard safely</a>.
			</p>
		{/if}
	</div>

	<div>
		<h2 class="doc-heading">Settings</h2>
		<div class="card overflow-hidden">
			<table class="w-full text-sm">
				<thead>
					<tr class="border-b border-zinc-800 bg-zinc-900/50">
						<th class="text-left px-4 py-3 font-mono text-zinc-400 font-medium text-xs">Variable</th>
						<th class="text-left px-4 py-3 font-mono text-zinc-400 font-medium text-xs">Description</th>
					</tr>
				</thead>
				<tbody>
					{#each settings as row}
						<tr class="border-b border-zinc-800/60 last:border-0">
							<td class="px-4 py-3 font-mono text-rust text-xs whitespace-nowrap align-top">{row.key}</td>
							<td class="px-4 py-3 text-zinc-400 text-sm">{row.desc}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<p class="doc-text mt-4">A colored label makes it obvious which environment a tab belongs to:</p>
		<div class="mt-3"><CodeBlock code={label} language="bash" filename="terminal" /></div>
	</div>

	<div>
		<h2 class="doc-heading">Process history</h2>
		<p class="doc-text">
			The daemon records the lifecycle events of every process in <code class="code-inline">history.jsonl</code> under
			<code class="code-inline">OXMGR_HOME</code>, keeping the newest 200 per process, so the timeline survives page reloads and
			daemon restarts. Log lines are not part of the history. The dashboard's Recent events and the alerts bell are loaded from it.
		</p>
	</div>

	<div>
		<h2 class="doc-heading">HTTP API</h2>
		<p class="doc-text mb-4">The dashboard uses these routes; they need the same sign-in as the dashboard.</p>
		<div class="card overflow-x-auto">
			<table class="w-full text-sm min-w-[560px]">
				<thead>
					<tr class="border-b border-zinc-800 bg-zinc-900/50">
						<th class="text-left px-4 py-3 font-mono text-zinc-400 font-medium text-xs">Endpoint</th>
						<th class="text-left px-4 py-3 font-mono text-zinc-400 font-medium text-xs">Method</th>
						<th class="text-left px-4 py-3 font-mono text-zinc-400 font-medium text-xs">Description</th>
					</tr>
				</thead>
				<tbody>
					{#each api as row}
						<tr class="border-b border-zinc-800/60 last:border-0">
							<td class="px-4 py-3 font-mono text-rust text-xs whitespace-nowrap align-top">{row.path}</td>
							<td class="px-4 py-3 font-mono text-zinc-500 text-xs align-top">{row.method}</td>
							<td class="px-4 py-3 text-zinc-400 text-sm">{row.desc}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</div>
</div>
