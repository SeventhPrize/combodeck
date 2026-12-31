/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { formatBundleErrors, parseBundle, serializeDeck } from './bundle.ts';
import { readBundleFiles } from './node/index.ts';

const DEMO = new URL('../../../examples/demo.combodeck/', import.meta.url);

describe('examples/demo.combodeck', () => {
  it('parses and is already in canonical form', async () => {
    const files = await readBundleFiles(fileURLToPath(DEMO));
    const parsed = parseBundle(files);
    if (!parsed.ok) throw new Error(formatBundleErrors(parsed.errors));
    for (const [path, text] of serializeDeck(parsed.deck)) expect(files.get(path), path).toBe(text);
    expect(readFileSync(new URL('deck.json', DEMO), 'utf8')).toContain('"combodeck"');
  });
});
