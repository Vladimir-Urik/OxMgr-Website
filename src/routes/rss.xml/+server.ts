import type { RequestHandler } from './$types';
import { publishedPosts, SITE_URL } from '$lib/server/posts';

export const prerender = false;

const esc = (text: string) =>
	text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const GET: RequestHandler = () => {
	const posts = publishedPosts().slice(0, 50);
	const items = posts
		.map(
			(post) => `    <item>
      <title>${esc(post.title)}</title>
      <link>${SITE_URL}/blog/${post.slug}</link>
      <guid isPermaLink="true">${SITE_URL}/blog/${post.slug}</guid>
      <pubDate>${new Date(post.date).toUTCString()}</pubDate>
      <description>${esc(post.description)}</description>
${(post.tags ?? []).map((tag) => `      <category>${esc(tag)}</category>`).join('\n')}
    </item>`
		)
		.join('\n');
	const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Oxmgr Blog</title>
    <link>${SITE_URL}/blog</link>
    <atom:link href="${SITE_URL}/rss.xml" rel="self" type="application/rss+xml" />
    <description>Guides on running and monitoring production processes with Oxmgr, the Rust process manager and PM2 alternative.</description>
    <language>en</language>
${items}
  </channel>
</rss>`;
	return new Response(xml, {
		headers: { 'Content-Type': 'application/rss+xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' }
	});
};
