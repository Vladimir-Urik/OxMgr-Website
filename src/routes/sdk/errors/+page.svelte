<script lang="ts">
	import CodeBlock from '$lib/components/CodeBlock.svelte';
	import DocTable from '$lib/components/DocTable.svelte';

	const matchCode = `use oxmgr_sdk::{ErrorCode, StartOptions};

match client.start(StartOptions::new("node server.js").name("api")).await {
    Ok(process) => println!("started {}", process.name),
    Err(err) => match err.code() {
        ErrorCode::DuplicateProcessName => {
            // Already there: restart it instead.
            client.restart("api").await?;
        }
        ErrorCode::DaemonUnavailable => {
            eprintln!("oxmgr is not running, start it with: oxmgr daemon run");
        }
        ErrorCode::KeyNotFound | ErrorCode::KeyInsecure => {
            eprintln!("cannot use the oxmgr key: {err}");
        }
        _ => return Err(err.into()),
    },
}`;

	const retryOwn = `use std::time::Duration;

// Your own retry on top, for retryable errors only.
let mut attempt = 0;
let processes = loop {
    match client.list().await {
        Ok(list) => break list,
        Err(err) if err.is_retryable() && attempt < 10 => {
            attempt += 1;
            tokio::time::sleep(Duration::from_secs(1)).await;
        }
        Err(err) => return Err(err.into()),
    }
};`;

	const cancel = `use std::time::Duration;

// Drop the future to cancel: its connection is closed.
match tokio::time::timeout(Duration::from_secs(2), client.list()).await {
    Ok(result) => println!("{} processes", result?.len()),
    Err(_) => eprintln!("gave up after 2 s"),
}`;

	const anyhow = `// oxmgr_sdk::Error implements std::error::Error + Send + Sync + 'static,
// so it works with ? in anyhow, eyre or Box<dyn Error> code.
async fn deploy(client: &oxmgr_sdk::Client) -> anyhow::Result<()> {
    client.restart("api").await?;
    Ok(())
}`;

	const codes = [
		['DaemonUnavailable', 'DAEMON_UNAVAILABLE', 'Nothing listens at the address or socket', 'yes'],
		['AuthenticationFailed', 'AUTHENTICATION_FAILED', 'The peer did not prove the key; nothing was sent', 'no'],
		['KeyNotFound', 'KEY_NOT_FOUND', 'daemon.key is missing', 'no'],
		['KeyInsecure', 'KEY_INSECURE', 'Key file owned by another user or accessible to others', 'no'],
		['KeyInvalid', 'KEY_INVALID', 'Key is not 64 hexadecimal characters', 'no'],
		['Timeout', 'TIMEOUT', 'Connect, request or wait deadline elapsed', 'yes'],
		['ConnectionClosed', 'CONNECTION_CLOSED', 'The connection dropped mid-exchange', 'yes'],
		['Protocol', 'PROTOCOL_ERROR', 'Malformed or oversized frame', 'no'],
		['ProcessNotFound', 'PROCESS_NOT_FOUND', 'Unknown process', 'no'],
		['DuplicateProcessName', 'DUPLICATE_PROCESS_NAME', 'The name is already in use', 'no'],
		['InvalidProcessName', 'INVALID_PROCESS_NAME', 'The daemon rejected the name', 'no'],
		['InvalidCommand', 'INVALID_COMMAND', 'The daemon rejected the command line', 'no'],
		['DaemonError', 'DAEMON_ERROR', 'Any other failure reported by the daemon', 'no'],
		['InvalidArgument', 'INVALID_ARGUMENT', 'Rejected locally, nothing was sent', 'no'],
		['Http', 'HTTP_ERROR', 'The HTTP API returned an error status', 'no'],
		['Unsupported', 'UNSUPPORTED', 'Event socket on Windows', 'no'],
		['Io', 'IO_ERROR', 'Other I/O failure, for example reading a log file', 'no']
	];

	const deadlines = [
		['connect_timeout', '3 s', 'TCP connect plus handshake, per attempt'],
		['request_timeout', '30 s', 'Sending the request and receiving the answer'],
		['start with wait_ready', 'request_timeout + start_delay_secs + ready_timeout_secs', 'Applied automatically'],
		['wait_for / wait_for_status', 'the timeout you pass', 'Whole wait, not per poll']
	];
</script>

<svelte:head>
	<title>Errors & Retries: Oxmgr Rust SDK</title>
	<meta name="description" content="Handle oxmgr-sdk errors by stable ErrorCode, understand which failures the client retries and why that is safe, and control deadlines and cancellation." />
	<link rel="canonical" href="https://oxmgr.empellio.com/sdk/errors" />
	<meta property="og:title" content="Oxmgr Rust SDK: Errors & Retries" />
	<meta property="og:description" content="ErrorCode, retry semantics, deadlines and cancellation in oxmgr-sdk." />
	<meta property="og:url" content="https://oxmgr.empellio.com/sdk/errors" />
</svelte:head>

<div class="mb-10 sm:mb-12">
	<p class="section-label">Rust SDK</p>
	<h1 class="section-title text-3xl sm:text-4xl lg:text-5xl mb-4">Errors & Retries</h1>
	<p class="text-zinc-400 text-base sm:text-lg leading-relaxed max-w-2xl">
		Every fallible call returns <code class="code-inline">oxmgr_sdk::Result&lt;T&gt;</code>. Errors carry a stable code you can
		match on, say whether retrying can help, and the client already retries everything that is safe to retry.
	</p>
</div>

<div class="space-y-12">
	<div>
		<h2 class="doc-heading">Match on the code</h2>
		<p class="doc-text mb-4">
			<code class="code-inline">Error::code()</code> returns an <code class="code-inline">ErrorCode</code>. Codes are part of the
			public API and stay stable across releases; messages are for humans and may change. Never match on message text.
		</p>
		<CodeBlock code={matchCode} language="rust" />
	</div>

	<div>
		<h2 class="doc-heading">Error codes</h2>
		<DocTable headers={['ErrorCode', 'String', 'Meaning', 'Retryable']} rows={codes} code={[0, 1]} />
		<p class="doc-text mt-4">
			The string form (<code class="code-inline">err.code().to_string()</code>) is just as stable as the enum, which makes it a
			good value for logs and metric labels.
		</p>
	</div>

	<div>
		<h2 class="doc-heading">What the client retries for you</h2>
		<p class="doc-text mb-4">Every IPC call runs in two phases, and the phase decides whether a failure may be retried:</p>
		<div class="grid sm:grid-cols-2 gap-4">
			<div class="border border-emerald-500/25 rounded bg-emerald-500/5 px-4 py-4">
				<p class="text-xs font-mono text-emerald-400 mb-2">Phase 1: connect and handshake</p>
				<p class="text-sm text-zinc-400 leading-relaxed">
					Connection refused, timeout or a dropped connection before the request is sent. The daemon has provably not
					seen the request, so it is retried for <strong class="text-zinc-200">every</strong> command, including
					<code class="code-inline">start</code> and <code class="code-inline">delete</code>.
				</p>
			</div>
			<div class="border border-zinc-700 rounded bg-zinc-900/40 px-4 py-4">
				<p class="text-xs font-mono text-zinc-400 mb-2">Phase 2: request and answer</p>
				<p class="text-sm text-zinc-400 leading-relaxed">
					Once the request is sent the daemon may already be acting on it. A failure here is returned as is and never
					retried, so a <code class="code-inline">start</code> can never run twice by accident.
				</p>
			</div>
		</div>
		<p class="doc-text mt-5">
			Retries follow <code class="code-inline">RetryPolicy</code> (default: 2 retries) with full-jitter backoff: a random
			pause between zero and <code class="code-inline">min(max_backoff, initial_backoff × 2^attempt)</code>, 100 ms to 2 s
			by default. Authentication and key errors are never retried, they will not fix themselves.
		</p>
	</div>

	<div>
		<h2 class="doc-heading">Retrying yourself</h2>
		<p class="doc-text mb-4">
			<code class="code-inline">is_retryable()</code> is true for <code class="code-inline">DaemonUnavailable</code>,
			<code class="code-inline">Timeout</code> and <code class="code-inline">ConnectionClosed</code>. For read-only calls you can
			add your own, longer retry on top, for example to wait out a daemon upgrade:
		</p>
		<CodeBlock code={retryOwn} language="rust" />
		<p class="doc-text mt-4">
			Be careful doing the same for <code class="code-inline">start</code>: after a phase 2 timeout the process may exist.
			Check with <code class="code-inline">find(name)</code> before starting again.
		</p>
	</div>

	<div>
		<h2 class="doc-heading">Deadlines</h2>
		<DocTable headers={['Deadline', 'Default', 'Applies to']} rows={deadlines} />
	</div>

	<div>
		<h2 class="doc-heading">Cancellation</h2>
		<p class="doc-text mb-4">
			Cancellation is structural, as usual in async Rust: dropping a future closes its connection, so
			<code class="code-inline">tokio::time::timeout</code>, <code class="code-inline">select!</code> and task aborts all work.
		</p>
		<CodeBlock code={cancel} language="rust" />
		<p class="doc-text mt-4">
			A request dropped after it was sent may still take effect on the daemon, for the same reason phase 2 is never
			retried.
		</p>
	</div>

	<div>
		<h2 class="doc-heading">With anyhow and friends</h2>
		<CodeBlock code={anyhow} language="rust" />
	</div>
</div>
