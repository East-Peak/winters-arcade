import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('index.html', () => {
  it('declares its own icon, so the browser never asks the server for /favicon.ico (a 404)', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    expect(html).toMatch(/<link\b[^>]*\brel="icon"[^>]*\bhref="data:/i);
  });
});
