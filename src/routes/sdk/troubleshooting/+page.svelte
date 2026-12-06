<script lang="ts">
	import CodeBlock from '$lib/components/CodeBlock.svelte';
	import DocTable from '$lib/components/DocTable.svelte';

	const diagnose = `oxmgr doctor                  # checks the installation and environment
echo "$OXMGR_HOME"            # must match what your program sees
ls -l "$OXMGR_HOME/daemon.key"  # -rw------- and owned by you`;

	const debug = `let client = oxmgr_sdk::Client::new();
println!("{:#?}", client.endpoints()); // what the SDK resolved

if let Err(err) = client.ping().await {
    // Display gives the human message, the code is stable.
    eprintln!("{} ({})", err, err.code());
}`;

	const testDaemon = `use std::process::{Child, Command};
use std::time::Duration;
use oxmgr_sdk::{Client, Endpoints, RetryPolicy};

/// An isolated daemon for one test: private home, free ports.
struct TestDaemon {
    child: Child,
    _home: tempfile::TempDir,
    client: Client,
}

impl TestDaemon {
    async fn start(ipc_port: u16, api_port: u16) -> Self {
        // Keep the path short: Unix socket paths are limited to about 104 bytes.
        let home = tempfile::Builder::new().prefix("ox-").tempdir_in("/tmp").unwrap();
        let ipc = format!("127.0.0.1:{ipc_port}");
        let api = format!("127.0.0.1:{api_port}");
        let child = Command::new("oxmgr")
            .args(["daemon", "run"])
            .env("OXMGR_HOME", home.path())
            .env("OXMGR_DAEMON_ADDR", &ipc)
            .env("OXMGR_API_ADDR", &api)
            .spawn()
            .unwrap();
        let client = Client::builder()
            .endpoints(Endpoints::for_home(home.path()).with_daemon_addr(ipc).with_api_addr(api))
            .retry(RetryPolicy::none())
            .build();
        for _ in 0..200 {
            if client.is_daemon_running().await {
                break;
            }
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
        Self { child, _home: home, client }
    }
}

impl Drop for TestDaemon {
    fn drop(&mut self) {
        let _ = self.child.kill();
    }
}`;

	const symptoms = [
		['KEY_NOT_FOUND', 'The daemon never ran for this OXMGR_HOME. Run oxmgr daemon run (or any CLI command) once, as the same user.'],
		['KEY_INSECURE', 'chmod 600 <OXMGR_HOME>/daemon.key and make sure the current user owns it.'],
		['DAEMON_UNAVAILABLE', 'The daemon is not running, or your program sees a different OXMGR_HOME / OXMGR_DAEMON_ADDR than the CLI (systemd units and cron have their own environment).'],
		['AUTHENTICATION_FAILED, "wrong key proof"', 'The key file was replaced after the daemon started. Restart the daemon.'],
		['AUTHENTICATION_FAILED, "no valid handshake reply"', 'Another program owns the port, or the daemon is older than 0.7.0. Run oxmgr daemon stop once after upgrading.'],
		['No events right after start', 'The subscription was opened after the action. Subscribe first, then act.'],
		['A crash produced no process:crashed', 'The daemon restarted it: listen to process:restarting too. process:crashed means no restart follows.'],
		['Event socket fails with a long OXMGR_HOME', 'Unix socket paths are limited to about 104 bytes. Use a shorter home directory.'],
		['UNSUPPORTED from events()', 'Windows has no event socket. Poll list() or use HttpClient::history.'],
		['TIMEOUT on start with a slow app', 'Raise ready_timeout_secs; the deadline already includes it. For slow machines raise request_timeout too.'],
		['HTTP 404 "the web dashboard is disabled"', 'Start the daemon with OXMGR_DASHBOARD=1.'],
		['HTTP 401 "sign-in required"', 'Pass basic_auth with OXMGR_DASHBOARD_USER / OXMGR_DASHBOARD_PASS.'],
		['HTTP 403 "unexpected Host header"', 'Without credentials the dashboard only answers loopback Host headers. Configure credentials for remote access.']
	];
</script>

<svelte:head>
	<title>Troubleshooting: Oxmgr Rust SDK</title>
	<meta name="description" content="Fix common oxmgr-sdk problems: missing or insecure keys, an unreachable daemon, authentication failures, missing events, HTTP 401/403/404, and run an isolated daemon in your tests." />
	<link rel="canonical" href="https://oxmgr.empellio.com/sdk/troubleshooting" />
	<meta property="og:title" content="Oxmgr Rust SDK: Troubleshooting" />
	<meta property="og:description" content="Symptoms, causes and fixes for oxmgr-sdk, plus testing against a real daemon." />
	<meta property="og:url" content="https://oxmgr.empellio.com/sdk/troubleshooting" />
</svelte:head>

<div class="mb-10 sm:mb-12">
	<p class="section-label">Rust SDK</p>
	<h1 class="section-title text-3xl sm:text-4xl lg:text-5xl mb-4">Troubleshooting</h1>
	<p class="text-zinc-400 text-base sm:text-lg leading-relaxed max-w-2xl">
		Almost every problem comes down to the SDK looking at a different installation than you think. Start by printing what
		it resolved.
	</p>
</div>

<div class="space-y-12">
	<div>
		<h2 class="doc-heading">First checks</h2>
		<CodeBlock code={debug} language="rust" />
		<div class="mt-4">
			<CodeBlock code={diagnose} language="bash" filename="terminal" />
		</div>
	</div>

	<div>
		<h2 class="doc-heading">Symptoms and fixes</h2>
		<DocTable headers={['Symptom', 'Cause and fix']} rows={symptoms} />
	</div>

	<div>
		<h2 class="doc-heading">Testing your integration</h2>
		<p class="doc-text mb-4">
			Run a real daemon per test with its own <code class="code-inline">OXMGR_HOME</code> and free ports. Tests then run in
			parallel and never touch the daemon you use for development. The SDK's own end-to-end suite works exactly like this:
		</p>
		<CodeBlock code={testDaemon} language="rust" filename="tests/support/mod.rs" />
		<p class="doc-text mt-4">
			With <code class="code-inline">OXMGR_DASHBOARD=1</code> in the daemon environment the same harness covers the HTTP API.
			In CI, install oxmgr from a release (see
			<a href="/docs/installation" class="text-zinc-300 hover:text-white underline underline-offset-2">Installation</a>)
			before running the tests.
		</p>
	</div>

	<div class="border border-zinc-800/70 rounded bg-zinc-900/30 px-5 py-4">
		<h3 class="text-sm font-semibold text-zinc-300 mb-2">Still stuck?</h3>
		<p class="doc-text">
			Open an issue on <a href="https://github.com/Vladimir-Urik/oxmgr-sdk-rs/issues" target="_blank" rel="noopener noreferrer" class="text-zinc-300 hover:text-white underline underline-offset-2">GitHub</a>
			with the output of <code class="code-inline">oxmgr doctor</code>, the printed endpoints and the error code.
		</p>
	</div>
</div>
