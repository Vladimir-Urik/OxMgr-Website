import type { RequestHandler } from './$types';
import { postMarkdown, publishedPosts, SITE_URL } from '$lib/server/posts';
import { SITE_VERSION } from '$lib/version';

export const prerender = false;

const REPO_RAW = 'https://raw.githubusercontent.com/Vladimir-Urik/OxMgr/master';
// The product docs live in the oxmgr repository, so this file always matches master.
const DOC_FILES = [
	'README.md',
	'docs/install.md',
	'docs/USAGE.md',
	'docs/CLI.md',
	'docs/OXFILE.md',
	'docs/UI.md',
	'docs/NOTIFICATIONS.md',
	'docs/PULL_WEBHOOK.md',
	'docs/RUNTIME.md'
];

export const GET: RequestHandler = async ({ fetch }) => {
	const docs = await Promise.all(
		DOC_FILES.map(async (file) => {
			try {
				const res = await fetch(`${REPO_RAW}/${file}`, { signal: AbortSignal.timeout(6000) });
				if (!res.ok) return null;
				return `<!-- source: https://github.com/Vladimir-Urik/OxMgr/blob/master/${file} -->\n\n${(await res.text()).trim()}`;
			} catch {
				return null;
			}
		})
	);

	const posts = publishedPosts().map((post) => {
		const body = postMarkdown(post.slug) ?? '';
		return `<!-- source: ${SITE_URL}/blog/${post.slug} (published ${post.date}) -->\n\n${body}`;
	});

	const text = [
		`# Oxmgr: complete documentation and articles\n\n> Oxmgr ${SITE_VERSION} is an open source (MIT) process manager written in Rust and a faster, lighter alternative to PM2, with a built-in web dashboard, scheduled jobs and crash notifications. This file collects the product documentation from the GitHub repository and every article from ${SITE_URL}/blog. A short index is at ${SITE_URL}/llms.txt.`,
		'# Part 1: Documentation',
		...docs.filter((doc): doc is string => doc !== null),
		'# Part 2: Articles',
		...posts
	].join('\n\n---\n\n');

	return new Response(text + '\n', {
		headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' }
	});
};
