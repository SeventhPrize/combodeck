/**
 * Published JSON Schemas for the bundle files (`schema/deck.schema.json`, `schema/slide.schema.json`)
 * and for command arguments. Generated from the Zod schemas, so they never drift; a test checks
 * the checked-in copies. They describe what may be *written*: fields with defaults are optional.
 */
import { z } from 'zod';
import type { RegisteredCommand } from './commands.ts';
import {
  DeckFileSchema,
  EllipseSchema,
  GroupSchema,
  ImageSchema,
  LineSchema,
  RectSchema,
  RichNodeSchema,
  SlideObjectSchema,
  SlideSchema,
  StrokeSchema,
  TextSchema,
  TextStyleSchema,
} from './schema.ts';

type JsonSchema = Record<string, unknown>;

/** Names for shared definitions, so `$defs` read `Rect`, `Text`, … rather than `__schema0`. */
function registry(): z.core.$ZodRegistry<{ id: string; description?: string }> {
  const r = z.registry<{ id: string; description?: string }>();
  r.add(SlideObjectSchema, { id: 'SlideObject', description: 'Any slide object, by its `type`.' });
  r.add(RectSchema, { id: 'Rect' });
  r.add(EllipseSchema, { id: 'Ellipse' });
  r.add(LineSchema, { id: 'Line' });
  r.add(TextSchema, { id: 'Text' });
  r.add(ImageSchema, {
    id: 'Image',
    description: 'A picture: exactly one of `src` (static, a file in the bundle) or `live` (follows a file).',
  });
  r.add(GroupSchema, { id: 'Group' });
  r.add(StrokeSchema, { id: 'Stroke' });
  r.add(TextStyleSchema, { id: 'TextStyle' });
  r.add(RichNodeSchema, { id: 'RichNode', description: 'A ProseMirror/TipTap JSON node (see docs/format.md).' });
  return r;
}

function toJson(schema: z.ZodType, title: string, description: string): JsonSchema {
  const json = z.toJSONSchema(schema, {
    io: 'input',
    unrepresentable: 'any',
    metadata: registry(),
  }) as JsonSchema;
  const { $schema, ...rest } = json;
  return { $schema, title, description, ...rest };
}

/** Schema of `deck.json`. */
export function deckFileJsonSchema(): JsonSchema {
  return toJson(
    DeckFileSchema,
    'ComboDeck deck.json',
    'Deck settings and slide order of a *.combodeck bundle. Lengths are in points (1/72 in).',
  );
}

/** Schema of `slides/<id>.json`. */
export function slideJsonSchema(): JsonSchema {
  return toJson(
    SlideSchema,
    'ComboDeck slide',
    'One slide of a *.combodeck bundle (slides/<id>.json). Lengths are in points (1/72 in), y down.',
  );
}

/** The published schema files, by bundle-relative name. */
export function publishedSchemas(): Map<string, string> {
  return new Map([
    ['deck.schema.json', `${JSON.stringify(deckFileJsonSchema(), null, 2)}\n`],
    ['slide.schema.json', `${JSON.stringify(slideJsonSchema(), null, 2)}\n`],
  ]);
}

export interface CommandDoc {
  id: string;
  title: string;
  description: string;
  args: JsonSchema;
}

/** Commands with their argument schemas, for `combodeck commands` and the MCP server. */
export function commandDocs(commands: readonly RegisteredCommand[]): CommandDoc[] {
  return commands.map((c) => {
    const { $schema: _s, ...args } = z.toJSONSchema(c.args, { io: 'input', unrepresentable: 'any' }) as JsonSchema;
    return { id: c.id, title: c.title, description: c.description, args };
  });
}
