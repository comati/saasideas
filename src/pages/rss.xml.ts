import rss from '@astrojs/rss';
import { getCollection } from 'astro:content';
import { byScore } from '../lib/ideas';
import { SITE } from '../lib/site';
import type { APIContext } from 'astro';

export async function GET(context: APIContext) {
  const ideas = (await getCollection('ideas', ({ data }) => data.status === 'published')).sort(
    byScore,
  );

  return rss({
    title: `${SITE.name} — documented SaaS ideas`,
    description: SITE.description,
    site: context.site ?? SITE.url,
    items: ideas.map((idea) => ({
      title: idea.data.title,
      description: idea.data.problem,
      pubDate: idea.data.publishedAt,
      link: `/ideas/${idea.id}/`,
    })),
    customData: '<language>en</language>',
  });
}
