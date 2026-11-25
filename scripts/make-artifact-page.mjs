import { readFileSync, writeFileSync } from 'node:fs';

const html = readFileSync('dist-artifact/index.html', 'utf8');
const head = /<head[^>]*>([\s\S]*?)<\/head>/i.exec(html)?.[1] ?? '';
const body = /<body[^>]*>([\s\S]*)<\/body>/i.exec(html)?.[1] ?? '';
if (!body) throw new Error('No <body> found in dist-artifact/index.html');

const pick = (re, src) => [...src.matchAll(re)].map((m) => m[0]);
const parts = [
  ...pick(/<title[\s\S]*?<\/title>/gi, head),
  ...pick(/<meta\s+name=[^>]*>/gi, head),
  ...pick(/<link\b[^>]*>/gi, head),
  ...pick(/<style[\s\S]*?<\/style>/gi, head),
];
// Scripts the singlefile plugin leaves in head (module scripts) go after the body content.
const headScripts = pick(/<script[\s\S]*?<\/script>/gi, head);

const out = [...parts, body.trim(), ...headScripts].join('\n') + '\n';
writeFileSync('dist-artifact/page.html', out);
console.log(`wrote dist-artifact/page.html (${out.length} bytes)`);
