// Announces every URL of the live sitemap through IndexNow. Use it once after a
// deploy that changes many pages; the worker cron announces each new post daily.
import { SITE, parseSitemap, submit } from '../worker/indexnow.js';

const sitemap = await (await fetch(`${SITE}/sitemap.xml`)).text();
const urls = parseSitemap(sitemap).map((entry) => entry.loc);
if (urls.length === 0) {
	console.error('No URLs found in the sitemap; is the site deployed?');
	process.exit(1);
}
const status = await submit(urls);
console.log(`IndexNow: submitted ${urls.length} URLs, HTTP ${status}`);
if (status !== 200 && status !== 202) process.exit(1);
