import { defineConfig } from 'astro/config';
import node from '@astrojs/node';
import sitemap from '@astrojs/sitemap';
import mdx from '@astrojs/mdx';

// Default is `output: 'static'`. The Node adapter is still installed so that
// individual routes can opt into on-demand rendering with `export const prerender = false`
// (used later for the premium/paywalled idea pages).
export default defineConfig({
  site: 'https://saasideas.space',
  output: 'static',
  adapter: node({ mode: 'standalone' }),
  integrations: [mdx(), sitemap()],
  build: {
    // Emit /ideas/foo/index.html style URLs — cleaner and better for static hosting.
    format: 'directory',
  },
  image: {
    domains: ['cms.saasideas.space'],
  },
  devToolbar: { enabled: false },
});
