<script lang="ts">
	import CodeBlock from '$lib/components/CodeBlock.svelte';
	import { sdkPages, CRATE_URL, DOCS_RS_URL, SDK_REPO_URL } from '$lib/sdk';

	const install = `cargo add oxmgr-sdk
cargo add tokio --features macros,rt-multi-thread`;

	const quickstart = `use oxmgr_sdk::{Client, HealthCheck, RestartPolicy, StartOptions};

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
}`;

	const watch = `use futures_util::StreamExt;
use oxmgr_sdk::{BusEvent, Client, EventFilter, ReconnectPolicy};

let client = Client::new();
let mut events = Box::pin(client.subscribe(
    EventFilter::new().event("process:crashed").event("process:restarting"),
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
}`;

	const features = [
		{
			title: 'Every CLI command, typed',
			desc: 'start, stop, restart, reload, delete, pull, list, status and logs return ManagedProcess structs instead of text you have to parse.'
		},
		{
			title: 'Live event stream',
			desc: 'Crashes with their last stderr lines, restarts, health changes, job results and log lines as a Rust Stream with automatic reconnects.'
		},
		{
			title: 'Authenticated by default',
			desc: 'Speaks the HMAC-SHA256 protocol of oxmgr 0.7: the daemon proves it holds the key before the client sends anything.'
		},
		{
			title: 'Safe retries',
			desc: 'Requests the daemon never received are retried with jittered backoff. Requests it may have acted on never are.'
		},
		{
			title: 'Same rules as the CLI',
			desc: 'Same environment variables, defaults and validation as oxmgr start, so the SDK and the CLI always see the same daemon.'
		},
		{
			title: 'HTTP API client',
			desc: 'Optional HttpClient for the dashboard API, Prometheus metrics and Git pull webhooks, also behind an HTTPS reverse proxy.'
		}
	];

	const useCases = [
		'A deploy tool that starts a new version, waits until it is healthy and only then stops the old one.',
		'A Slack or PagerDuty bridge that posts every crash with the stack trace from stderr.',
		'An internal admin panel or CLI that lists, restarts and tails your services.',
		'Integration tests that run your app under oxmgr and assert on its lifecycle.',
		'A worker autoscaler that starts and deletes processes based on queue depth.'
	];
</script>

<svelte:head>
	<title>Rust SDK: Oxmgr</title>
	<meta name="description" content="oxmgr-sdk is the typed, async Rust client for the Oxmgr process manager: start and manage processes, stream crash and health events, and call the HTTP API from your own code." />
	<link rel="canonical" href="https://oxmgr.empellio.com/sdk" />
	<meta property="og:title" content="Oxmgr Rust SDK" />
	<meta property="og:description" content="Typed, async Rust client for Oxmgr: every command, the live event stream and the HTTP API, authenticated and with safe retries." />
	<meta property="og:url" content="https://oxmgr.empellio.com/sdk" />
</svelte:head>

<div class="mb-10 sm:mb-12">
	<p class="section-label">Rust SDK</p>
	<h1 class="section-title text-3xl sm:text-4xl lg:text-5xl mb-4">oxmgr-sdk</h1>
	<p class="text-zinc-400 text-base sm:text-lg leading-relaxed max-w-2xl">
		Control Oxmgr from your own Rust code. The SDK starts and manages processes, streams what happens to them and
		calls the HTTP API, with the same discovery, defaults and validation as the <code class="code-inline">oxmgr</code> CLI.
	</p>
	<div class="flex flex-wrap gap-2.5 mt-6">
		<a href={CRATE_URL} target="_blank" rel="noopener noreferrer" class="btn-primary text-sm">crates.io ↗</a>
		<a
			href={DOCS_RS_URL}
			target="_blank"
			rel="noopener noreferrer"
			class="inline-flex items-center px-4 py-2 text-sm font-medium text-zinc-300 hover:text-white border border-zinc-800 hover:border-zinc-600 rounded transition-colors"
		>API reference on docs.rs ↗</a>
		<a
			href={SDK_REPO_URL}
			target="_blank"
			rel="noopener noreferrer"
			class="inline-flex items-center px-4 py-2 text-sm font-medium text-zinc-300 hover:text-white border border-zinc-800 hover:border-zinc-600 rounded transition-colors"
		>GitHub ↗</a>
	</div>
</div>

<div class="space-y-12">
	<div>
		<h2 class="doc-heading">What you get</h2>
		<div class="grid sm:grid-cols-2 gap-4">
			{#each features as feature}
				<div class="border border-zinc-800 rounded bg-zinc-900/30 px-4 py-4">
					<p class="text-sm font-semibold text-zinc-200 mb-1.5">{feature.title}</p>
					<p class="text-sm text-zinc-500 leading-relaxed">{feature.desc}</p>
				</div>
			{/each}
		</div>
	</div>

	<div>
		<h2 class="doc-heading">Quick start</h2>
		<p class="doc-step-label">1. Have oxmgr 0.7 or newer installed</p>
		<p class="doc-text mb-6">
			The SDK talks to the Oxmgr daemon on the same machine. If you do not have it yet, follow
			<a href="/docs/installation" class="text-zinc-300 hover:text-white underline underline-offset-2">Installation</a>.
			Any CLI command starts the daemon, and the SDK reports a clear error if it is not running.
		</p>

		<p class="doc-step-label">2. Add the crate</p>
		<CodeBlock code={install} language="bash" filename="terminal" />

		<p class="doc-step-label mt-8">3. Start a service and wait until it is healthy</p>
		<CodeBlock code={quickstart} language="rust" filename="src/main.rs" />
		<p class="doc-text mt-4">
			<code class="code-inline">cargo run</code> and the process shows up in <code class="code-inline">oxmgr list</code>, in the
			terminal UI and in the dashboard like any other. The SDK and the CLI share the same daemon and the same state.
		</p>

		<p class="doc-step-label mt-8">4. React to crashes</p>
		<CodeBlock code={watch} language="rust" filename="src/watch.rs" />
		<p class="doc-text mt-4">
			Event streams need <code class="code-inline">futures-util</code> for <code class="code-inline">StreamExt</code>
			(<code class="code-inline">cargo add futures-util</code>). See <a href="/sdk/events" class="text-zinc-300 hover:text-white underline underline-offset-2">Events</a>
			for filters and every event type.
		</p>
	</div>

	<div>
		<h2 class="doc-heading">What people build with it</h2>
		<ul class="space-y-2.5 text-zinc-400 text-sm">
			{#each useCases as item}
				<li class="flex gap-3">
					<span class="mt-2 w-1.5 h-1.5 rounded-full bg-rust shrink-0"></span>
					<span>{item}</span>
				</li>
			{/each}
		</ul>
	</div>

	<div>
		<h2 class="doc-heading">How it connects</h2>
		<div class="grid sm:grid-cols-3 gap-4">
			<div class="border border-zinc-800 rounded bg-zinc-900/30 px-4 py-4">
				<p class="text-xs font-mono text-rust mb-2">Client</p>
				<p class="text-sm text-zinc-400 leading-relaxed">Commands over an authenticated TCP connection on <code class="code-inline">127.0.0.1</code>, one connection per call.</p>
			</div>
			<div class="border border-zinc-800 rounded bg-zinc-900/30 px-4 py-4">
				<p class="text-xs font-mono text-rust mb-2">Client::events</p>
				<p class="text-sm text-zinc-400 leading-relaxed">Live events from the daemon's Unix socket <code class="code-inline">events.sock</code> (Linux and macOS).</p>
			</div>
			<div class="border border-zinc-800 rounded bg-zinc-900/30 px-4 py-4">
				<p class="text-xs font-mono text-rust mb-2">http::HttpClient</p>
				<p class="text-sm text-zinc-400 leading-relaxed">The dashboard API, <code class="code-inline">/metrics</code> and pull webhooks over HTTP, locally or remotely.</p>
			</div>
		</div>
		<p class="doc-text mt-4">
			The daemon is the single source of truth. The SDK keeps no state of its own, so you can create clients freely and
			share one across tasks (<code class="code-inline">Client</code> is cheap to clone, <code class="code-inline">Send</code> and <code class="code-inline">Sync</code>).
		</p>
	</div>
</div>

<!-- Section nav -->
<div class="mt-16 pt-8 border-t border-zinc-800 grid sm:grid-cols-2 gap-4">
	{#each sdkPages.slice(1) as item}
		<a href={item.href} class="group border border-zinc-800 rounded bg-zinc-900/30 px-4 py-4 hover:border-zinc-700 hover:bg-zinc-800/20 transition-colors">
			<p class="text-sm font-semibold text-zinc-200 group-hover:text-white transition-colors mb-1">{item.label} →</p>
			<p class="text-xs text-zinc-500">{item.desc}</p>
		</a>
	{/each}
</div>
