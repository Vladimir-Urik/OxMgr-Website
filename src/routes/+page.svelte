<script lang="ts">
	import InstallTabs from '$lib/components/InstallTabs.svelte';
	import CodeBlock from '$lib/components/CodeBlock.svelte';
	import DashboardShowcase from '$lib/components/DashboardShowcase.svelte';
	import { isPublished } from '$lib/posts';

	let oxfileTab: 'toml' | 'json' = 'toml';

	const oxfileToml = `version = 1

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
PYTHONUNBUFFERED = "1"`;

	const ecosystemJson = `{
  "apps": [
    {
      "name": "api",
      "script": "server.js",
      "cwd": "./services/api",
      "restart_policy": "on_failure",
      "max_restarts": 10,
      "stop_timeout_secs": 5,
      "health_cmd": "curl -fsS http://127.0.0.1:3000/health",
      "env": {
        "NODE_ENV": "production",
        "PORT": "3000"
      }
    },
    {
      "name": "worker",
      "script": "worker.py",
      "cwd": "./services/worker",
      "env": {
        "PYTHONUNBUFFERED": "1"
      }
    }
  ]
}`;

	const notifyToml = `# ~/.local/share/oxmgr/notify.toml
host = "prod-eu-1"
dashboard_url = "https://ops.example.com"

[[channel]]
name = "ops"
type = "slack"
url = "https://hooks.slack.com/services/..."

[[channel]]
name = "on-call phone"
type = "ntfy"
url = "https://ntfy.sh/my-private-topic"
processes = ["api-*", "payments-*"]`;

	const jobToml = `[[apps]]
name = "nightly-backup"
command = "./scripts/backup.sh"
schedule = "0 3 * * *"   # every day at 03:00 UTC`;

	const channels = ['Slack', 'Discord', 'Telegram', 'ntfy', 'Webhooks'];

	const features = [
		{
			icon: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M10 3v3M10 14v3M3 10h3M14 10h3" stroke-linecap="round"/><circle cx="10" cy="10" r="3"/><path d="M5.1 5.1l2.1 2.1M12.8 12.8l2.1 2.1M14.9 5.1l-2.1 2.1M7.2 12.8l-2.1 2.1" stroke-linecap="round"/></svg>`,
			title: 'Health checks + auto-restart',
			desc: 'A health command per process; failing checks restart it, with backoff.'
		},
		{
			icon: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M10 2L2 7v6l8 5 8-5V7L10 2z" stroke-linejoin="round"/><path d="M10 2v13M2 7l8 5 8-5" stroke-linejoin="round"/></svg>`,
			title: 'Crash-loop protection',
			desc: 'Stops a broken deploy after N fast crashes instead of burning the CPU.'
		},
		{
			icon: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="10" cy="10" r="7"/><path d="M10 6v4l3 2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
			title: 'Resource limits',
			desc: 'Memory and CPU caps per process, enforced with cgroup v2 on Linux.'
		},
		{
			icon: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="5" cy="5" r="2"/><circle cx="15" cy="5" r="2"/><circle cx="10" cy="15" r="2"/><path d="M7 5h6M5 7v5.5a2.5 2.5 0 002.5 2.5h5a2.5 2.5 0 002.5-2.5V7" stroke-linecap="round"/></svg>`,
			title: 'Git + webhook deploys',
			desc: 'oxmgr pull reloads only when the commit changed. Trigger it from CI.'
		},
		{
			icon: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 4h12v3H4zM4 9.5h12v3H4zM4 15h7" stroke-linecap="round" stroke-linejoin="round"/><circle cx="14.5" cy="15.5" r="2" /><path d="M14.5 13.5v1M14.5 17.5v-1M12.5 15.5h1M16.5 15.5h-1" stroke-linecap="round"/></svg>`,
			title: 'Declarative oxfile.toml',
			desc: 'All processes in one file. oxmgr apply is idempotent, safe on every deploy.'
		},
		{
			icon: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="3" width="16" height="14" rx="1.5"/><path d="M6 8h8M6 11.5h4" stroke-linecap="round"/><path d="M14 14l2-2-2-2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
			title: 'Container runtime mode',
			desc: 'oxmgr runtime as a Docker entrypoint: foreground, logs to stdout.'
		},
		{
			icon: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 10a6 6 0 1112 0 6 6 0 01-12 0z"/><path d="M10 7v3l2 1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 4l2 2M15 4l2-2M3 16l2-2M15 16l2 2" stroke-linecap="round"/></svg>`,
			title: 'File watch & auto-restart',
			desc: 'Restart on file changes, with ignore patterns and a debounce delay.'
		},
		{
			icon: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="10" cy="10" r="3"/><path d="M10 2v2M10 16v2M2 10h2M16 10h2M4.22 4.22l1.42 1.42M14.36 14.36l1.42 1.42M14.36 5.64l1.42-1.42M4.22 15.78l1.42-1.42" stroke-linecap="round"/></svg>`,
			title: 'System service integration',
			desc: 'systemd, launchd or Windows Task Scheduler, set up with one command.'
		}
	];

	// Shape of the mini run chart in the scheduled jobs tile (false = failed run).
	const runBars = [62, 48, 70, 40, 55, 82, 36, 58, 44, 76, 30, 64, 52, 90, 46, 60].map((h, i) => ({
		h,
		ok: i !== 4 && i !== 10
	}));

	let copied = false;
	async function copyInstall() {
		try {
			await navigator.clipboard.writeText('npm install -g oxmgr');
			copied = true;
			setTimeout(() => (copied = false), 1800);
		} catch {
			// clipboard unavailable (insecure context); the command stays visible
		}
	}
</script>

<svelte:head>
	<title>Oxmgr: Rust Process Manager with a Web Dashboard, a PM2 Alternative</title>
	<meta name="description" content="Oxmgr is an open source process manager written in Rust: web dashboard, scheduled jobs, crash alerts to Slack and Discord, 42x faster crash recovery than PM2." />
	<link rel="canonical" href="https://oxmgr.empellio.com/" />
	<meta property="og:title" content="Oxmgr: Rust Process Manager with a Web Dashboard" />
	<meta property="og:description" content="Run Node.js, Python, Go and any other process with a live web dashboard, scheduled jobs and crash alerts. 42x faster crash recovery and 20x lower memory than PM2." />
	<meta property="og:url" content="https://oxmgr.empellio.com/" />
	<meta property="og:type" content="website" />
	<meta property="og:image" content="https://oxmgr.empellio.com/og-image.png" />
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:title" content="Oxmgr: Rust Process Manager with a Web Dashboard" />
	<meta name="twitter:description" content="Web dashboard, scheduled jobs and crash alerts. 42x faster crash recovery and 20x lower memory than PM2." />
	<meta name="twitter:image" content="https://oxmgr.empellio.com/og-image.png" />
</svelte:head>
<!-- ─── HERO ──────────────────────────────────────────────────────────── -->
<section class="hero">
	<div class="hero-glow" aria-hidden="true"></div>
	<div class="hero-grid" aria-hidden="true"></div>

	<div class="relative max-w-5xl mx-auto px-4 sm:px-6 text-center">
		<a href="/blog/oxmgr-v0-7-0-release" class="announce">
			<span class="announce-tag">v0.7</span>
			<span class="announce-text">Scheduled jobs, crash alerts and process history</span>
			<svg class="announce-arrow" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
				<path d="M2 6h8M6 2l4 4-4 4" stroke-linecap="round" stroke-linejoin="round" />
			</svg>
		</a>

		<h1 class="hero-title">
			Run every process.<br />
			<span class="hero-title-accent">Know when one breaks.</span>
		</h1>

		<p class="hero-sub">
			Oxmgr is a process manager written in Rust, with a web dashboard, scheduled jobs and crash alerts
			built in. A faster, lighter PM2 alternative for Node.js, Python, Go and anything else you run.
		</p>

		<div class="hero-actions">
			<button type="button" class="install-pill" on:click={copyInstall} aria-label="Copy install command">
				<span class="install-prompt" aria-hidden="true">$</span>
				<code>npm install -g oxmgr</code>
				<span class="install-copy">
					{#if copied}
						<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 8.5l3 3 7-7" stroke-linecap="round" stroke-linejoin="round" /></svg>
						Copied
					{:else}
						<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="5" y="5" width="8" height="9" rx="1.5" /><path d="M3 11V3.5A1.5 1.5 0 014.5 2H10" stroke-linecap="round" /></svg>
						Copy
					{/if}
				</span>
			</button>
			<a href="/docs" class="btn-ghost">Read the docs</a>
		</div>
		<p class="hero-alt">
			Also on <a href="#install">Homebrew, Scoop, APT, AUR and Nix</a>, or build it from source.
		</p>

		<dl class="hero-stats">
			<div><dt>faster crash recovery than PM2</dt><dd>42×</dd></div>
			<div><dt>less memory at 100 processes</dt><dd>20×</dd></div>
			<div><dt>to restart a crashed process</dt><dd>4 ms</dd></div>
		</dl>
	</div>

	<div class="hero-shot-wrap">
		<div class="hero-horizon" aria-hidden="true"></div>
		<div class="hero-shot">
			<div class="hero-shot-bar" aria-hidden="true">
				<span></span><span></span><span></span>
				<em>oxmgr dashboard</em>
			</div>
			<img
				src="/dashboard/overview.jpg"
				alt="The oxmgr web dashboard: services and scheduled jobs grouped by namespace, crashed processes with their last error, live CPU and memory"
				width="1440"
				height="900"
				fetchpriority="high"
				decoding="async"
			/>
		</div>
	</div>
</section>

<!-- ─── BENTO FEATURES ───────────────────────────────────────────────── -->
<section id="features" class="py-24 sm:py-32 px-4 sm:px-6">
	<div class="max-w-6xl mx-auto">
		<div class="max-w-2xl mb-12 sm:mb-14">
			<p class="section-label">What you get</p>
			<h2 class="section-title text-3xl sm:text-4xl lg:text-5xl">
				Everything PM2 does, plus the parts you used to bolt on.
			</h2>
		</div>

		<div class="bento">
			<a href="#dashboard" class="tile tile-dash">
				<div class="tile-copy">
					<span class="tile-new">New in 0.7</span>
					<h3>Web dashboard with history</h3>
					<p>Live status, colored logs, a timeline of every crash and restart, one-click actions. In the same binary, off until you turn it on.</p>
				</div>
				<div class="tile-dash-shot" aria-hidden="true">
					<img src="/dashboard/history.jpg" alt="" loading="lazy" decoding="async" width="1440" height="900" />
				</div>
			</a>

			<a href="#alerts" class="tile tile-alert">
				<div class="tile-copy">
					<span class="tile-new">New in 0.7</span>
					<h3>Crash alerts</h3>
					<p>Slack, Discord, Telegram, ntfy or any webhook, with the stderr that explains it.</p>
				</div>
				<div class="mini-alert" aria-hidden="true">
					<span class="mini-alert-bar"></span>
					<div>
						<strong>payments-worker crashed</strong>
						<small>exit 1 after 4s, restarts 3</small>
						<code>Error: STRIPE_KEY is not set</code>
					</div>
				</div>
			</a>

			<a href="/docs/scheduled-jobs" class="tile tile-jobs">
				<div class="tile-copy">
					<span class="tile-new">New in 0.7</span>
					<h3>Scheduled jobs</h3>
					<p>Cron schedules with a run history, overlap protection and an alert when a run fails.</p>
				</div>
				<div class="mini-runs" aria-hidden="true">
					{#each runBars as bar}
						<span class:fail={!bar.ok} style="height: {bar.h}%"></span>
					{/each}
				</div>
			</a>

			<a href="/benchmark" class="tile tile-bench">
				<div class="tile-copy">
					<h3>Fast where it matters</h3>
					<p>Measured against PM2 on GitHub Actions, median of 5 runs.</p>
				</div>
				<dl class="bench-list">
					<div><dt>Crash recovery</dt><dd>4.0 ms <span>vs 167.7 ms</span></dd></div>
					<div><dt>Memory, 100 processes</dt><dd>7 MB <span>vs 144 MB</span></dd></div>
					<div><dt>Boot</dt><dd>100.8 ms <span>vs 395.1 ms</span></dd></div>
				</dl>
			</a>

			<a href="/docs/pm2-migration" class="tile tile-pm2">
				<div class="tile-copy">
					<h3>Keeps your PM2 config</h3>
					<p>Point it at <code>ecosystem.config.js</code> and it runs. Convert to a declarative <code>oxfile.toml</code> when you are ready.</p>
				</div>
				<pre class="mini-code" aria-hidden="true"><span class="c">$</span> oxmgr import ecosystem.config.js
<span class="ok">Imported: 3 started, 0 failed</span>
<span class="c">$</span> oxmgr convert ecosystem.config.js --out oxfile.toml</pre>
			</a>

			{#each features as feature}
				<div class="tile tile-small">
					<div class="tile-icon">{@html feature.icon}</div>
					<h3>{feature.title}</h3>
					<p>{feature.desc}</p>
				</div>
			{/each}
		</div>
	</div>
</section>

<!-- ─── WEB DASHBOARD ─────────────────────────────────────────────────── -->
<section id="dashboard" class="relative py-20 sm:py-28 px-4 sm:px-6 overflow-hidden">
	<div
		class="absolute inset-0 pointer-events-none"
		style="background: radial-gradient(ellipse 60% 45% at 50% 0%, rgba(232,87,42,0.08) 0%, transparent 70%);"
	></div>
	<div class="relative max-w-6xl mx-auto">
		<div class="mb-10 sm:mb-12 text-center max-w-2xl mx-auto">
			<p class="section-label justify-center">Web dashboard</p>
			<h2 class="section-title text-2xl sm:text-3xl lg:text-4xl">
				Your servers, in a browser tab.
			</h2>
			<p class="text-zinc-400 mt-4 text-sm sm:text-base leading-relaxed">
				oxmgr ships a dashboard inside the same small binary. No agent, no SaaS account, no extra container:
				turn it on and open it.
			</p>
		</div>

		<DashboardShowcase />

		<div class="grid gap-4 sm:gap-5 md:grid-cols-3 mt-14">
			<div class="step-card">
				<span class="step-index">Turn it on</span>
				<code class="step-code">OXMGR_DASHBOARD=1 oxmgr daemon run</code>
				<p>The dashboard is off by default and listens on loopback only.</p>
			</div>
			<div class="step-card">
				<span class="step-index">Open it</span>
				<code class="step-code">oxmgr ui web</code>
				<p>Opens your browser at the right address. Over SSH, forward the port or put a reverse proxy in front.</p>
			</div>
			<div class="step-card">
				<span class="step-index">Expose it safely</span>
				<code class="step-code">OXMGR_DASHBOARD_USER / _PASS</code>
				<p>Required on any non-loopback address. Sign-in sessions, CSRF guards and throttled logins are built in.</p>
			</div>
		</div>
		<p class="text-center mt-8 text-sm">
			<a href="/docs/web-dashboard" class="text-rust hover:text-rust-dim transition-colors font-medium">
				Read the dashboard docs
			</a>
			{#if isPublished('secure-process-dashboard-reverse-proxy')}
				<span class="text-zinc-700 mx-3" aria-hidden="true">/</span>
				<a href="/blog/secure-process-dashboard-reverse-proxy" class="text-zinc-400 hover:text-white transition-colors">
					Put it behind Caddy or Nginx
				</a>
			{/if}
		</p>
	</div>
</section>

<!-- ─── ALERTS AND JOBS ───────────────────────────────────────────────── -->
<section id="alerts" class="py-20 sm:py-24 px-4 sm:px-6 border-t border-zinc-800/60">
	<div class="max-w-6xl mx-auto grid lg:grid-cols-[1fr_1.15fr] gap-12 lg:gap-16 items-start">
		<div>
			<p class="section-label">Alerts and scheduled jobs</p>
			<h2 class="section-title text-2xl sm:text-3xl lg:text-4xl mb-4">
				Hear about the crash before your users do.
			</h2>
			<p class="text-zinc-400 leading-relaxed mb-6">
				When a process crashes, gives up restarting, fails its health check, or a scheduled job fails, oxmgr
				sends a message with the exit code, the uptime and the last lines of stderr. Repeats are held back,
				so a crash loop does not flood the channel.
			</p>
			<ul class="flex flex-wrap gap-2 mb-8" aria-label="Notification channels">
				{#each channels as channel}
					<li class="text-xs font-mono text-zinc-300 border border-zinc-800 bg-zinc-900/70 rounded-full px-3 py-1.5">{channel}</li>
				{/each}
			</ul>

			<figure class="alert-preview" aria-label="Example crash notification">
				<div class="alert-bar"></div>
				<div class="alert-body">
					<p class="alert-title"><strong>payments-worker crashed</strong> on <code>prod-eu-1</code></p>
					<p class="alert-cmd">node worker.js</p>
					<dl class="alert-facts">
						<div><dt>Exit code</dt><dd>1</dd></div>
						<div><dt>Uptime</dt><dd>4s</dd></div>
						<div><dt>Restarts</dt><dd>3</dd></div>
					</dl>
					<pre class="alert-stderr">Error: STRIPE_KEY is not set
    at loadConfig (/srv/payments/config.js:12:11)</pre>
				</div>
			</figure>
			<p class="text-xs text-zinc-500 font-mono mt-3">What a crash message carries, whichever channel it goes to.</p>
		</div>

		<div class="flex flex-col gap-6 min-w-0">
			<CodeBlock code={notifyToml} language="toml" filename="notify.toml" />
			<div>
				<h3 class="font-display font-bold text-white text-lg mb-2">Cron jobs that tell you when they fail</h3>
				<p class="text-zinc-400 text-sm leading-relaxed mb-4">
					Give a command a <code class="code-inline">schedule</code> and it becomes a job: started at each
					occurrence, never kept running, with its last 20 runs, exit codes and durations in
					<code class="code-inline">oxmgr status</code> and the dashboard.
				</p>
				<CodeBlock code={jobToml} language="toml" filename="oxfile.toml" />
			</div>
			<p class="text-sm">
				<a href="/docs/notifications" class="text-rust hover:text-rust-dim transition-colors font-medium">Set up crash alerts</a>
				<span class="text-zinc-700 mx-3" aria-hidden="true">/</span>
				<a href="/docs/scheduled-jobs" class="text-zinc-400 hover:text-white transition-colors">Monitor cron jobs</a>
			</p>
		</div>
	</div>
</section>

<!-- ─── INSTALL ───────────────────────────────────────────────────────── -->
<section id="install" class="py-20 sm:py-24 px-4 sm:px-6 border-t border-zinc-800/60">
	<div class="max-w-6xl mx-auto">
		<div class="grid lg:grid-cols-[1fr_1.6fr] gap-10 lg:gap-16 items-start">
			<!-- Left: description -->
			<div>
				<p class="section-label">Install</p>
				<h2 class="section-title text-2xl sm:text-3xl lg:text-4xl mb-3">
					Get oxmgr running<br class="hidden lg:block" /> in seconds.
				</h2>
				<p class="text-zinc-400 mb-6 leading-relaxed">
					Pick your package manager. All channels track the same releases and binaries are
					pre-built for Linux, macOS, and Windows.
				</p>
				<div class="flex flex-col gap-2.5 text-sm text-zinc-500">
					<div class="flex items-start gap-2.5">
						<svg class="w-4 h-4 text-rust shrink-0 mt-px" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2">
							<path d="M2 8l4 4 8-8" stroke-linecap="round" stroke-linejoin="round"/>
						</svg>
						<span>No Rust toolchain required for prebuilt binaries</span>
					</div>
					<div class="flex items-start gap-2.5">
						<svg class="w-4 h-4 text-rust shrink-0 mt-px" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2">
							<path d="M2 8l4 4 8-8" stroke-linecap="round" stroke-linejoin="round"/>
						</svg>
						<span>Auto-updates via your package manager</span>
					</div>
					<div class="flex items-start gap-2.5">
						<svg class="w-4 h-4 text-rust shrink-0 mt-px" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2">
							<path d="M2 8l4 4 8-8" stroke-linecap="round" stroke-linejoin="round"/>
						</svg>
						<span>Single static binary, no runtime dependencies</span>
					</div>
				</div>
				<p class="text-xs text-zinc-600 font-mono mt-6">
					Having trouble? See the
					<a href="https://github.com/Vladimir-Urik/OxMgr#installation" target="_blank" rel="noopener noreferrer"
						class="text-zinc-500 hover:text-white transition-colors underline underline-offset-2">
						install guide on GitHub
					</a>.
				</p>
			</div>

			<!-- Right: install tabs -->
			<div class="lg:pt-9 min-w-0">
				<InstallTabs />
			</div>
		</div>
	</div>
</section>

<!-- ─── OXFILE PREVIEW ────────────────────────────────────────────────── -->
<section class="py-20 sm:py-24 px-4 sm:px-6 border-t border-zinc-800/60">
	<div class="max-w-6xl mx-auto">
		<div class="grid lg:grid-cols-[1fr_1.6fr] gap-10 lg:gap-16 items-start">
			<!-- Left: description -->
			<div>
				<p class="section-label">Configuration</p>
				<h2 class="section-title text-2xl sm:text-3xl lg:text-4xl mb-3">
					One file.<br class="hidden lg:block" /> All your processes.
				</h2>
				<p class="text-zinc-400 mb-6 leading-relaxed">
					A declarative <code class="code-inline">oxfile.toml</code> defines everything. Or keep your existing
					PM2 <code class="code-inline">ecosystem.config.json</code> — it works out of the box.
				</p>
				<div class="flex flex-col gap-2.5 text-sm text-zinc-500 mb-8">
					<div class="flex items-start gap-2.5">
						<svg class="w-4 h-4 text-rust shrink-0 mt-px" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2">
							<path d="M2 8l4 4 8-8" stroke-linecap="round" stroke-linejoin="round"/>
						</svg>
						<span>Idempotent — safe to run in CI or on every deploy</span>
					</div>
					<div class="flex items-start gap-2.5">
						<svg class="w-4 h-4 text-rust shrink-0 mt-px" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2">
							<path d="M2 8l4 4 8-8" stroke-linecap="round" stroke-linejoin="round"/>
						</svg>
						<span>Per-process env vars, health checks, restart policies</span>
					</div>
					<div class="flex items-start gap-2.5">
						<svg class="w-4 h-4 text-rust shrink-0 mt-px" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2">
							<path d="M2 8l4 4 8-8" stroke-linecap="round" stroke-linejoin="round"/>
						</svg>
						<span>PM2 ecosystem.config.json compatible, zero migration</span>
					</div>
				</div>
				<div class="flex gap-5 text-sm">
					<a href="/docs" class="text-rust hover:text-rust-dim transition-colors font-medium">
						Read the docs →
					</a>
					<a
						href="https://github.com/Vladimir-Urik/OxMgr#configuration"
						target="_blank"
						rel="noopener noreferrer"
						class="text-zinc-500 hover:text-white transition-colors"
					>
						Full config reference ↗
					</a>
				</div>
			</div>

			<!-- Right: code block with tabs -->
			<div>
				<!-- Tab switcher -->
				<div class="flex border-b border-zinc-800 mb-0">
					<button
						on:click={() => (oxfileTab = 'toml')}
						class="px-4 py-2.5 text-sm font-mono border-b-2 -mb-px transition-colors
						       {oxfileTab === 'toml'
							? 'text-white border-rust'
							: 'text-zinc-500 border-transparent hover:text-zinc-300'}"
					>
						oxfile.toml
					</button>
					<button
						on:click={() => (oxfileTab = 'json')}
						class="px-4 py-2.5 text-sm font-mono border-b-2 -mb-px transition-colors
						       {oxfileTab === 'json'
							? 'text-white border-rust'
							: 'text-zinc-500 border-transparent hover:text-zinc-300'}"
					>
						ecosystem.config.json
					</button>
					<div class="flex-1"></div>
					<span class="self-center text-xs font-mono text-zinc-600 pr-2 hidden sm:inline">equivalent configs</span>
				</div>

				{#if oxfileTab === 'toml'}
					<CodeBlock code={oxfileToml} language="toml" filename="oxfile.toml" />
				{:else}
					<CodeBlock code={ecosystemJson} language="json" filename="ecosystem.config.json" />
				{/if}
			</div>
		</div>
	</div>
</section>

<!-- ─── TUI PREVIEW ───────────────────────────────────────────────────── -->
<section class="py-20 sm:py-24 px-4 sm:px-6 border-t border-zinc-800/60">
	<div class="max-w-6xl mx-auto">
		<div class="mb-10 sm:mb-12 text-center">
			<p class="section-label justify-center">Terminal UI</p>
			<h2 class="section-title text-2xl sm:text-3xl lg:text-4xl text-center">
				Prefer the terminal? Run <code class="font-mono text-rust bg-zinc-900 px-2 py-0.5 rounded text-[0.85em]">oxmgr ui</code>.
			</h2>
			<p class="text-zinc-400 mt-3 max-w-xl mx-auto text-sm sm:text-base leading-relaxed">
				Interactive dashboard showing all processes, status, PID, uptime, CPU, RAM, and a live
				detail sidebar — all in your terminal.
			</p>
		</div>

		<!-- Screenshot frame -->
		<div class="relative mx-auto max-w-5xl">
			<!-- Glow behind the frame -->
			<div
				class="absolute -inset-px rounded-xl pointer-events-none"
				style="background: linear-gradient(135deg, rgba(232,87,42,0.18) 0%, transparent 50%, rgba(232,87,42,0.08) 100%); filter: blur(1px);"
			></div>

			<!-- Window chrome -->
			<div class="relative rounded-xl border border-zinc-800 overflow-hidden bg-zinc-900 shadow-2xl">
				<!-- Titlebar -->
				<div class="flex items-center gap-2 px-4 py-2.5 border-b border-zinc-800 bg-zinc-900/80">
					<span class="w-3 h-3 rounded-full bg-zinc-700"></span>
					<span class="w-3 h-3 rounded-full bg-zinc-700"></span>
					<span class="w-3 h-3 rounded-full bg-zinc-700"></span>
					<span class="ml-3 text-xs font-mono text-zinc-500 select-none">oxmgr ui</span>
				</div>

				<!-- Screenshot -->
				<img
					src="/tui-preview.png"
					alt="oxmgr terminal UI showing process list and sidebar with CPU, RAM and status info"
					class="w-full block"
					loading="lazy"
					decoding="async"
				/>
			</div>

			<!-- Subtle bottom fade -->
			<div
				class="absolute inset-x-0 bottom-0 h-16 pointer-events-none rounded-b-xl"
				style="background: linear-gradient(to top, rgba(9,9,11,0.4), transparent);"
			></div>
		</div>
	</div>
</section>

<!-- ─── CTA BANNER ────────────────────────────────────────────────────── -->
<section class="py-20 sm:py-24 px-4 sm:px-6 border-t border-zinc-800/60 relative overflow-hidden">
	<!-- Background effect -->
	<div
		class="absolute inset-0 pointer-events-none"
		style="background: radial-gradient(ellipse 60% 70% at 50% 100%, rgba(232,87,42,0.07) 0%, transparent 65%);"
	></div>
	<div
		class="absolute inset-x-0 bottom-0 h-px pointer-events-none"
		style="background: linear-gradient(90deg, transparent, rgba(232,87,42,0.3) 50%, transparent);"
	></div>

	<div class="max-w-3xl mx-auto text-center relative">
		<p class="section-label justify-center">Open source</p>
		<h2
			class="font-display font-bold text-white mb-4"
			style="font-size: clamp(1.75rem, 4vw, 2.75rem); line-height: 1.1;"
		>
			Your infrastructure is waiting.
		</h2>
		<p class="text-zinc-400 mb-8 text-base sm:text-lg max-w-md mx-auto">
			MIT licensed, open source, no telemetry, no surprises. Just a fast process manager that stays out of your way.
		</p>
		<div class="flex items-center justify-center gap-3 flex-wrap">
			<a href="#install" class="btn-primary">
				Get started
				<svg class="w-4 h-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2">
					<path d="M8 3v10M3 8l5 5 5-5" stroke-linecap="round" stroke-linejoin="round" />
				</svg>
			</a>
			<a
				href="https://github.com/Vladimir-Urik/OxMgr"
				target="_blank"
				rel="noopener noreferrer"
				class="btn-ghost"
			>
				Star on GitHub ↗
			</a>
		</div>
	</div>
</section>
