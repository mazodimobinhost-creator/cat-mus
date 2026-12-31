// Builds ONE self-contained HTML file: cat-music.html
// - JS, CSS and fonts are inlined by Vite (assetsInlineLimit is huge, dynamic imports inlined).
// - The icon and manifest become data URIs, so the file makes no external asset requests.
// Run: npm run build:single
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'dist-single');
const target = path.join(root, 'cat-music.html');

console.log('[single] building with vite.single.config.js ...');
execSync('npx vite build --config vite.single.config.js', { cwd: root, stdio: 'inherit' });

const indexHtml = path.join(outDir, 'index.html');
let html = fs.readFileSync(indexHtml, 'utf8');

// Remove modulepreload / stylesheet / script tags that point to separate files; we inline them below.
const readAsset = (ref) => {
  const clean = ref.replace(/^\.?\//, '').replace(/^assets\//, 'assets/');
  const p = path.join(outDir, clean);
  return fs.readFileSync(p, 'utf8');
};
const dataUri = (ref, mime) => {
  const p = path.join(outDir, ref.replace(/^\.?\//, ''));
  return `data:${mime};base64,${fs.readFileSync(p).toString('base64')}`;
};

// 1) Inline CSS
html = html.replace(/<link[^>]+rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (m, href) => {
  const css = readAsset(href);
  return `<style>\n${css}\n</style>`;
});
// 2) Inline JS (module scripts)
html = html.replace(/<script[^>]+type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g, (m, src) => {
  const js = readAsset(src).replace(/<\/script/gi, '<\\/script');
  return `<script type="module">\n${js}\n</script>`;
});
// 3) Drop modulepreload links (already inlined)
html = html.replace(/<link[^>]+rel="modulepreload"[^>]*>/g, '');

// 4) Icons + manifest as data URIs
const iconPng = (name) => {
  const p = path.join(root, 'public', 'icons', name);
  return fs.existsSync(p) ? `data:image/png;base64,${fs.readFileSync(p).toString('base64')}` : '';
};
const icon180 = iconPng('icon-180.png');
const icon192 = iconPng('icon-192.png');
const icon512 = iconPng('icon-512.png');
const favPath = path.join(root, 'public', 'favicon.svg');
const favSvg = fs.existsSync(favPath) ? `data:image/svg+xml;base64,${Buffer.from(fs.readFileSync(favPath)).toString('base64')}` : '';

const manifest = {
  name: 'Cat Music',
  short_name: 'Cat Music',
  description: 'کت میوزیک — پخش‌کننده موسیقی بدون ثبت‌نام',
  start_url: './cat-music.html',
  scope: './',
  display: 'standalone',
  background_color: '#121212',
  theme_color: '#121212',
  icons: [
    ...(icon192 ? [{ src: icon192, sizes: '192x192', type: 'image/png', purpose: 'any' }] : []),
    ...(icon512 ? [{ src: icon512, sizes: '512x512', type: 'image/png', purpose: 'any maskable' }] : []),
  ],
};
const manifestUri = `data:application/manifest+json;base64,${Buffer.from(JSON.stringify(manifest)).toString('base64')}`;

// Replace file-based tags in <head>
html = html.replace(/<link[^>]+rel="manifest"[^>]*>/g, `<link rel="manifest" href="${manifestUri}" />`);
html = html.replace(/<link[^>]+rel="icon"[^>]*>/g, favSvg ? `<link rel="icon" type="image/svg+xml" href="${favSvg}" />` : '');
html = html.replace(/<link[^>]+rel="apple-touch-icon"[^>]*>/g, icon180 ? `<link rel="apple-touch-icon" href="${icon180}" />` : '');

// Absolute single-file favicon/icon tags that vite did not rewrite
html = html.replace(/href="\/favicon\.svg"/g, favSvg ? `href="${favSvg}"` : 'href=""');
html = html.replace(/href="\/icons\/icon-180\.png"/g, icon180 ? `href="${icon180}"` : '');
html = html.replace(/href="\/manifest\.webmanifest"/g, `href="${manifestUri}"`);

if (/<script[^>]+src=/.test(html)) console.warn('[single] warning: a script tag still has a src attribute');
if (/<link[^>]+rel="stylesheet"/.test(html)) console.warn('[single] warning: a stylesheet link is still present');

fs.writeFileSync(target, html, 'utf8');
const kb = Math.round(fs.statSync(target).size / 1024);
console.log(`[single] wrote ${target} (${kb} kB, self-contained)`);
