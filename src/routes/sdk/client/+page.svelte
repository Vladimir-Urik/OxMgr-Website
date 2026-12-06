<script lang="ts">
	import CodeBlock from '$lib/components/CodeBlock.svelte';
	import DocTable from '$lib/components/DocTable.svelte';

	const basic = `use oxmgr_sdk::Client;

// Reads OXMGR_HOME and OXMGR_DAEMON_ADDR like the CLI.
let client = Client::new();

// Clones share one configuration; hand them to as many tasks as you like.
let for_worker = client.clone();
tokio::spawn(async move {
    let _ = for_worker.list().await;
});`;

	const builder = `use std::time::Duration;
use oxmgr_sdk::{Client, RetryPolicy};

let client = Client::builder()
    .home("/srv/oxmgr")                       // another installation
    .connect_timeout(Duration::from_secs(1))  // connect + handshake, per attempt
    .request_timeout(Duration::from_secs(10)) // waiting for the answer
    .retry(RetryPolicy::new(5, Duration::from_millis(200), Duration::from_secs(3)))
    .build();                                 // no I/O happens here`;

	const endpoints = `let ep = client.endpoints();
println!("home:   {}", ep.home.display());
println!("ipc:    {}", ep.daemon_addr);
println!("http:   {}", ep.api_addr);
println!("key:    {}", ep.key_path.display());
println!("events: {}", ep.event_socket_path.display());`;

	const custom = `use oxmgr_sdk::{Client, Endpoints};

let endpoints = Endpoints::for_home("/tmp/ox-test")
    .with_daemon_addr("127.0.0.1:45123")
    .with_api_addr("127.0.0.1:46123")
    .with_event_socket_path("/tmp/ox-test/events.sock");

let client = Client::builder().endpoints(endpoints).build();`;

	const keys = `use oxmgr_sdk::{Client, IpcKey};

// Default: <home>/daemon.key, re-read on every connection.
let client = Client::builder().key_file("/run/secrets/oxmgr.key").build();

// Or hand over the key directly (for example from a secret store).
let key = IpcKey::from_hex(&std::env::var("OXMGR_KEY").unwrap_or_default())?;
let client = Client::builder().key(key).build();`;

	const noRetry = `use oxmgr_sdk::{Client, RetryPolicy};

// Fail fast: a health probe should not wait for backoff.
let probe = Client::builder().retry(RetryPolicy::none()).build();
let up = probe.is_daemon_running().await;`;

	const env = [
		['OXMGR_HOME', '~/.local/share/oxmgr (Linux), ~/Library/Application Support/oxmgr (macOS), %LOCALAPPDATA%\\oxmgr (Windows)', 'Where the key file and the event socket live'],
		['OXMGR_DAEMON_ADDR', '127.0.0.1:<port derived from the user id>', 'IPC address of the daemon'],
		['OXMGR_API_ADDR', '127.0.0.1:<daemon port + 1000>, or - 5000 for daemon ports from 59000', 'Default base URL of HttpClient']
	];

	const builderRows = [
		['home(path)', 'OXMGR_HOME or the platform data directory', 'oxmgr home directory'],
		['daemon_addr(addr)', 'OXMGR_DAEMON_ADDR or the derived port', 'IPC address'],
		['endpoints(Endpoints)', 'discovered', 'All addresses and paths at once'],
		['key_file(path)', '<home>/daemon.key', 'Key file, re-read on every connection'],
		['key(IpcKey)', 'none', 'Key held in memory instead of a file'],
		['connect_timeout(Duration)', '3 s', 'TCP connect plus handshake, per attempt'],
		['request_timeout(Duration)', '30 s', 'Sending the request and receiving the answer'],
		['retry(RetryPolicy)', '2 retries, 100 ms to 2 s', 'Retries of requests the daemon never received'],
		['build()', '', 'Returns the Client; never touches the network or disk']
	];
</script>

<svelte:head>
	<title>Client & Configuration: Oxmgr Rust SDK</title>
	<meta name="description" content="Configure the oxmgr-sdk Client: daemon discovery from OXMGR_HOME and OXMGR_DAEMON_ADDR, ClientBuilder options, custom endpoints, IPC keys, timeouts and retry policies." />
	<link rel="canonical" href="https://oxmgr.empellio.com/sdk/client" />
	<meta property="og:title" content="Oxmgr Rust SDK: Client & Configuration" />
	<meta property="og:description" content="Daemon discovery, ClientBuilder, keys, timeouts and retries in oxmgr-sdk." />
	<meta property="og:url" content="https://oxmgr.empellio.com/sdk/client" />
</svelte:head>

<div class="mb-10 sm:mb-12">
	<p class="section-label">Rust SDK</p>
	<h1 class="section-title text-3xl sm:text-4xl lg:text-5xl mb-4">Client & Configuration</h1>
	<p class="text-zinc-400 text-base sm:text-lg leading-relaxed max-w-2xl">
		<code class="code-inline">Client</code> is the entry point for every command. Out of the box it finds the same daemon as
		the CLI; the builder lets you point it anywhere and tune timeouts and retries.
	</p>
</div>

<div class="space-y-12">
	<div>
		<h2 class="doc-heading">Create a client</h2>
		<CodeBlock code={basic} language="rust" filename="src/main.rs" />
		<p class="doc-text mt-4">
			A <code class="code-inline">Client</code> holds configuration only. Every call opens its own short-lived, authenticated
			connection, so there is no pool to manage, nothing to close and no reconnect logic to write. Cloning is cheap
			(an <code class="code-inline">Arc</code>) and the client is <code class="code-inline">Send + Sync</code>.
		</p>
	</div>

	<div>
		<h2 class="doc-heading">How the daemon is found</h2>
		<p class="doc-text mb-4">
			The SDK reads the same environment variables as the CLI, so a program run from the same shell talks to the same
			daemon. Values set on the builder win over the environment.
		</p>
		<DocTable headers={['Variable', 'Default', 'Used for']} rows={env} />
		<p class="doc-text mt-4">
			The default port is derived from your user id, so every user on a machine gets their own daemon and their own port.
			Inspect what the client resolved:
		</p>
		<div class="mt-4">
			<CodeBlock code={endpoints} language="rust" />
		</div>
	</div>

	<div>
		<h2 class="doc-heading">ClientBuilder</h2>
		<CodeBlock code={builder} language="rust" />
		<div class="mt-5">
			<DocTable headers={['Method', 'Default', 'Description']} rows={builderRows} />
		</div>
	</div>

	<div>
		<h2 class="doc-heading">Custom endpoints</h2>
		<p class="doc-text mb-4">
			For a second installation, a test daemon or a non-standard setup, describe every address and path explicitly:
		</p>
		<CodeBlock code={custom} language="rust" />
	</div>

	<div>
		<h2 class="doc-heading">The key</h2>
		<p class="doc-text mb-4">
			Oxmgr 0.7 creates a random 32-byte key in <code class="code-inline">&lt;OXMGR_HOME&gt;/daemon.key</code> (mode
			<code class="code-inline">0600</code>). The client proves it knows the key on every connection, which is why only the
			user that runs the daemon can control it. You normally never touch the key; these options exist for containers and
			secret stores:
		</p>
		<CodeBlock code={keys} language="rust" />
		<p class="doc-text mt-4">
			A key file that is owned by another user or readable by others is refused with
			<code class="code-inline">KEY_INSECURE</code>. More in
			<a href="/sdk/security" class="text-zinc-300 hover:text-white underline underline-offset-2">Security & Protocol</a>.
		</p>
	</div>

	<div>
		<h2 class="doc-heading">Timeouts and retries</h2>
		<p class="doc-text mb-4">
			With the defaults, a call to a daemon that is not running fails within a fraction of a second: the connection is
			refused and retried twice with short jittered pauses. A daemon that accepts but never completes the handshake costs
			at most 3 seconds per attempt, one that never answers the request 30 seconds. <code class="code-inline">start</code> with
			<code class="code-inline">wait_ready(true)</code> extends its own deadline by the readiness timeout automatically.
			To fail fast, turn retries off:
		</p>
		<CodeBlock code={noRetry} language="rust" />
		<p class="doc-text mt-4">
			Which failures are retried, and why that is always safe, is explained in
			<a href="/sdk/errors" class="text-zinc-300 hover:text-white underline underline-offset-2">Errors & Retries</a>.
		</p>
	</div>

	<div class="border border-zinc-800/70 rounded bg-zinc-900/30 px-5 py-4">
		<h3 class="text-sm font-semibold text-zinc-300 mb-2">Same user, same machine</h3>
		<p class="doc-text">
			The IPC listener only accepts connections on <code class="code-inline">127.0.0.1</code> and the key file is private
			to the daemon's user. Run your program as that user. To control Oxmgr from another machine, use the
			<a href="/sdk/http-api" class="text-zinc-300 hover:text-white underline underline-offset-2">HTTP API</a>
			behind a reverse proxy instead.
		</p>
	</div>
</div>
