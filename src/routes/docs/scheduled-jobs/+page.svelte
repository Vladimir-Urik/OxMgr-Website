<script lang="ts">
	import CodeBlock from '$lib/components/CodeBlock.svelte';

	const cli = `oxmgr start "./scripts/backup.sh" --name nightly-backup --schedule "0 3 * * *"
# scheduled nightly-backup (1) on "0 3 * * *", next run in 8h 33m`;

	const oxfile = `[[apps]]
name = "nightly-backup"
command = "./scripts/backup.sh"
cwd = "/srv/app"
schedule = "0 3 * * *"        # every day at 03:00 UTC

[[apps]]
name = "weekly-report"
command = "python3 report.py"
cwd = "/srv/reports"
schedule = "0 7 * * MON"      # Mondays at 07:00 UTC`;

	const status = `$ oxmgr status nightly-backup
Status:      scheduled
Schedule:    0 3 * * *
Next Run:    in 8h 33m
Last Run:    failed, exit 2, 4s`;

	const manage = `oxmgr restart nightly-backup   # run it now (and resume it if paused)
oxmgr stop nightly-backup      # pause the schedule (stops a run in progress)
oxmgr logs nightly-backup      # output of the runs
oxmgr list                     # jobs show the status "scheduled"`;

	const notify = `[[channel]]
name = "ops"
type = "slack"
url = "https://hooks.slack.com/services/..."
events = ["job_failed"]
processes = ["nightly-*"]`;

	const examples = [
		{ expr: '0 3 * * *', desc: 'every day at 03:00' },
		{ expr: '*/15 * * * *', desc: 'every 15 minutes' },
		{ expr: '0 */6 * * *', desc: 'every 6 hours' },
		{ expr: '30 9 * * 1-5', desc: 'weekdays at 09:30' },
		{ expr: '0 0 1 * *', desc: 'first day of every month at midnight' },
		{ expr: '0 0 3 * * *', desc: 'six fields: seconds first, 03:00:00 every day' }
	];

	const behavior = [
		'The job is registered with the status scheduled and does not start until its first occurrence.',
		'At each occurrence it is started and runs to completion. It is never auto-restarted, whatever restart_policy says.',
		'A failed run (non-zero exit or a signal) is recorded with its stderr and can be sent as a job_failed notification. The next occurrence runs as usual.',
		'If a run is still going when the next occurrence comes due, that occurrence is skipped instead of starting a second copy.',
		'The last 20 runs are kept with start time, duration, exit code, signal and trigger (schedule or manual).',
		'After a daemon restart, jobs go back to waiting for their next occurrence; they are not started immediately.'
	];
</script>

<svelte:head>
	<title>Scheduled Jobs: Oxmgr Docs</title>
	<meta name="description" content="Run cron jobs with Oxmgr: scheduled commands that run to completion, with run history, overlap protection, failure alerts and a run chart in the dashboard." />
	<link rel="canonical" href="https://oxmgr.empellio.com/docs/scheduled-jobs" />
	<meta property="og:title" content="Oxmgr Scheduled Jobs" />
	<meta property="og:description" content="Cron-scheduled jobs with run history, overlap protection and failure alerts, managed by the same process manager as your services." />
	<meta property="og:url" content="https://oxmgr.empellio.com/docs/scheduled-jobs" />
</svelte:head>

<div class="mb-10 sm:mb-12">
	<p class="section-label">Documentation</p>
	<h1 class="section-title text-3xl sm:text-4xl lg:text-5xl mb-4">Scheduled Jobs</h1>
	<p class="text-zinc-400 text-base sm:text-lg leading-relaxed max-w-2xl">
		A backup, a report or a cleanup should run on a schedule and exit, not be kept alive like a server. Give a command a
		<code class="code-inline">schedule</code> and Oxmgr runs it at each occurrence, records every run and tells you when one fails.
	</p>
</div>

<div class="space-y-12">
	<div>
		<h2 class="doc-heading">Create a job</h2>
		<p class="doc-text mb-4">From the command line:</p>
		<CodeBlock code={cli} language="bash" filename="terminal" />
		<p class="doc-text mt-5 mb-4">Or in an <a href="/docs/configuration" class="text-zinc-300 hover:text-white underline underline-offset-2">oxfile</a>, next to your services:</p>
		<CodeBlock code={oxfile} language="toml" filename="oxfile.toml" />
	</div>

	<div>
		<h2 class="doc-heading">Cron expressions</h2>
		<p class="doc-text mb-4">
			Five fields (<code class="code-inline">minute hour day month weekday</code>), or six with a leading seconds field.
			<strong class="text-zinc-200">Times are in UTC</strong>, whatever the server's time zone is: convert your local time when you
			write the schedule.
		</p>
		<div class="card overflow-hidden">
			<table class="w-full text-sm">
				<tbody>
					{#each examples as row}
						<tr class="border-b border-zinc-800/60 last:border-0">
							<td class="px-4 py-3 font-mono text-rust text-xs whitespace-nowrap">{row.expr}</td>
							<td class="px-4 py-3 text-zinc-400 text-sm">{row.desc}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<p class="doc-text mt-4">
			Weekday names (<code class="code-inline">MON</code> to <code class="code-inline">SUN</code>) only work in the weekday field and
			month names only in the month field. An invalid expression is rejected by <code class="code-inline">oxmgr start</code>,
			<code class="code-inline">apply</code>, <code class="code-inline">import</code> and <code class="code-inline">validate</code> with the reason.
		</p>
	</div>

	<div>
		<h2 class="doc-heading">How a job behaves</h2>
		<ul class="space-y-2.5 text-zinc-400 text-sm">
			{#each behavior as item}
				<li class="flex gap-3">
					<span class="mt-2 w-1.5 h-1.5 rounded-full bg-rust shrink-0"></span>
					<span>{item}</span>
				</li>
			{/each}
		</ul>
	</div>

	<div>
		<h2 class="doc-heading">Run, pause and inspect</h2>
		<CodeBlock code={manage} language="bash" filename="terminal" />
		<p class="doc-text mt-5 mb-4"><code class="code-inline">oxmgr status</code> shows the schedule, the next run and the last result:</p>
		<CodeBlock code={status} language="bash" filename="terminal" />
		<p class="doc-text mt-4">
			In the <a href="/docs/web-dashboard" class="text-zinc-300 hover:text-white underline underline-offset-2">web dashboard</a>
			a job's History tab shows the success rate and a chart of its last runs: bar height is the run time, red bars failed.
		</p>
		<div class="mt-5 rounded-lg border border-zinc-800 overflow-hidden bg-zinc-950">
			<img src="/dashboard/history.jpg" alt="Oxmgr dashboard history of a scheduled backup job with a chart of the last 20 runs" width="1440" height="900" loading="lazy" decoding="async" class="block w-full h-auto" />
		</div>
	</div>

	<div>
		<h2 class="doc-heading">Get told when a run fails</h2>
		<p class="doc-text mb-4">
			Failed runs are sent to every notification channel that wants <code class="code-inline">job_failed</code>, which is on by
			default. Add <code class="code-inline">job_succeeded</code> if you also want a message for every successful run.
		</p>
		<CodeBlock code={notify} language="toml" filename="notify.toml" />
		<p class="doc-text mt-3">
			See <a href="/docs/notifications" class="text-zinc-300 hover:text-white underline underline-offset-2">Notifications</a> for all channels.
		</p>
	</div>

	<div class="border border-zinc-800/70 rounded bg-zinc-900/30 px-5 py-4">
		<h3 class="text-sm font-semibold text-zinc-300 mb-2">Not allowed on a job</h3>
		<p class="doc-text">
			A job cannot also set <code class="code-inline">cron_restart</code> (use <code class="code-inline">schedule</code> alone),
			<code class="code-inline">watch</code> or <code class="code-inline">cluster_mode</code>. To restart a long-running service on
			a schedule instead, use <code class="code-inline">cron_restart</code> on the service.
		</p>
	</div>
</div>
