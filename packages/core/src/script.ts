/**
 * Command scripts: a JSON list of `{ "command": "slide.add", "args": { … } }` steps applied in
 * order (`combodeck apply`, later the local API and MCP). All or nothing: a failing step aborts
 * the whole script with no change.
 */
import { z } from 'zod';
import { CommandError, type CommandRegistry, type RunOptions } from './commands.ts';
import type { Deck } from './schema.ts';

export const ScriptStepSchema = z.strictObject({
  command: z.string().min(1),
  args: z.unknown().optional(),
});
export type ScriptStep = z.infer<typeof ScriptStepSchema>;

/** A script is a list of steps; a single step on its own is accepted too. */
export const ScriptSchema = z.union([z.array(ScriptStepSchema), ScriptStepSchema.transform((s) => [s])]);

export interface ScriptResult {
  deck: Deck;
  results: { command: string; result: unknown }[];
}

/** Parse a script from JSON text. Throws `CommandError` with a readable message. */
export function parseScript(text: string): ScriptStep[] {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (e) {
    throw new CommandError(`script is not valid JSON: ${(e as Error).message}`);
  }
  const parsed = ScriptSchema.safeParse(json);
  if (!parsed.success) {
    throw new CommandError(
      `a script is a list of { "command": "<id>", "args": { … } } steps\n${z.prettifyError(parsed.error)}`,
    );
  }
  return parsed.data;
}

/** Apply every step to `deck` (which is not mutated). Throws `CommandError` naming the step. */
export function runScript(deck: Deck, registry: CommandRegistry, steps: readonly ScriptStep[], options: RunOptions = {}): ScriptResult {
  let current = deck;
  const results: ScriptResult['results'] = [];
  steps.forEach((step, i) => {
    try {
      const r = registry.run(current, step.command, step.args, options);
      current = r.deck;
      results.push({ command: step.command, result: r.result });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      throw new CommandError(`step ${i + 1} (${step.command}): ${message}`);
    }
  });
  return { deck: current, results };
}
