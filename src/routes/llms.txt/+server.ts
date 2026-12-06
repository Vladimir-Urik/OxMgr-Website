import type { RequestHandler } from './$types';
import { publishedPosts, SITE_URL } from '$lib/server/posts';
import { SITE_VERSION } from '$lib/version';
import { sdkPages, CRATE_URL, DOCS_RS_URL } from '$lib/sdk';

export const prerender = false;

const docs = [
	['Installation', '/docs/installation', 'npm, Homebrew, Scoop, APT, AUR, Nix or build from source'],
	['Quick Start', '/docs', 'first oxfile.toml, starting and inspecting processes'],
	['CLI Reference', '/docs/cli-reference', 'every command and start flag'],
	['oxfile.toml', '/docs/configuration', 'declarative configuration, every field'],
	['Web Dashboard', '/docs/web-dashboard', 'enable, secure and use the built-in browser dashboard'],
	['Scheduled Jobs', '/docs/scheduled-jobs', 'cron jobs with run history, overlap protection and alerts'],
	['Notifications', '/docs/notifications', 'crash and job alerts to Slack, Discord, Telegram, ntfy, webhooks'],
	['Health Checks', '/docs/health-checks', 'command-based health checks and readiness gating'],
	['Resource Limits', '/docs/resource-limits', 'memory and CPU limits, cgroup v2'],
	['System Services', '/docs/system-services', 'start on boot with systemd, launchd or Task Scheduler'],
	['Git & Webhooks', '/docs/git-webhooks', 'pull-based deploys triggered from CI'],
	['PM2 Migration', '/docs/pm2-migration', 'import and convert ecosystem.config.js'],
	['Environment Variables', '/docs/environment-variables', 'OXMGR_* daemon settings']
];

export const GET: RequestHandler = () => {
	const posts = publishedPosts();
	const text = `# Oxmgr

> Oxmgr is an open source (MIT) process manager written in Rust and a faster, lighter alternative to PM2. It runs and supervises any long-running process (Node.js, Python, Go, Rust, Bun, Deno, Java, PHP, shell scripts) on Linux, macOS and Windows, restarts crashed processes in about 4 ms, and includes a web dashboard, scheduled jobs and crash notifications to Slack, Discord, Telegram, ntfy and webhooks. Current version: ${SITE_VERSION}.

Key facts:
- Install: \`npm install -g oxmgr\` (also Homebrew, Scoop, APT, AUR, Nix, source). Single static binary, no Node.js runtime needed for the daemon.
- Configure processes in a declarative \`oxfile.toml\` and apply it idempotently with \`oxmgr apply\`; PM2 \`ecosystem.config.js\` files can be imported or converted.
- Versus PM2 (GitHub Actions, median of 5 runs): crash recovery 4.0 ms vs 167.7 ms, memory at 100 processes 7 MB vs 144 MB, boot 100.8 ms vs 395.1 ms.
- Web dashboard: \`OXMGR_DASHBOARD=1 oxmgr daemon run\`, then \`oxmgr ui web\`.
- Scheduled jobs: \`oxmgr start "./backup.sh" --schedule "0 3 * * *"\` (cron, UTC).
- Source: https://github.com/Vladimir-Urik/OxMgr

## Docs

${docs.map(([title, path, desc]) => `- [${title}](${SITE_URL}${path}): ${desc}`).join('\n')}

## Rust SDK

The \`oxmgr-sdk\` crate (${CRATE_URL}, API reference ${DOCS_RS_URL}) is the typed, async Rust client for the daemon: every command, the live event stream and the HTTP API.

${sdkPages.map((page) => `- [${page.label}](${SITE_URL}${page.href}): ${page.desc}`).join('\n')}

## Blog

${posts.map((post) => `- [${post.title}](${SITE_URL}/blog/${post.slug}.md): ${post.description}`).join('\n')}

## Optional

- [Full text of the docs and all articles](${SITE_URL}/llms-full.txt)
- [Benchmarks against PM2](${SITE_URL}/benchmark)
- [GitHub repository](https://github.com/Vladimir-Urik/OxMgr)
- [Changelog](https://github.com/Vladimir-Urik/OxMgr/blob/master/CHANGELOG.md)
`;
	return new Response(text, {
		headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' }
	});
};
