import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { directusLoader } from 'astro-loader-directus';
import { z } from 'astro/zod';

/**
 * Content source is swappable.
 *
 *   USE_DIRECTUS=false  → local MDX files in src/content/  (fast local dev, git backup)
 *   USE_DIRECTUS=true   → Directus at DIRECTUS_URL        (admin UI, MCP, scale)
 *
 * Both paths share the SAME zod schema, so the rest of the codebase never
 * cares where the data came from. This is the whole point of the setup.
 */

const useDirectus =
  process.env.USE_DIRECTUS === 'true' && Boolean(process.env.DIRECTUS_URL);

const score = z.number().int().min(1).max(5);

export const scoresSchema = z.object({
  /** How badly does it hurt? 1 = mild annoyance, 5 = costs them money or clients. */
  pain: score,
  /** How often does the problem recur? 1 = yearly, 5 = daily. */
  frequency: score,
  /** Would they pay for it? 1 = maybe, 5 = already paying someone to solve it. */
  wtp: score,
  /** How crowded is the space? 1 = open field, 5 = five funded competitors. */
  competition: score,
  /** Is there a "why now"? 1 = nothing changed, 5 = regulation / new API / behavior shift. */
  timing: score,
});

export const evidenceSchema = z.array(
  z.object({
    source: z.url(),
    quote: z.string().min(10),
    date: z.coerce.date().optional(),
  }),
).min(1, 'Every idea needs at least one piece of evidence');

export const competitorSchema = z.array(
  z.object({
    name: z.string(),
    price: z.string(),
    gap: z.string(),
  }),
);

export const ideaSchema = z.object({
  title: z.string().max(90),
  vertical: z.string(),
  problem: z.string().max(280),
  icp: z.string(),
  status: z.enum(['draft', 'reviewed', 'published']).default('published'),
  premium: z.boolean().default(true),
  scores: scoresSchema,
  evidence: evidenceSchema,
  competitors: competitorSchema.default([]),
  buildDays: z.number().int().positive(),
  priceBand: z.tuple([z.number(), z.number()]),
  gtm: z.array(z.string()).default([]),
  verifiedBy: z.string().optional(),
  verifiedAt: z.coerce.date().optional(),
  publishedAt: z.coerce.date().default(() => new Date()),
});

export const verticalSchema = z.object({
  name: z.string(),
  description: z.string(),
  size: z.string().optional(),
  /** Shown on the vertical hub page as the core promise. */
  promise: z.string().optional(),
});

const ideas = useDirectus
  ? defineCollection({
      loader: directusLoader({
        url: process.env.DIRECTUS_URL!,
        collection: 'ideas',
        idField: 'slug',
        contentField: 'body',
        contentFormat: 'markdown',
        query: {
          // Field names in Directus mirror the MDX frontmatter exactly (camelCase),
          // so both loaders produce identical entry shapes.
          fields: ['*'],
          filter: { status: { _eq: 'published' } },
          sort: ['-publishedAt'],
        },
      }),
      schema: ideaSchema,
    })
  : defineCollection({
      loader: glob({ base: './src/content/ideas', pattern: '**/*.mdx' }),
      schema: ideaSchema,
    });

const verticals = useDirectus
  ? defineCollection({
      loader: directusLoader({
        url: process.env.DIRECTUS_URL!,
        collection: 'verticals',
        idField: 'slug',
        contentField: 'body',
        contentFormat: 'markdown',
        query: { fields: ['*'] },
      }),
      schema: verticalSchema,
    })
  : defineCollection({
      loader: glob({ base: './src/content/verticals', pattern: '**/*.md' }),
      schema: verticalSchema,
    });

export const collections = { ideas, verticals };
