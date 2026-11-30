import adapter from '@sveltejs/adapter-cloudflare';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { mdsvex } from 'mdsvex';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	extensions: ['.svelte', '.md'],
	preprocess: [
		vitePreprocess(),
		mdsvex({
			extensions: ['.md'],
			smartypants: true
		})
	],
	kit: {
		// The adapter reads its own config so the build output does not replace
		// worker/index.js, the deployed entry with the IndexNow cron (wrangler.jsonc).
		adapter: adapter({ config: 'wrangler.adapter.jsonc' }),
		prerender: {
			handleHttpError: ({ path, referrer, message }) => {
				// Ignore missing assets (og-image, etc.) — not critical for prerender
				if (path.startsWith('/og-') || path.endsWith('.png') || path.endsWith('.jpg')) {
					return;
				}
				throw new Error(message);
			}
		}
	}
};

export default config;
