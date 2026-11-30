// IndexNow: tells Bing (which also feeds ChatGPT search and Copilot), Yandex, Seznam,
// Naver and other engines that URLs changed. Shared by the worker cron and
// scripts/indexnow.mjs.
export const SITE = 'https://oxmgr.empellio.com';
export const KEY = '6c91f6aa6a810f8e516cc536764e66b8'; // served as static/6c91f6aa6a810f8e516cc536764e66b8.txt

/** Every <loc> of a sitemap with its <lastmod> (YYYY-MM-DD or ''). */
export function parseSitemap(xml) {
	return [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(([, block]) => ({
		loc: block.match(/<loc>([^<]+)<\/loc>/)?.[1] ?? '',
		lastmod: block.match(/<lastmod>([^<]+)<\/lastmod>/)?.[1] ?? ''
	})).filter((entry) => entry.loc);
}

export async function submit(urls) {
	const res = await fetch('https://api.indexnow.org/indexnow', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json; charset=utf-8' },
		body: JSON.stringify({ host: new URL(SITE).host, key: KEY, keyLocation: `${SITE}/${KEY}.txt`, urlList: urls })
	});
	return res.status;
}
