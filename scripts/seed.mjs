#!/usr/bin/env node
/**
 * Push the local MDX content into Directus.
 *
 *   DIRECTUS_URL=https://cms.saasideas.space \
 *   DIRECTUS_TOKEN=<admin static token> \
 *   pnpm seed
 *
 * Idempotent: existing items are matched by `slug` and patched, not duplicated.
 * Run it once after creating the collections (see directus/SCHEMA.md).
 */

import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import YAML from 'yaml';

const URL_BASE = (process.env.DIRECTUS_URL ?? 'http://localhost:8055').replace(/\/$/, '');
const TOKEN = process.env.DIRECTUS_TOKEN;

if (!TOKEN) {
  console.error('✗ DIRECTUS_TOKEN is required');
  process.exit(1);
}

async function api(path, init = {}) {
  const res = await fetch(`${URL_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`${init.method ?? 'GET'} ${path} → ${res.status}\n${body}`);
  }

  return res.status === 204 ? null : res.json();
}

function parseFrontmatter(raw, file) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) throw new Error(`${file}: no frontmatter block found`);
  return { data: YAML.parse(match[1]) ?? {}, body: (match[2] ?? '').trim() };
}

/** YAML parses unquoted ISO dates into Date objects; Directus wants ISO strings. */
function toIso(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

async function upsert(collection, slug, payload) {
  const existing = await api(
    `/items/${collection}?filter[slug][_eq]=${encodeURIComponent(slug)}&limit=1&fields=id`,
  );

  if (existing.data?.length) {
    const id = existing.data[0].id;
    await api(`/items/${collection}/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    console.log(`  ~ updated ${collection}/${slug}`);
    return;
  }

  await api(`/items/${collection}`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  console.log(`  + created ${collection}/${slug}`);
}

async function loadVerticals() {
  const dir = 'src/content/verticals';
  const files = (await readdir(dir)).filter((f) => f.endsWith('.md'));

  for (const file of files) {
    const slug = file.replace(/\.md$/, '');
    const { data, body } = parseFrontmatter(await readFile(join(dir, file), 'utf8'), file);

    await upsert('verticals', slug, {
      slug,
      name: data.name,
      description: data.description,
      size: data.size ?? null,
      promise: data.promise ?? null,
      body,
    });
  }
}

async function loadIdeas() {
  const dir = 'src/content/ideas';
  const files = (await readdir(dir)).filter((f) => f.endsWith('.mdx'));

  for (const file of files) {
    const slug = file.replace(/\.mdx$/, '');
    const { data, body } = parseFrontmatter(await readFile(join(dir, file), 'utf8'), file);

    await upsert('ideas', slug, {
      slug,
      title: data.title,
      vertical: data.vertical,
      problem: data.problem,
      icp: data.icp,
      status: data.status ?? 'draft',
      premium: data.premium ?? true,
      scores: data.scores,
      evidence: (data.evidence ?? []).map((e) => ({
        ...e,
        date: toIso(e.date),
      })),
      competitors: data.competitors ?? [],
      buildDays: data.buildDays,
      priceBand: data.priceBand,
      gtm: data.gtm ?? [],
      verifiedBy: data.verifiedBy ?? null,
      verifiedAt: toIso(data.verifiedAt),
      publishedAt: toIso(data.publishedAt),
      body,
    });
  }
}

try {
  console.log(`→ seeding ${URL_BASE}`);
  console.log('verticals:');
  await loadVerticals();
  console.log('ideas:');
  await loadIdeas();
  console.log('✓ done');
} catch (error) {
  console.error('✗ seed failed');
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
