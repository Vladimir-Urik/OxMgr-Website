import type { PageServerLoad } from './$types';
import { postFaq } from '$lib/server/posts';

export const load: PageServerLoad = ({ params }) => ({ faq: postFaq(params.slug) });
