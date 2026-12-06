<script lang="ts">
	import CodeBlock from '$lib/components/CodeBlock.svelte';
	import DocTable from '$lib/components/DocTable.svelte';

	const start = `use oxmgr_sdk::{Client, RestartPolicy, StartOptions};

let client = Client::new();
let worker = client
    .start(
        StartOptions::new("python worker.py --queue emails")
            .name("email-worker")
            .cwd("/srv/app")
            .envs([("QUEUE_URL", "redis://127.0.0.1:6379"), ("LOG_LEVEL", "info")])
            .restart_policy(RestartPolicy::OnFailure)
            .max_restarts(20)
            .namespace("workers"),
    )
    .await?;

println!("started {} (id {}) with pid {:?}", worker.name, worker.id, worker.pid);`;

	const ready = `use oxmgr_sdk::{HealthCheck, StartOptions};

let api = client
    .start(
        StartOptions::new("node dist/server.js")
            .name("api")
            .health_check(
                HealthCheck::new("curl -fsS http://127.0.0.1:3000/health")
                    .interval_secs(5)
                    .timeout_secs(2)
                    .max_failures(3),
            )
            .wait_ready(true)
            .ready_timeout_secs(60),
    )
    .await?; // returns only after the first passing check`;

	const limits = `use oxmgr_sdk::{ResourceLimits, StartOptions};

StartOptions::new("node server.js")
    .name("web")
    .cluster(true)
    .cluster_instances(4)          // Node.js cluster mode
    .reuse_port(true)              // SO_REUSEPORT zero-downtime reloads
    .stop_signal("SIGINT")
    .stop_timeout_secs(15)         // grace period before SIGKILL
    .resource_limits(
        ResourceLimits::new()
            .max_memory_mb(512)
            .max_cpu_percent(150.0)
            .cgroup_enforce(true), // hard limits through cgroup v2 on Linux
    );`;

	const watch = `StartOptions::new("cargo run --release")
    .name("dev-server")
    .watch(true)
    .watch_path("src")
    .watch_path("Cargo.toml")
    .ignore_watch("target")
    .watch_delay_secs(1);`;

	const lifecycle = `use oxmgr_sdk::ErrorCode;

client.restart("api").await?;         // stop + start
client.reload("api").await?;          // zero-downtime where supported
let outcome = client.stop("api").await?;
println!("{}", outcome.message);      // the daemon's summary line
client.delete("api").await?;          // stops first, then forgets the process

// Targets are names or numeric ids.
client.restart("3").await?;

// Every process at once.
let stopped = client.stop_all().await?;
println!("stopped {} processes", stopped.len());

// Treat "already gone" as success.
match client.delete("old-worker").await {
    Ok(_) => {}
    Err(err) if err.code() == ErrorCode::ProcessNotFound => {}
    Err(err) => return Err(err),
}`;

	const inspect = `use std::time::Duration;
use oxmgr_sdk::ProcessStatus;

for p in client.list().await? {
    println!(
        "{:<20} {:<10} pid {:<7} cpu {:>5.1}%  mem {:>6} MiB  restarts {}",
        p.name,
        p.status.to_string(),
        p.pid.map_or("-".into(), |pid| pid.to_string()),
        p.cpu_percent,
        p.memory_bytes / 1024 / 1024,
        p.restart_count,
    );
}

let api = client.status("api").await?;          // error if unknown
let maybe = client.find("canary").await?;        // None if unknown
let running = client
    .wait_for_status("api", ProcessStatus::Running, Duration::from_secs(10))
    .await?;`;

	const logs = `use oxmgr_sdk::LogStream;

// Last 100 lines of stderr, oldest first.
for line in client.read_logs("api", LogStream::Stderr, 100).await? {
    eprintln!("{line}");
}

// Or just the file paths, to tail them yourself.
let paths = client.logs("api").await?;
println!("stdout: {}", paths.stdout.display());
println!("stderr: {}", paths.stderr.display());`;

	const job = `let backup = client
    .start(
        StartOptions::new("./scripts/backup.sh")
            .name("nightly-backup")
            .cwd("/srv/app")
            .schedule("0 3 * * *"), // UTC
    )
    .await?;
assert!(backup.is_job());
println!("next run at {:?}", backup.next_run_at); // Unix seconds

client.restart("nightly-backup").await?; // run it now

for run in client.status("nightly-backup").await?.job_runs {
    println!(
        "{:?} {} in {}s exit {:?}",
        run.trigger,
        if run.success { "ok" } else { "FAILED" },
        run.duration_secs,
        run.exit_code,
    );
}`;

	const daemonOps = `// Git-backed processes: pull and reload what changed.
let summary = client.pull(Some("api")).await?;
let all = client.pull(None).await?;

// Stop the daemon gracefully (it stops its processes first).
client.shutdown().await?;`;

	const options = [
		['new(command)', '', 'Command line, split by the daemon with shell-word rules; must not be empty'],
		['name(name)', 'derived by the daemon', '[A-Za-z0-9_-]+, not "all"'],
		['cwd(path)', "the caller's current directory", 'Working directory'],
		['env(key, value) / envs(iter)', 'empty', 'Key must not be empty or contain "="'],
		['restart_policy(policy)', 'OnFailure', 'Always, OnFailure or Never'],
		['max_restarts(n)', '10', 'Restart budget'],
		['crash_restart_limit(n)', '3', 'Restarts in the crash-loop window before the daemon gives up'],
		['restart_delay_secs(n) / start_delay_secs(n)', '0', 'Delay before an automatic restart / before the first start'],
		['health_check(HealthCheck)', 'none', 'HealthCheck::new(cmd): every 30 s, 5 s timeout, 3 failures'],
		['wait_ready(bool) / ready_timeout_secs(n)', 'false / 30', 'Needs a health check; timeout at least 1'],
		['stop_signal(sig) / stop_timeout_secs(n)', 'daemon default (SIGTERM) / 5', 'Graceful stop, then SIGKILL; timeout at least 1'],
		['pre_reload_cmd(cmd)', 'none', 'Command run before a reload, for example a build'],
		['watch(bool), watch_path, ignore_watch, watch_delay_secs', 'off', 'Watch options require watch(true)'],
		['cluster(bool) / cluster_instances(n)', 'off', 'Instances require cluster(true), at least 1'],
		['namespace(ns)', 'none', 'Group label, also usable in event filters'],
		['resource_limits(ResourceLimits)', 'none', 'Memory, CPU, cgroup enforcement, GPU denial'],
		['reuse_port(bool)', 'false', 'SO_REUSEPORT zero-downtime reloads'],
		['log_date_format(Option<String>)', '%Y-%m-%d %H:%M:%S', 'None disables timestamps in log files'],
		['cron_restart(expr)', 'none', 'Periodic restarts of a long-running service'],
		['schedule(expr)', 'none', 'Turns the process into a scheduled job']
	];

	const commands = [
		['list()', 'Vec<ManagedProcess>', 'All processes'],
		['status(target)', 'ManagedProcess', 'One process; PROCESS_NOT_FOUND if unknown'],
		['find(target)', 'Option<ManagedProcess>', 'Like status, None if unknown'],
		['start(StartOptions)', 'ManagedProcess', 'Starts a process or registers a scheduled job'],
		['stop / restart / reload / delete(target)', 'CommandOutcome', 'message plus the affected process(es)'],
		['stop_all / restart_all / delete_all()', 'Vec<ManagedProcess>', 'The same for every process'],
		['pull(Option<&str>)', 'String', 'Git pull and reload, one or all Git-backed processes'],
		['logs(target)', 'ProcessLogs', 'Paths of the stdout and stderr log files'],
		['read_logs(target, LogStream, lines)', 'Vec<String>', 'Last lines of a log, oldest first'],
		['wait_for_status(target, status, timeout)', 'ManagedProcess', 'Polls every 100 ms until the status is reached'],
		['ping() / is_daemon_running()', '() / bool', 'Reachable and authenticated'],
		['shutdown()', '()', 'Graceful daemon shutdown']
	];

	const fields = [
		['id, name, namespace', 'Identity'],
		['status, desired_state, pid', 'ProcessStatus (Running, Stopped, Crashed, Restarting, Errored, Scheduled), what the daemon aims for, OS pid while running'],
		['cpu_percent, memory_bytes, last_metrics_at', 'Latest metrics sample'],
		['restart_count, last_exit_code, last_error', 'Crash information, last_error includes the stderr tail'],
		['health_status, health_failures, last_health_error', 'Health check verdict'],
		['last_started_at, last_stopped_at', 'Unix seconds'],
		['schedule, next_run_at, job_runs', 'Scheduled jobs: the last 20 runs with trigger, duration and exit code'],
		['stdout_log, stderr_log', 'Log file paths'],
		['command, args, cwd, restart_policy, ...', 'The full configuration, as set at start'],
		['env', 'Always empty: the daemon never sends environment values over the wire']
	];
</script>

<svelte:head>
	<title>Managing Processes: Oxmgr Rust SDK</title>
	<meta name="description" content="Start, stop, restart, reload and delete processes from Rust with oxmgr-sdk: StartOptions, health-gated readiness, resource limits, file watching, logs and scheduled jobs." />
	<link rel="canonical" href="https://oxmgr.empellio.com/sdk/processes" />
	<meta property="og:title" content="Oxmgr Rust SDK: Managing Processes" />
	<meta property="og:description" content="StartOptions, lifecycle commands, readiness, logs and scheduled jobs from Rust." />
	<meta property="og:url" content="https://oxmgr.empellio.com/sdk/processes" />
</svelte:head>

<div class="mb-10 sm:mb-12">
	<p class="section-label">Rust SDK</p>
	<h1 class="section-title text-3xl sm:text-4xl lg:text-5xl mb-4">Managing Processes</h1>
	<p class="text-zinc-400 text-base sm:text-lg leading-relaxed max-w-2xl">
		Everything <code class="code-inline">oxmgr start</code>, <code class="code-inline">stop</code>,
		<code class="code-inline">list</code> and <code class="code-inline">logs</code> do, as typed async calls. Options and
		defaults are identical to the CLI, so a process started from Rust behaves exactly like one started from the terminal.
	</p>
</div>

<div class="space-y-12">
	<div>
		<h2 class="doc-heading">Start a process</h2>
		<CodeBlock code={start} language="rust" />
		<p class="doc-text mt-4">
			<code class="code-inline">StartOptions</code> is validated before anything is sent: an empty command, an invalid name or
			a contradictory combination (for example watch paths without <code class="code-inline">watch(true)</code>) fails with
			<code class="code-inline">ErrorCode::InvalidArgument</code> and the daemon never sees the request. Starting a name that
			already exists fails with <code class="code-inline">DuplicateProcessName</code>.
		</p>
	</div>

	<div>
		<h2 class="doc-heading">Wait until it is ready</h2>
		<p class="doc-text mb-4">
			A started process is not necessarily serving yet. With a
			<a href="/docs/health-checks" class="text-zinc-300 hover:text-white underline underline-offset-2">health check</a>
			and <code class="code-inline">wait_ready(true)</code>, <code class="code-inline">start</code> returns only when the check
			passed, and fails if it does not pass within <code class="code-inline">ready_timeout_secs</code>:
		</p>
		<CodeBlock code={ready} language="rust" />
		<p class="doc-text mt-4">
			The request deadline grows by <code class="code-inline">start_delay_secs + ready_timeout_secs</code> on its own, so a
			slow boot does not trip the 30-second default. This is the building block for blue-green deploys: start the new
			version under a new name, wait for ready, then stop the old one.
		</p>
	</div>

	<div>
		<h2 class="doc-heading">All start options</h2>
		<DocTable headers={['Method', 'Default', 'Rule']} rows={options} />
	</div>

	<div>
		<h2 class="doc-heading">Clusters, limits and graceful stops</h2>
		<CodeBlock code={limits} language="rust" />
		<p class="doc-text mt-4">
			See <a href="/docs/resource-limits" class="text-zinc-300 hover:text-white underline underline-offset-2">Resource Limits</a>
			for what each limit does on each platform.
		</p>
	</div>

	<div>
		<h2 class="doc-heading">Restart on file changes</h2>
		<CodeBlock code={watch} language="rust" />
	</div>

	<div>
		<h2 class="doc-heading">Lifecycle commands</h2>
		<CodeBlock code={lifecycle} language="rust" />
		<p class="doc-text mt-4">
			<code class="code-inline">reload("all")</code> is rejected locally, like in the CLI. Each command returns a
			<code class="code-inline">CommandOutcome</code> with the daemon's <code class="code-inline">message</code>, the affected
			<code class="code-inline">process</code> and, for <code class="code-inline">all</code>, the list of
			<code class="code-inline">processes</code>.
		</p>
	</div>

	<div>
		<h2 class="doc-heading">Inspect processes</h2>
		<CodeBlock code={inspect} language="rust" />
		<p class="doc-text mt-5 mb-4">The most useful fields of <code class="code-inline">ManagedProcess</code>:</p>
		<DocTable headers={['Field', 'Meaning']} rows={fields} />
		<p class="doc-text mt-4">
			Helpers: <code class="code-inline">is_running()</code> (status Running with a pid),
			<code class="code-inline">is_job()</code> (has a schedule) and <code class="code-inline">command_line()</code>
			(command and arguments as one string). Unknown statuses from a newer daemon decode as
			<code class="code-inline">ProcessStatus::Unknown</code> instead of failing.
		</p>
	</div>

	<div>
		<h2 class="doc-heading">Read logs</h2>
		<CodeBlock code={logs} language="rust" />
		<p class="doc-text mt-4">
			<code class="code-inline">read_logs</code> reads the end of the log file directly, backwards, so it is fast even for
			large files. For a live feed of new lines use the <code class="code-inline">log:out</code> and
			<code class="code-inline">log:err</code> <a href="/sdk/events" class="text-zinc-300 hover:text-white underline underline-offset-2">events</a>.
		</p>
	</div>

	<div>
		<h2 class="doc-heading">Scheduled jobs</h2>
		<p class="doc-text mb-4">
			A process with a <code class="code-inline">schedule</code> is a
			<a href="/docs/scheduled-jobs" class="text-zinc-300 hover:text-white underline underline-offset-2">cron job</a>:
			it is registered with the status <code class="code-inline">Scheduled</code>, runs to completion at each occurrence
			and keeps a history of its runs.
		</p>
		<CodeBlock code={job} language="rust" />
	</div>

	<div>
		<h2 class="doc-heading">Git pulls and daemon shutdown</h2>
		<CodeBlock code={daemonOps} language="rust" />
	</div>

	<div>
		<h2 class="doc-heading">Command reference</h2>
		<DocTable headers={['Method', 'Returns', 'Description']} rows={commands} code={[0, 1]} />
		<p class="doc-text mt-4">
			Every method returns <code class="code-inline">oxmgr_sdk::Result&lt;T&gt;</code>. Full signatures and docs are on
			<a href="https://docs.rs/oxmgr-sdk/latest/oxmgr_sdk/struct.Client.html" target="_blank" rel="noopener noreferrer" class="text-zinc-300 hover:text-white underline underline-offset-2">docs.rs</a>.
		</p>
	</div>
</div>
