import type { LayoutServerLoad } from './$types';
import { pickVersion, SITE_VERSION } from '$lib/version';

export const load: LayoutServerLoad = async ({ fetch }) => {
	let latestVersion = SITE_VERSION;

	try {
		const res = await fetch('https://api.github.com/repos/Vladimir-Urik/OxMgr/releases/latest', {
			signal: AbortSignal.timeout(5000),
			headers: { Accept: 'application/vnd.github.v3+json' }
		});
		if (res.ok) {
			const data = await res.json();
			latestVersion = pickVersion(data.tag_name);
		}
	} catch {
		// use fallback
	}

	return { latestVersion };
};
