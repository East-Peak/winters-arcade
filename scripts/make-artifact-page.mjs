// Turns the single-file build into the page the artifact host wants: bare content with no
// doctype/html/head/body (the host supplies those), and proves it is self-contained.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const DIR = 'dist-artifact';
const html = readFileSync(`${DIR}/index.html`, 'utf8');

// Lift every <script> out first: inlined JavaScript can contain strings that look like
// markup ("</head>", "<style>"), and must never be scanned as HTML.
const scripts = [];
const markup = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, (tag) => {
  scripts.push(tag);
  return `<!--script:${scripts.length - 1}-->`;
});
const restore = (text) => text.replace(/<!--script:(\d+)-->/g, (_, i) => scripts[Number(i)]);

const head = /<head[^>]*>([\s\S]*?)<\/head>/i.exec(markup)?.[1];
const body = /<body[^>]*>([\s\S]*)<\/body>/i.exec(markup)?.[1];
if (head === undefined || !body) throw new Error(`No <head>/<body> found in ${DIR}/index.html`);

const pick = (re, src) => [...src.matchAll(re)].map((m) => m[0]);
const parts = [
  ...pick(/<title[\s\S]*?<\/title>/gi, head),
  ...pick(/<meta\b[^>]*\bname=[^>]*>/gi, head),
  // The data: icon exists so the standalone build never asks for /favicon.ico; the host has its own.
  // The home-screen manifest and its icon are files of the hosted site: the artifact has none.
  // The font preconnect/preload hints are the hosted site's speed-up: the artifact keeps loading
  // the fonts from script, as before, and makes no new request.
  ...pick(/<link\b[^>]*>/gi, head).filter(
    (tag) => !/\brel="(icon|manifest|apple-touch-icon|preconnect|preload)"/i.test(tag),
  ),
  ...pick(/<style[\s\S]*?<\/style>/gi, head),
];
// Scripts the bundler leaves in the head go after the body content (module scripts defer anyway).
const headScripts = pick(/<!--script:\d+-->/g, head);
const out = restore([...parts, body.trim(), ...headScripts].join('\n')) + '\n';

/** The page must stand alone: the host blocks every external request except Google Fonts. */
function problems(page) {
  const found = [];
  const stray = readdirSync(DIR).filter((f) => f !== 'index.html' && f !== 'page.html');
  if (stray.length) found.push(`extra files beside the page: ${stray.join(', ')}`);
  if (
    /<!doctype|<html[\s>]|<head[\s>]|<body[\s>]/i.test(
      page.replace(/<script\b[\s\S]*?<\/script>/gi, ''),
    )
  ) {
    found.push('document wrapper tags (doctype/html/head/body) in the page');
  }
  const tags = page.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, (tag) =>
    tag.slice(0, tag.indexOf('>') + 1),
  );
  for (const tag of pick(/<script\b[^>]*>/gi, tags)) {
    if (/\bsrc=/i.test(tag)) found.push(`external script: ${tag}`);
  }
  for (const tag of pick(/<link\b[^>]*>/gi, tags)) {
    if (!/href="https:\/\/fonts\.googleapis\.com\//i.test(tag)) found.push(`external link: ${tag}`);
  }
  const moduleScripts = pick(/<script\b[^>]*type="module"[^>]*>/gi, tags).length;
  if (moduleScripts < 1) found.push('no inline module script');
  if (!/<meta\b[^>]*viewport-fit=cover/i.test(tags))
    found.push('no viewport meta with viewport-fit=cover');
  if (!/<title>[^<]+<\/title>/i.test(tags)) found.push('no <title>');
  return found;
}

const found = problems(out);
if (found.length) {
  console.error(`${DIR}/page.html is not a self-contained artifact page:\n- ${found.join('\n- ')}`);
  process.exit(1);
}
writeFileSync(`${DIR}/page.html`, out);
console.log(`wrote ${DIR}/page.html (${Buffer.byteLength(out)} bytes)`);
