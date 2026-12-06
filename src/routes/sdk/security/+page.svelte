<script lang="ts">
	import DocTable from '$lib/components/DocTable.svelte';

	const steps = [
		{
			who: 'Client',
			msg: 'hello: protocol version 1 and a fresh random nonce',
			note: 'Nothing secret is sent yet.'
		},
		{
			who: 'Daemon',
			msg: 'hello: its own nonce and HMAC(key, "server-hello", both nonces)',
			note: 'Proves the daemon holds the key. A program squatting the port cannot produce it.'
		},
		{
			who: 'Client',
			msg: 'verifies the proof in constant time, then sends the request with HMAC(key, "request", nonces, body)',
			note: 'Proves the client holds the key. Other users on the machine cannot control your daemon.'
		},
		{
			who: 'Daemon',
			msg: 'runs the request and answers with HMAC(key, "response", nonces, body)',
			note: 'The client rejects a tampered or replayed answer.'
		}
	];

	const guarantees = [
		'The request (process names, commands, environment variables) is only sent after the daemon proved it holds the key.',
		'Fresh nonces on both sides bind every proof to one connection, so recorded traffic cannot be replayed.',
		'Proofs are compared in constant time, and every HMAC input is length-prefixed so fields cannot be shifted between parts.',
		'Frames are size-capped before they are parsed: hello 1 KiB, request 1 MiB, response 64 MiB.',
		'The key file is re-read on every connection, so rotating it (and restarting the daemon) needs no client restart.',
		'A key file owned by another user or readable by group or others is refused with KEY_INSECURE instead of being used.',
		'Process records never contain environment values: the daemon strips them before they leave, over IPC and HTTP.'
	];

	const protocol = [
		['Address', 'TCP 127.0.0.1:<port>; port = 40000 + FNV-1a("uid-<uid>") % 20000 (win-<USERNAME> on Windows)'],
		['Framing', 'One JSON object per line, \\n terminated (\\r\\n accepted)'],
		['MAC', 'HMAC-SHA256, every part prefixed with its length as a big-endian u64'],
		['Labels', 'oxmgr-ipc-v1/server-hello, oxmgr-ipc-v1/request, oxmgr-ipc-v1/response'],
		['Key', '32 random bytes, hex encoded in <OXMGR_HOME>/daemon.key, mode 0600'],
		['Nonces', '32 random bytes per side, hex encoded'],
		['Requests', 'ping, shutdown, start, stop, restart, reload, pull, delete, list, status, logs'],
		['Daemon limits', 'At most 64 clients in the handshake at once; handshake and request within 10 s']
	];

	const eventSocket = [
		['Path', '<OXMGR_HOME>/events.sock, mode 0600 (Unix only)'],
		['Subscribe', 'One filter line within 500 ms, for example {"subscribe":["process:*"],"process":"api"}'],
		['Stream', 'One JSON event per line; at is a Unix timestamp in seconds'],
		['Access control', 'File permissions: only the daemon user can connect']
	];
</script>

<svelte:head>
	<title>Security & Protocol: Oxmgr Rust SDK</title>
	<meta name="description" content="How oxmgr-sdk authenticates to the Oxmgr daemon: the HMAC-SHA256 handshake, the daemon key file, frame limits, the event socket and the wire protocol." />
	<link rel="canonical" href="https://oxmgr.empellio.com/sdk/security" />
	<meta property="og:title" content="Oxmgr Rust SDK: Security & Protocol" />
	<meta property="og:description" content="The authenticated IPC handshake, key file and wire protocol behind oxmgr-sdk." />
	<meta property="og:url" content="https://oxmgr.empellio.com/sdk/security" />
</svelte:head>

<div class="mb-10 sm:mb-12">
	<p class="section-label">Rust SDK</p>
	<h1 class="section-title text-3xl sm:text-4xl lg:text-5xl mb-4">Security & Protocol</h1>
	<p class="text-zinc-400 text-base sm:text-lg leading-relaxed max-w-2xl">
		A localhost port is reachable by every user on the machine, so
		<a href="/blog/localhost-not-security-boundary" class="text-zinc-200 hover:text-white underline underline-offset-2">localhost is not a security boundary</a>.
		Since 0.7 Oxmgr authenticates both sides of every connection, and the SDK implements that protocol in full. You do not
		need any of this to use the SDK; it is here so you can trust it.
	</p>
</div>

<div class="space-y-12">
	<div>
		<h2 class="doc-heading">The handshake</h2>
		<p class="doc-text mb-5">
			Both sides know the per-installation key. Each connection proves it, in both directions, without ever sending it:
		</p>
		<ol class="space-y-3">
			{#each steps as step, i}
				<li class="flex gap-4 border border-zinc-800 rounded bg-zinc-900/30 px-4 py-3.5">
					<span class="font-mono text-xs text-rust mt-0.5 shrink-0">{i + 1}</span>
					<div class="min-w-0">
						<p class="text-sm text-zinc-200"><span class="font-mono text-xs text-zinc-500 mr-2">{step.who}</span>{step.msg}</p>
						<p class="text-xs text-zinc-500 mt-1 leading-relaxed">{step.note}</p>
					</div>
				</li>
			{/each}
		</ol>
	</div>

	<div>
		<h2 class="doc-heading">What that guarantees</h2>
		<ul class="space-y-2.5 text-zinc-400 text-sm">
			{#each guarantees as item}
				<li class="flex gap-3">
					<span class="mt-2 w-1.5 h-1.5 rounded-full bg-rust shrink-0"></span>
					<span>{item}</span>
				</li>
			{/each}
		</ul>
	</div>

	<div>
		<h2 class="doc-heading">The key file</h2>
		<p class="doc-text">
			The daemon creates <code class="code-inline">&lt;OXMGR_HOME&gt;/daemon.key</code> on first start: 32 random bytes,
			hex encoded, mode <code class="code-inline">0600</code>. Whoever can read it can control the daemon, so treat it like an
			SSH private key. Do not commit it, do not bake it into images, and in containers mount it as a secret
			(<code class="code-inline">ClientBuilder::key_file</code>) or pass it in memory (<code class="code-inline">IpcKey::from_hex</code>).
			On Unix the SDK checks ownership and permissions before using the file.
		</p>
	</div>

	<div>
		<h2 class="doc-heading">IPC wire protocol</h2>
		<DocTable headers={['Property', 'Value']} rows={protocol} />
		<p class="doc-text mt-4">
			HMAC and port test vectors live in the SDK repository
			(<a href="https://github.com/Vladimir-Urik/oxmgr-sdk-rs/blob/master/tests/fixtures/vectors.json" target="_blank" rel="noopener noreferrer" class="text-zinc-300 hover:text-white underline underline-offset-2">tests/fixtures/vectors.json</a>),
			useful if you implement the protocol in another language.
		</p>
	</div>

	<div>
		<h2 class="doc-heading">Event socket</h2>
		<DocTable headers={['Property', 'Value']} rows={eventSocket} />
	</div>

	<div>
		<h2 class="doc-heading">HTTP API</h2>
		<p class="doc-text">
			The dashboard API is off by default. On a loopback address it answers only requests with a loopback
			<code class="code-inline">Host</code> header; on any other address it requires
			<code class="code-inline">OXMGR_DASHBOARD_USER</code> and <code class="code-inline">OXMGR_DASHBOARD_PASS</code>, compares
			them in constant time and throttles failed sign-ins. Write requests need the
			<code class="code-inline">x-oxmgr-request</code> header, which <code class="code-inline">HttpClient</code> sends for you.
			Put TLS in front of it with a reverse proxy before exposing it to a network.
		</p>
	</div>

	<div class="border border-zinc-800/70 rounded bg-zinc-900/30 px-5 py-4">
		<h3 class="text-sm font-semibold text-zinc-300 mb-2">Reporting a vulnerability</h3>
		<p class="doc-text">
			Please do not open a public issue. Follow the
			<a href="https://github.com/Vladimir-Urik/oxmgr-sdk-rs/blob/master/SECURITY.md" target="_blank" rel="noopener noreferrer" class="text-zinc-300 hover:text-white underline underline-offset-2">security policy</a>
			of the SDK repository.
		</p>
	</div>
</div>
