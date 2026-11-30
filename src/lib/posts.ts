interface PostModule {
	metadata: { date?: string };
}

const modules = import.meta.glob<PostModule>('/src/posts/*.md', { eager: true });

const dates = new Map(
	Object.entries(modules).map(([path, module]) => [
		path.split('/').pop()?.replace('.md', '') ?? '',
		module.metadata?.date ?? ''
	])
);

/** Whether /blog/<slug> is live today, so pages do not link to scheduled posts. */
export function isPublished(slug: string): boolean {
	const date = dates.get(slug);
	if (!date) return false;
	const today = new Date();
	today.setHours(23, 59, 59, 999);
	return new Date(date) <= today;
}
