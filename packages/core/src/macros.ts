/**
 * Deck macros as editable text, one per line: `\R = \mathbb{R}`, or with arguments
 * `\norm[1] = \left\lVert #1 \right\rVert`. Used by the macros dialog; the file stores the
 * MathJax-style record (`{ "R": "\\mathbb{R}", "norm": ["…", 1] }`).
 */
import type { Macros } from './schema.ts';

const LINE = /^\\([A-Za-z]+)\s*(?:\[(\d)\](?:\[([^\]]*)\])?)?\s*=\s*(.+)$/;

export function formatMacros(macros: Macros): string {
  return Object.entries(macros)
    .map(([name, def]) => (Array.isArray(def) ? `\\${name}[${def[1]}]${def.length === 3 ? `[${def[2]}]` : ''} = ${def[0]}` : `\\${name} = ${def}`))
    .join('\n');
}

export type ParsedMacros = { ok: true; macros: Macros } | { ok: false; line: number; message: string };

export function parseMacros(text: string): ParsedMacros {
  const macros: Macros = {};
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim();
    if (line === '' || line.startsWith('%')) continue;
    const m = LINE.exec(line);
    if (!m) return { ok: false, line: i + 1, message: `Line ${i + 1}: expected \\name = definition or \\name[n] = definition` };
    const [, name, nargs, fallback, body] = m as unknown as [string, string, string | undefined, string | undefined, string];
    const n = Number(nargs ?? 0);
    macros[name] = n > 0 ? (fallback !== undefined ? [body.trim(), n, fallback] : [body.trim(), n]) : body.trim();
  }
  return { ok: true, macros };
}
