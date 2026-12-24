/**
 * The command registry. Every change to a deck is a named command with validated arguments
 * (`slide.add`, `object.update`, …). The ribbon, panels, CLI, local API and MCP server all
 * dispatch these same commands; undo comes from the Immer patches each one produces.
 */
import { enablePatches, produceWithPatches, type Draft, type Patch } from 'immer';
import { z } from 'zod';
import type { Deck } from './schema.ts';

enablePatches();

export class CommandError extends Error {
  override name = 'CommandError';
}

export interface CommandSpec<A, R> {
  /** Dotted name, e.g. `slide.add`. */
  id: string;
  /** Short label for menus and the undo button ("Add slide"). */
  title: string;
  description: string;
  /** Argument schema; also published for scripts and LLMs. */
  args: z.ZodType<A>;
  /** Mutate the draft. Throw `CommandError` to abort with no change. */
  run(deck: Draft<Deck>, args: A): R;
}

/** A command with its argument type erased, as stored in the registry. */
export interface RegisteredCommand {
  id: string;
  title: string;
  description: string;
  args: z.ZodType;
  /** Validate `rawArgs` and apply the command to the draft. */
  apply(deck: Draft<Deck>, rawArgs: unknown): unknown;
}

export interface CommandResult<R = unknown> {
  deck: Deck;
  result: R;
  patches: Patch[];
  inverse: Patch[];
}

export function defineCommand<A, R>(spec: CommandSpec<A, R>): CommandSpec<A, R> {
  return spec;
}

export class CommandRegistry {
  readonly #commands = new Map<string, RegisteredCommand>();

  register<A, R>(spec: CommandSpec<A, R>): void {
    if (this.#commands.has(spec.id)) throw new Error(`command "${spec.id}" is already registered`);
    this.#commands.set(spec.id, {
      id: spec.id,
      title: spec.title,
      description: spec.description,
      args: spec.args,
      apply: (deck, rawArgs) => {
        const parsed = spec.args.safeParse(rawArgs ?? {});
        if (!parsed.success) {
          throw new CommandError(`${spec.id}: invalid arguments\n${z.prettifyError(parsed.error)}`);
        }
        return spec.run(deck, parsed.data);
      },
    });
  }

  get(id: string): RegisteredCommand | undefined {
    return this.#commands.get(id);
  }

  list(): RegisteredCommand[] {
    return [...this.#commands.values()].sort((a, b) => a.id.localeCompare(b.id));
  }

  /** Run a command on `deck` without mutating it. Throws `CommandError` on failure. */
  run<R = unknown>(deck: Deck, id: string, args?: unknown): CommandResult<R> {
    const command = this.#commands.get(id);
    if (!command) throw new CommandError(`unknown command "${id}"`);
    let result: unknown;
    const [next, patches, inverse] = produceWithPatches(deck, (draft) => {
      result = command.apply(draft, args);
    });
    return { deck: next, result: result as R, patches, inverse };
  }
}
