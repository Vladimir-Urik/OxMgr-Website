import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { postMarkdown, publishedPosts, SITE_URL } from '$lib/server/posts';

// Markdown version of a post for AI assistants and other tools: /blog/<slug>.md
export const GET: RequestHandler = ({ params }) => {
	const body = postMarkdown(params.slug);
	const meta = publishedPosts().find((post) => post.slug === params.slug);
	if (!body || !meta) throw error(404, 'Post not found');
	const header = `---\ntitle: ${meta.title}\ndescription: ${meta.description}\ndate: ${meta.date}\nurl: ${SITE_URL}/blog/${meta.slug}\n---\n\n`;
	return new Response(header + body + '\n', {
		headers: {
			'Content-Type': 'text/markdown; charset=utf-8',
			'Cache-Control': 'public, max-age=3600'
		}
	});
};
