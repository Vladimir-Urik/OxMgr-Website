<script lang="ts">
	import CodeBlock from '$lib/components/CodeBlock.svelte';
	import DocTable from '$lib/components/DocTable.svelte';

	const cargo = `[dependencies]
oxmgr-sdk = { version = "0.1", features = ["http"] }     # plain HTTP
# oxmgr-sdk = { version = "0.1", features = ["http-tls"] } # behind HTTPS`;

	const local = `use oxmgr_sdk::http::HttpClient;
use oxmgr_sdk::LogStream;

// Defaults to http://<OXMGR_API_ADDR>, the same address the daemon listens on.
let api = HttpClient::builder().build()?;

for p in api.list_processes().await? {
    println!("{} {}", p.name, p.status);
}
let tail = api.tail_logs("api", LogStream::Stderr, 200).await?;
for line in tail.lines {
    println!("{line}");
}`;

	const remote = `use std::time::Duration;
use oxmgr_sdk::http::HttpClient;

let api = HttpClient::builder()
    .base_url("https://ox.example.com")
    .basic_auth("admin", std::env::var("OXMGR_DASHBOARD_PASS").unwrap_or_default())
    .timeout(Duration::from_secs(10))
    .build()?;

api.restart("api").await?;
api.stop("all").await?;`;

	const history = `use oxmgr_sdk::{BusEvent, EventFilter};

// The last 50 lifecycle events of one process.
let filter = EventFilter::new().event("process:*");
for event in api.history(Some("api"), 50).await? {
    if filter.matches(&event) {
        println!("[{}] {}", event.at(), event.name());
    }
}`;

	const metrics = `// Prometheus text format, served even without the dashboard.
let text = api.metrics().await?;
let up = text.lines().filter(|l| l.starts_with("oxmgr_process_up") && l.ends_with(" 1")).count();
println!("{up} processes up");

// Trigger a Git pull deploy with the process's webhook secret.
let message = api.pull_webhook("api", &std::env::var("PULL_SECRET").unwrap_or_default()).await?;`;

	const errors = `use oxmgr_sdk::{Error, ErrorCode};

match api.get_process("nope").await {
    Err(err) if err.code() == ErrorCode::ProcessNotFound => println!("not there"),
    Err(Error::Http { status: 401, .. }) => println!("wrong credentials"),
    Err(err) => return Err(err),
    Ok(p) => println!("{}", p.name),
}`;

	const enable = `OXMGR_DASHBOARD=1 oxmgr daemon run

# On a non-loopback address the dashboard requires credentials:
OXMGR_API_ADDR=0.0.0.0:51234 \\
OXMGR_DASHBOARD=1 \\
OXMGR_DASHBOARD_USER=admin \\
OXMGR_DASHBOARD_PASS='a long random password' \\
oxmgr daemon run`;

	const methods = [
		['list_processes()', 'Vec<ManagedProcess>', 'GET /api/processes', 'yes'],
		['get_process(name)', 'ManagedProcess', 'GET /api/processes/<name>', 'yes'],
		['tail_logs(name, LogStream, lines)', 'LogTail', 'GET /api/processes/<name>/logs', 'yes'],
		['history(Option<&str>, limit)', 'Vec<BusEvent>', 'GET /api/history', 'yes'],
		['stop / restart / reload(target)', 'String', 'POST /api/processes/<target>/<action>', 'yes'],
		['action(target, HttpAction)', 'String', 'the same, action as a value', 'yes'],
		['metrics()', 'String', 'GET /metrics', 'no'],
		['pull_webhook(name, secret)', 'String', 'POST /pull/<name>', 'no']
	];

	const whenToUse = [
		['Client (IPC)', 'Same machine, same user. Every command including start and delete, and the event stream. No dashboard needed.'],
		['HttpClient', 'Another machine or another user, through a reverse proxy. Read processes, logs and history, stop, restart, reload, metrics. No start or delete.']
	];
</script>

<svelte:head>
	<title>HTTP API: Oxmgr Rust SDK</title>
	<meta name="description" content="Use the Oxmgr HTTP API from Rust with oxmgr-sdk's HttpClient: list processes, tail logs, read history, restart services, scrape Prometheus metrics and trigger pull webhooks, locally or behind HTTPS." />
	<link rel="canonical" href="https://oxmgr.empellio.com/sdk/http-api" />
	<meta property="og:title" content="Oxmgr Rust SDK: HTTP API" />
	<meta property="og:description" content="HttpClient for the dashboard API, Prometheus metrics and pull webhooks." />
	<meta property="og:url" content="https://oxmgr.empellio.com/sdk/http-api" />
</svelte:head>

<div class="mb-10 sm:mb-12">
	<p class="section-label">Rust SDK</p>
	<h1 class="section-title text-3xl sm:text-4xl lg:text-5xl mb-4">HTTP API</h1>
	<p class="text-zinc-400 text-base sm:text-lg leading-relaxed max-w-2xl">
		<code class="code-inline">oxmgr_sdk::http::HttpClient</code> talks to the daemon's HTTP API, the one behind the
		<a href="/docs/web-dashboard" class="text-zinc-200 hover:text-white underline underline-offset-2">web dashboard</a>.
		Use it when your code runs on another machine, or to read metrics and history.
	</p>
</div>

<div class="space-y-12">
	<div>
		<h2 class="doc-heading">IPC client or HTTP client?</h2>
		<DocTable headers={['', 'Use it for']} rows={whenToUse} />
	</div>

	<div>
		<h2 class="doc-heading">Enable the feature</h2>
		<CodeBlock code={cargo} language="toml" filename="Cargo.toml" />
		<p class="doc-text mt-4">
			The <code class="code-inline">/api/*</code> routes only exist when the daemon runs with the dashboard enabled.
			<code class="code-inline">/metrics</code> and <code class="code-inline">/pull/&lt;name&gt;</code> are always served.
		</p>
		<div class="mt-4">
			<CodeBlock code={enable} language="bash" filename="terminal" />
		</div>
	</div>

	<div>
		<h2 class="doc-heading">On the same machine</h2>
		<CodeBlock code={local} language="rust" />
		<p class="doc-text mt-4">
			On a loopback address the dashboard answers without credentials. Process records come back with environment
			variables removed and webhook secrets redacted.
		</p>
	</div>

	<div>
		<h2 class="doc-heading">Remote, behind HTTPS</h2>
		<p class="doc-text mb-4">
			Publish the API through a reverse proxy with TLS (see
			<a href="/blog/secure-process-dashboard-reverse-proxy" class="text-zinc-300 hover:text-white underline underline-offset-2">securing the dashboard</a>),
			enable <code class="code-inline">http-tls</code> and pass the dashboard credentials:
		</p>
		<CodeBlock code={remote} language="rust" />
		<p class="doc-text mt-4">
			Write requests carry the <code class="code-inline">x-oxmgr-request</code> header the dashboard requires against CSRF, so
			you never need to set it yourself.
		</p>
	</div>

	<div>
		<h2 class="doc-heading">History</h2>
		<p class="doc-text mb-4">
			The daemon keeps the last 200 lifecycle events per process. <code class="code-inline">history</code> returns up to 500 of
			them as the same <code class="code-inline">BusEvent</code> type the event stream uses, which makes it the way to
			catch up after a disconnect, or to get events on Windows:
		</p>
		<CodeBlock code={history} language="rust" />
	</div>

	<div>
		<h2 class="doc-heading">Metrics and pull webhooks</h2>
		<CodeBlock code={metrics} language="rust" />
		<p class="doc-text mt-4">
			Metric names are listed in <a href="/blog/prometheus-grafana-process-metrics" class="text-zinc-300 hover:text-white underline underline-offset-2">Prometheus and Grafana</a>;
			webhook setup in <a href="/docs/git-webhooks" class="text-zinc-300 hover:text-white underline underline-offset-2">Git &amp; Webhooks</a>.
		</p>
	</div>

	<div>
		<h2 class="doc-heading">Errors</h2>
		<p class="doc-text mb-4">
			HTTP errors use the same <code class="code-inline">ErrorCode</code>s as the IPC client where they mean the same thing:
			an unknown process is <code class="code-inline">ProcessNotFound</code>, an unreachable API
			<code class="code-inline">DaemonUnavailable</code>, a timeout <code class="code-inline">Timeout</code>. Every other error
			status is <code class="code-inline">Error::Http</code> with the status code and the server's message.
		</p>
		<CodeBlock code={errors} language="rust" />
	</div>

	<div>
		<h2 class="doc-heading">Method reference</h2>
		<DocTable headers={['Method', 'Returns', 'Endpoint', 'Needs dashboard']} rows={methods} code={[0, 1, 2]} />
		<p class="doc-text mt-4">
			<code class="code-inline">stop</code> and <code class="code-inline">restart</code> accept <code class="code-inline">"all"</code>;
			<code class="code-inline">reload("all")</code> is rejected locally. <code class="code-inline">tail_logs</code> returns at
			most 5000 lines. The default timeout per request is 30 seconds.
		</p>
	</div>
</div>
