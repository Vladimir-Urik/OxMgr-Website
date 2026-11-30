/** Version the site describes. A newer GitHub release replaces it automatically. */
export const SITE_VERSION = '0.7.0';

function isNewer(candidate: string, current: string): boolean {
	const a = candidate.split('.').map((part) => parseInt(part, 10) || 0);
	const b = current.split('.').map((part) => parseInt(part, 10) || 0);
	for (let i = 0; i < Math.max(a.length, b.length); i++) {
		const diff = (a[i] ?? 0) - (b[i] ?? 0);
		if (diff !== 0) return diff > 0;
	}
	return false;
}

/** The newer of SITE_VERSION and a GitHub release tag such as "v0.6.0". */
export function pickVersion(tag: unknown): string {
	const version = typeof tag === 'string' ? tag.replace(/^v/, '') : '';
	return version && isNewer(version, SITE_VERSION) ? version : SITE_VERSION;
}
