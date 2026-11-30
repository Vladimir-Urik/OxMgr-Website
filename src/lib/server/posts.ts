// Raw Markdown of the blog posts, for machine-readable outputs (llms.txt,
// llms-full.txt, RSS, /blog/<slug>.md) and FAQ structured data.

export const SITE_URL = 'https://oxmgr.empellio.com';

export interface PostMeta {
	slug: string;
	title: string;
	description: string;
	date: string;
	tags?: string[];
	keywords?: string[];
	author?: string;
}

interface PostModule {
	metadata: Omit<PostMeta, 'slug'>;
}

const modules = import.meta.glob<PostModule>('/src/posts/*.md', { eager: true });
const raws = import.meta.glob<string>('/src/posts/*.md', { eager: true, query: '?raw', import: 'default' });

const slugOf = (path: string) => path.split('/').pop()?.replace('.md', '') ?? '';

function endOfToday(): Date {
	const today = new Date();
	today.setHours(23, 59, 59, 999);
	return today;
}

/** Published posts, newest first. */
export function publishedPosts(): PostMeta[] {
	const today = endOfToday();
	return Object.entries(modules)
		.map(([path, module]) => ({
			slug: slugOf(path),
			...module.metadata,
			// Frontmatter dates arrive as strings or Date objects; keep YYYY-MM-DD.
			date: module.metadata.date ? new Date(module.metadata.date).toISOString().slice(0, 10) : ''
		}))
		.filter((post) => post.date && new Date(post.date) <= today)
		.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

/** Post body without its frontmatter, or null when the post is missing or not published yet. */
export function postMarkdown(slug: string): string | null {
	const raw = raws[`/src/posts/${slug}.md`];
	const meta = modules[`/src/posts/${slug}.md`]?.metadata;
	if (!raw || !meta || new Date(meta.date) > endOfToday()) return null;
	return raw.replace(/^---\n[\s\S]*?\n---\n/, '').trim();
}

function plain(text: string): string {
	return text
		.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
		.replace(/`([^`]+)`/g, '$1')
		.replace(/\*\*([^*]+)\*\*/g, '$1')
		.replace(/\s+/g, ' ')
		.trim();
}

/** Questions and answers of a post's "## FAQ" section (### question, paragraphs answer). */
export function postFaq(slug: string): { question: string; answer: string }[] {
	const body = postMarkdown(slug);
	if (!body) return [];
	const match = body.match(/^##\s+(?:FAQ|Frequently Asked Questions)[^\n]*\n([\s\S]*?)(?=^##\s|(?![\s\S]))/m);
	if (!match) return [];
	const items: { question: string; answer: string }[] = [];
	for (const block of match[1].split(/^###\s+/m).slice(1)) {
		const [question, ...rest] = block.split('\n');
		const answer = plain(rest.join('\n').replace(/```[\s\S]*?```/g, ''));
		if (question.trim() && answer) items.push({ question: plain(question), answer });
	}
	return items;
}
