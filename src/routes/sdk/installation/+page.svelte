<script lang="ts">
	import CodeBlock from '$lib/components/CodeBlock.svelte';
	import DocTable from '$lib/components/DocTable.svelte';
	import { CRATE_URL } from '$lib/sdk';

	const add = `cargo add oxmgr-sdk
cargo add tokio --features macros,rt-multi-thread
cargo add futures-util   # only for event streams (StreamExt)`;

	const toml = `[dependencies]
oxmgr-sdk = "0.1"
tokio = { version = "1", features = ["macros", "rt-multi-thread"] }
futures-util = "0.3" # for StreamExt on event streams`;

	const http = `[dependencies]
# HTTP API over plain HTTP (the dashboard on loopback)
oxmgr-sdk = { version = "0.1", features = ["http"] }

# or with TLS, for an API published behind an HTTPS reverse proxy
oxmgr-sdk = { version = "0.1", features = ["http-tls"] }`;

	const check = `use oxmgr_sdk::Client;

#[tokio::main]
async fn main() -> oxmgr_sdk::Result<()> {
    let client = Client::new();
    client.ping().await?;
    println!("connected to the daemon in {}", client.endpoints().home.display());
    Ok(())
}`;

	const daemon = `oxmgr daemon run        # foreground, for a service manager or a container
oxmgr list              # any CLI command also starts the daemon in the background`;

	const requirements = [
		['oxmgr', '0.7.0 or newer', 'Older daemons use the unauthenticated protocol and are refused'],
		['Rust', '1.88 or newer (MSRV)', 'Edition 2021; the MSRV is tested in CI'],
		['Async runtime', 'tokio 1.x', 'Any multi-threaded or current-thread runtime'],
		['Same user', 'as the daemon', 'The key file is only readable by the user that runs oxmgr']
	];

	const features = [
		['(default)', 'Client, events, StartOptions, all types. No HTTP dependencies.'],
		['http', 'oxmgr_sdk::http::HttpClient over plain HTTP, for the loopback dashboard API and /metrics.'],
		['http-tls', 'http plus TLS through the platform TLS stack, for an API behind an HTTPS reverse proxy.']
	];

	const platforms = [
		['Linux', 'yes', 'yes', 'yes'],
		['macOS', 'yes', 'yes', 'yes'],
		['Windows', 'yes', 'no (UNSUPPORTED)', 'yes']
	];
</script>

<svelte:head>
	<title>Installation: Oxmgr Rust SDK</title>
	<meta name="description" content="Install the oxmgr-sdk crate: requirements, cargo add, the http and http-tls feature flags, supported platforms and a first connection check." />
	<link rel="canonical" href="https://oxmgr.empellio.com/sdk/installation" />
	<meta property="og:title" content="Install the Oxmgr Rust SDK" />
	<meta property="og:description" content="Requirements, Cargo setup, feature flags and platforms for oxmgr-sdk." />
	<meta property="og:url" content="https://oxmgr.empellio.com/sdk/installation" />
</svelte:head>

<div class="mb-10 sm:mb-12">
	<p class="section-label">Rust SDK</p>
	<h1 class="section-title text-3xl sm:text-4xl lg:text-5xl mb-4">Installation</h1>
	<p class="text-zinc-400 text-base sm:text-lg leading-relaxed max-w-2xl">
		<a href={CRATE_URL} target="_blank" rel="noopener noreferrer" class="text-zinc-200 hover:text-white underline underline-offset-2">oxmgr-sdk</a>
		is published on crates.io. It needs a running Oxmgr daemon on the same machine and a tokio runtime.
	</p>
</div>

<div class="space-y-12">
	<div>
		<h2 class="doc-heading">Requirements</h2>
		<DocTable headers={['', 'Version', 'Note']} rows={requirements} code={[0]} />
	</div>

	<div>
		<h2 class="doc-heading">Add the crate</h2>
		<CodeBlock code={add} language="bash" filename="terminal" />
		<p class="doc-text mt-5 mb-4">Or edit <code class="code-inline">Cargo.toml</code> directly:</p>
		<CodeBlock code={toml} language="toml" filename="Cargo.toml" />
		<p class="doc-text mt-4">
			Before 1.0 a minor version may contain breaking changes and a patch version never does, so
			<code class="code-inline">"0.1"</code> picks up fixes without surprises.
		</p>
	</div>

	<div>
		<h2 class="doc-heading">Feature flags</h2>
		<p class="doc-text mb-4">
			The default build has no HTTP stack. Enable a feature only if you call the HTTP API; the IPC client and the event
			stream need nothing extra.
		</p>
		<DocTable headers={['Feature', 'Adds']} rows={features} />
		<CodeBlock code={http} language="toml" filename="Cargo.toml" />
	</div>

	<div>
		<h2 class="doc-heading">Supported platforms</h2>
		<DocTable headers={['Platform', 'Commands (IPC)', 'Event stream', 'HTTP API']} rows={platforms} code={[0]} />
		<p class="doc-text mt-4">
			The event socket is a Unix domain socket, so on Windows <code class="code-inline">Client::events</code> returns
			<code class="code-inline">ErrorCode::Unsupported</code>. Poll <code class="code-inline">list()</code> or use
			<code class="code-inline">HttpClient::history</code> there instead.
		</p>
	</div>

	<div>
		<h2 class="doc-heading">Make sure the daemon runs</h2>
		<p class="doc-text mb-4">
			The SDK never starts the daemon by itself. On a server it usually runs as a
			<a href="/docs/system-services" class="text-zinc-300 hover:text-white underline underline-offset-2">system service</a>;
			during development any CLI command starts it:
		</p>
		<CodeBlock code={daemon} language="bash" filename="terminal" />
	</div>

	<div>
		<h2 class="doc-heading">Check the connection</h2>
		<CodeBlock code={check} language="rust" filename="src/main.rs" />
		<p class="doc-text mt-4">
			If this prints the home directory, everything is in place. A
			<code class="code-inline">KEY_NOT_FOUND</code> or <code class="code-inline">DAEMON_UNAVAILABLE</code> error means the SDK
			looks at a different installation than the CLI; see
			<a href="/sdk/troubleshooting" class="text-zinc-300 hover:text-white underline underline-offset-2">Troubleshooting</a>.
		</p>
	</div>
</div>
