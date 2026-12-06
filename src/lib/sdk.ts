/** Pages of the Rust SDK documentation, in reading order (sidebar, pager, sitemap, llms.txt). */
export const SDK_VERSION = '0.1.0';
export const CRATE_URL = 'https://crates.io/crates/oxmgr-sdk';
export const DOCS_RS_URL = 'https://docs.rs/oxmgr-sdk';
export const SDK_REPO_URL = 'https://github.com/Vladimir-Urik/oxmgr-sdk-rs';

export interface SdkPage {
	href: string;
	label: string;
	desc: string;
}

export const sdkPages: SdkPage[] = [
	{ href: '/sdk', label: 'Overview', desc: 'What the Rust SDK does and a first program in five minutes' },
	{ href: '/sdk/installation', label: 'Installation', desc: 'Requirements, cargo add, feature flags and platforms' },
	{ href: '/sdk/client', label: 'Client & Configuration', desc: 'Daemon discovery, ClientBuilder, keys, timeouts and retries' },
	{ href: '/sdk/processes', label: 'Managing Processes', desc: 'StartOptions, lifecycle commands, readiness, logs and scheduled jobs' },
	{ href: '/sdk/events', label: 'Events', desc: 'Live event stream, filters, reconnects, wait_for and every event type' },
	{ href: '/sdk/http-api', label: 'HTTP API', desc: 'HttpClient for the dashboard API, Prometheus metrics and pull webhooks' },
	{ href: '/sdk/errors', label: 'Errors & Retries', desc: 'ErrorCode, retry semantics, deadlines and cancellation' },
	{ href: '/sdk/security', label: 'Security & Protocol', desc: 'How the client authenticates, the key file and the wire protocol' },
	{ href: '/sdk/troubleshooting', label: 'Troubleshooting', desc: 'Symptoms, causes and fixes, plus testing your own integration' }
];
