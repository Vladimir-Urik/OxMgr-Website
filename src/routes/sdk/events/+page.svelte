<script lang="ts">
	import CodeBlock from '$lib/components/CodeBlock.svelte';
	import DocTable from '$lib/components/DocTable.svelte';

	const subscribe = `use futures_util::StreamExt;
use oxmgr_sdk::{BusEvent, Client, EventFilter, ReconnectPolicy};

let client = Client::new();
let mut events = Box::pin(client.subscribe(
    EventFilter::new()
        .event("process:crashed")
        .event("process:restarting")
        .event("health:unhealthy")
        .event("job:finished"),
    ReconnectPolicy::default(),
));

while let Some(event) = events.next().await {
    match event? {
        BusEvent::ProcessCrashed { process, data, .. } => {
            eprintln!("{} crashed (exit {:?}, signal {:?})", process.name, data.exit_code, data.signal);
            for line in &data.stderr_tail {
                eprintln!("  | {line}");
            }
        }
        BusEvent::ProcessRestarting { process, data, .. } => {
            eprintln!(
                "{} exited ({:?}), restart #{} in {}s",
                process.name, data.exit_code, data.restart_count, data.delay_secs,
            );
        }
        BusEvent::HealthUnhealthy { process, data, .. } => {
            eprintln!("{} unhealthy x{}: {}", process.name, data.failures, data.error);
        }
        BusEvent::JobFinished { process, data, .. } if !data.success => {
            eprintln!("job {} failed after {}s", process.name, data.duration_secs);
        }
        _ => {}
    }
}`;

	const single = `use oxmgr_sdk::EventFilter;

// One connection; ends when the daemon shuts down or closes the socket.
let mut stream = client.events(EventFilter::new().event("process:*").process("api")).await?;

while let Some(event) = stream.next_event().await {
    let event = event?;
    println!("[{}] {} {}", event.at(), event.name(), event.process().map_or("", |p| p.name.as_str()));
}
// Dropping the stream unsubscribes.`;

	const filters = `use oxmgr_sdk::EventFilter;

EventFilter::new();                                // everything
EventFilter::all();                                // the same, spelled out
EventFilter::new().event("process:*");             // a whole namespace
EventFilter::new().event("log:err").process("api");// one process, stderr lines
EventFilter::new().events(["process:crashed", "process:errored"]);`;

	const waitFor = `use std::time::Duration;
use oxmgr_sdk::{BusEvent, EventFilter, StartOptions};

// Subscribe first, then act, then await both.
let online = client.wait_for(
    EventFilter::new().event("process:online").process("worker"),
    Duration::from_secs(15),
    |_| true,
);
let started = client.start(StartOptions::new("python worker.py").name("worker"));
let (event, process) = tokio::try_join!(online, started)?;
println!("{} online at {}", process.name, event.at());

// With a predicate: wait for a specific log line.
let ready = client
    .wait_for(
        EventFilter::new().event("log:out").process("api"),
        Duration::from_secs(30),
        |e| e.log_line().is_some_and(|line| line.contains("listening on")),
    )
    .await?;`;

	const logs = `// Follow the stdout and stderr of one process, like "oxmgr logs api -f".
let mut stream = Box::pin(client.subscribe(
    EventFilter::new().event("log:*").process("api"),
    ReconnectPolicy::default(),
));
while let Some(event) = stream.next().await {
    let event = event?;
    if let Some(line) = event.log_line() {
        let tag = if event.name() == "log:err" { "ERR" } else { "OUT" };
        println!("{tag} {line}");
    }
}`;

	const reconnect = `use std::time::Duration;
use oxmgr_sdk::ReconnectPolicy;

// Default: reconnect forever, 100 ms to 5 s jittered backoff.
let forever = ReconnectPolicy::default();

// Give up after 10 consecutive failed connection attempts.
let bounded = ReconnectPolicy::new(Some(10), Duration::from_millis(200), Duration::from_secs(10));`;

	const unknown = `match event {
    BusEvent::ProcessOnline { process, .. } => println!("{} is up", process.name),
    BusEvent::Unknown { name, raw, .. } => {
        // An event added in a newer oxmgr: still delivered, as raw JSON.
        eprintln!("unhandled oxmgr event {name}: {raw}");
    }
    _ => {}
}`;

	const kinds = [
		['process:started', 'ProcessStarted', 'LifecycleData { status }', 'The process was spawned'],
		['process:online', 'ProcessOnline', 'LifecycleData', 'Running (readiness passed, when configured)'],
		['process:stopped', 'ProcessStopped', 'LifecycleData', 'Stopped on request'],
		['process:exited', 'ProcessExited', 'ExitData', 'Exited successfully and will not be restarted'],
		['process:crashed', 'ProcessCrashed', 'ExitData', 'Exited unsuccessfully and will not be restarted; carries the last stderr lines'],
		['process:restarting', 'ProcessRestarting', 'RestartData', 'Exited and an automatic restart is scheduled after delay_secs'],
		['process:errored', 'ProcessErrored', 'LifecycleData', 'Crash-loop limit reached, no more automatic restarts'],
		['log:out / log:err', 'LogOut / LogErr', 'LogLine { line }', 'One line of stdout / stderr'],
		['health:healthy', 'HealthHealthy', '(none)', 'The health check passes again'],
		['health:unhealthy', 'HealthUnhealthy', 'HealthData { error, failures }', 'The health check failed'],
		['job:finished', 'JobFinished', 'JobRunData', 'A scheduled job run ended'],
		['daemon:shutdown', 'DaemonShutdown', '(none)', 'The daemon is stopping'],
		['anything newer', 'Unknown { name, raw }', 'raw JSON', 'Forward compatibility']
	];

	const payloads = [
		['ExitData', 'exit_code, signal, uptime_secs, restart_count, stderr_tail'],
		['RestartData', 'exit_code, signal, uptime_secs, restart_count, delay_secs'],
		['JobRunData', 'success, exit_code, signal, duration_secs, trigger ("schedule" or "manual"), next_run_at, stderr_tail'],
		['EventProcess', 'id, name, namespace, pid, command, cwd (attached to every process event)']
	];

	const accessors = [
		['name()', '&str', 'Wire name, for example "process:crashed"'],
		['at()', 'u64', 'Unix timestamp in seconds'],
		['process()', 'Option<&EventProcess>', 'The process the event belongs to'],
		['log_line()', 'Option<&str>', 'The line of a log:out / log:err event'],
		['BusEvent::from_json(line)', 'Result<BusEvent>', 'Parse one event, for example from your own storage']
	];
</script>

<svelte:head>
	<title>Events: Oxmgr Rust SDK</title>
	<meta name="description" content="Stream Oxmgr events in Rust: crashes with stderr tails, restarts, health changes, job results and log lines, with filters, automatic reconnects and wait_for." />
	<link rel="canonical" href="https://oxmgr.empellio.com/sdk/events" />
	<meta property="og:title" content="Oxmgr Rust SDK: Events" />
	<meta property="og:description" content="Live event stream with filters, reconnects, wait_for and every event type." />
	<meta property="og:url" content="https://oxmgr.empellio.com/sdk/events" />
</svelte:head>

<div class="mb-10 sm:mb-12">
	<p class="section-label">Rust SDK</p>
	<h1 class="section-title text-3xl sm:text-4xl lg:text-5xl mb-4">Events</h1>
	<p class="text-zinc-400 text-base sm:text-lg leading-relaxed max-w-2xl">
		The daemon publishes everything that happens to your processes on an event bus. The SDK turns it into a typed
		<code class="code-inline">Stream</code> of <code class="code-inline">BusEvent</code>s, the same feed behind
		<code class="code-inline">oxmgr events</code>, notifications and the dashboard.
	</p>
</div>

<div class="space-y-12">
	<div>
		<h2 class="doc-heading">Subscribe</h2>
		<p class="doc-text mb-4">
			<code class="code-inline">subscribe</code> returns a stream that reconnects on its own when the connection drops or the
			daemon restarts. Use it for anything long-running: alerting, dashboards, audit logs.
		</p>
		<CodeBlock code={subscribe} language="rust" filename="src/alerts.rs" />
		<p class="doc-text mt-4">
			Which event an unexpected exit produces depends on the restart policy. If the daemon is going to restart the process
			you get <code class="code-inline">process:restarting</code>; if it will not (policy <code class="code-inline">Never</code>
			or the restart budget is used up) you get <code class="code-inline">process:crashed</code>, and after too many crashes in
			a short window <code class="code-inline">process:errored</code>. <code class="code-inline">stderr_tail</code> on a crash
			holds the last lines the process wrote to stderr, usually the stack trace or panic message. The daemon waits for both
			pipes to drain before it publishes the exit, so the final line is never missing.
		</p>
	</div>

	<div class="border border-rust/30 rounded bg-rust/5 px-5 py-4">
		<h3 class="text-sm font-semibold text-zinc-200 mb-2">Subscribe before you act</h3>
		<p class="doc-text">
			Events are delivered from the moment the daemon accepts the connection; there is no replay. If you start a process
			and then subscribe, its <code class="code-inline">process:started</code> event is already gone. Create the
			subscription (or the <code class="code-inline">wait_for</code> future) first, as in the examples below.
		</p>
	</div>

	<div>
		<h2 class="doc-heading">Filters</h2>
		<p class="doc-text mb-4">
			Filtering happens in the daemon, so a narrow filter also means less traffic. Patterns are an exact event name,
			a namespace glob like <code class="code-inline">process:*</code>, or <code class="code-inline">*</code>. An empty
			filter receives everything. <code class="code-inline">process(name)</code> limits the stream to one process.
		</p>
		<CodeBlock code={filters} language="rust" />
		<p class="doc-text mt-4">
			<code class="code-inline">EventFilter::matches(&amp;event)</code> applies the same rules locally, for example to events
			loaded from the HTTP history.
		</p>
	</div>

	<div>
		<h2 class="doc-heading">Wait for one event</h2>
		<p class="doc-text mb-4">
			<code class="code-inline">wait_for</code> resolves with the first event that matches the filter and the predicate, or
			fails with <code class="code-inline">ErrorCode::Timeout</code>. It subscribes when the future is first polled, so join it
			with the action that triggers the event:
		</p>
		<CodeBlock code={waitFor} language="rust" />
	</div>

	<div>
		<h2 class="doc-heading">Follow logs</h2>
		<CodeBlock code={logs} language="rust" />
	</div>

	<div>
		<h2 class="doc-heading">A single subscription</h2>
		<p class="doc-text mb-4">
			<code class="code-inline">events</code> opens exactly one connection and ends after
			<code class="code-inline">daemon:shutdown</code>. It is the right choice for short-lived tools and tests where a restart
			should end the program:
		</p>
		<CodeBlock code={single} language="rust" />
	</div>

	<div>
		<h2 class="doc-heading">Reconnect policy</h2>
		<CodeBlock code={reconnect} language="rust" />
		<p class="doc-text mt-4">
			With a reconnecting stream, <code class="code-inline">daemon:shutdown</code> is still delivered and the stream then waits
			for the daemon to come back. Events published while it was disconnected are not replayed; use the HTTP
			<code class="code-inline">history</code> to fill the gap if you need it. The stream yields an error and ends only after
			<code class="code-inline">max_attempts</code> consecutive failed connection attempts.
		</p>
	</div>

	<div>
		<h2 class="doc-heading">Event types</h2>
		<DocTable headers={['Event', 'BusEvent variant', 'Payload (data)', 'When']} rows={kinds} code={[0, 1]} />
		<div class="mt-5">
			<DocTable headers={['Payload', 'Fields']} rows={payloads} />
		</div>
		<p class="doc-text mt-5 mb-4">Every variant also carries <code class="code-inline">at</code> and, except daemon events, <code class="code-inline">process</code>. Accessors that work on any event:</p>
		<DocTable headers={['Method', 'Returns', 'Description']} rows={accessors} code={[0, 1]} />
	</div>

	<div>
		<h2 class="doc-heading">Forward compatibility</h2>
		<p class="doc-text mb-4">
			A newer daemon may publish events this SDK version does not know. They arrive as
			<code class="code-inline">BusEvent::Unknown</code> instead of breaking your stream, and filters still apply to them.
			<code class="code-inline">BusEvent</code> is <code class="code-inline">#[non_exhaustive]</code>, so always keep a
			<code class="code-inline">_</code> arm:
		</p>
		<CodeBlock code={unknown} language="rust" />
	</div>

	<div class="border border-zinc-800/70 rounded bg-zinc-900/30 px-5 py-4">
		<h3 class="text-sm font-semibold text-zinc-300 mb-2">Linux and macOS only</h3>
		<p class="doc-text">
			The event bus is a Unix socket at <code class="code-inline">&lt;OXMGR_HOME&gt;/events.sock</code> (mode
			<code class="code-inline">0600</code>). On Windows <code class="code-inline">events</code> fails with
			<code class="code-inline">ErrorCode::Unsupported</code>; poll <code class="code-inline">list()</code> or the
			<a href="/sdk/http-api" class="text-zinc-300 hover:text-white underline underline-offset-2">HTTP history</a> instead.
		</p>
	</div>
</div>
