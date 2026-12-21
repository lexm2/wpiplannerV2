import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import type { AtRule as AtRule_, Node, Plugin as PostcssPlugin } from 'postcss';

// Shared constants in index.html
const HTML_CONSTANTS: Record<string, string> = {
  APP_TITLE: 'WPI Course Planner',
  APP_DESCRIPTION:
    'Unofficial course and schedule planner for WPI (Worcester Polytechnic Institute) students.',
  APP_URL: 'https://lexm2.github.io/wpiplannerV2/',
  APP_AUTHOR: 'Lex',
};

const htmlConstants = (): Plugin => ({
  name: 'html-constants',
  transformIndexHtml: html =>
    html.replace(
      /%(\w+)%/g,
      (token, key: string) => HTML_CONSTANTS[key] ?? token,
    ),
});

// Touch screens keep :hover on whatever was tapped last, so a hover style stays
// stuck on until the next tap elsewhere. Every :hover selector (stylesheets and
// component styles alike) is moved into @media (hover: hover), which only a
// real pointer matches; the rest of its selector list stays where it was.
const hoverOnlyWithPointer: PostcssPlugin = {
  postcssPlugin: 'hover-only-with-pointer',
  Rule(rule, { AtRule }) {
    if (!rule.selector.includes(':hover')) return;
    for (let p: Node | undefined = rule.parent; p; p = p.parent) {
      if (p.type === 'atrule' && /hover:\s*hover/.test((p as AtRule_).params))
        return;
    }
    const hover = rule.selectors.filter(s => s.includes(':hover'));
    const rest = rule.selectors.filter(s => !s.includes(':hover'));
    const media = new AtRule({ name: 'media', params: '(hover: hover)' });
    media.append(rule.clone({ selectors: hover }));
    rule.after(media);
    if (rest.length > 0) rule.selectors = rest;
    else rule.remove();
  },
};

// pdf.js's worker holds import() calls for image formats the tracking sheets
// don't use. The dev server answers a computed import() by adding its reload
// client, which then opens a WebSocket from inside the worker, and that crashes
// Playwright's Firefox. Builds are not affected.
const pdfWorkerWithoutReload: Plugin = {
  name: 'pdf-worker-without-reload',
  apply: 'serve',
  enforce: 'pre',
  transform: (code, id) =>
    /pdf\.worker\.min|pdf__worker__min/.test(id)
      ? code.replace(/\bimport\(/g, 'Promise.reject(')
      : undefined,
};

// The browser tests run against a build made with
// `NODE_ENV=development vite build --mode development` (playwright.config.ts).
// Unlike the production build it keeps Svelte's runtime warnings, which the
// tests' console guard turns into failures, and it also carries the component
// gallery, which a shipped build must not.
export default defineConfig(({ mode }) => {
  const forTests = mode === 'development';
  return {
    base: '/wpiplannerV2/',
    plugins: [svelte(), htmlConstants(), pdfWorkerWithoutReload],
    css: {
      postcss: { plugins: [hoverOnlyWithPointer] },
    },
    publicDir: 'public',
    // Both are loaded on demand. Named here so the dev server has them ready
    // instead of finding them mid-session and reloading the page.
    optimizeDeps: {
      include: [
        'pdf-lib',
        'pdfjs-dist/legacy/build/pdf.mjs',
        'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
      ],
    },
    worker: {
      format: 'es',
      plugins: () => [],
    },
    build: {
      // By port, so two test runs in one checkout don't empty each other's.
      outDir: forTests
        ? `dist-e2e/${process.env.E2E_PORT ?? 'default'}`
        : 'dist',
      sourcemap: false,
      rollupOptions: {
        input: forTests
          ? {
              main: fileURLToPath(new URL('./index.html', import.meta.url)),
              designSystem: fileURLToPath(
                new URL('./design-system.html', import.meta.url),
              ),
            }
          : undefined,
        output: {
          manualChunks: {
            'vendor-utils': ['lz-string', 'zod'],
            'worker-storage': ['src/workers/storage.worker.ts'],
          },
        },
      },
    },
    server: {
      port: 3000,
    },
  };
});
