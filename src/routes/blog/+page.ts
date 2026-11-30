interface PostMeta {
	title: string;
	description: string;
	date: string;
	tags?: string[];
	author?: string;
}

interface PostModule {
	metadata: PostMeta;
}

export const load = async () => {
	const modules = import.meta.glob<PostModule>('/src/posts/*.md', { eager: true });
	const today = new Date();
	today.setHours(23, 59, 59, 999);

	const posts = Object.entries(modules)
		.map(([path, module]) => {
			const slug = path.split('/').pop()?.replace('.md', '') ?? '';
			return { slug, ...module.metadata, scheduled: new Date(module.metadata.date) > today };
		})
		// `npm run dev` also lists scheduled posts so they can be reviewed; production
		// builds only show a post from its publish date.
		.filter((post) => import.meta.env.DEV || !post.scheduled);

	posts.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

	return { posts };
};
