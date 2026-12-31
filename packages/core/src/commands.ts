/**
 * The command registry. Every change to a deck is a named command with validated arguments
 * (`slide.add`, `object.update`, …). The ribbon, panels, CLI, local API and MCP server all
 * dispatch these same commands; undo comes from the Immer patches each one produces.
 */
import { enablePatches, produceWithPatches, type Draft, type Patch } from 'immer';
import { z } from 'zod';
import { walkObjects, type Deck, type SlideObject } from './schema.ts';
import type { Theme } from './theme.ts';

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
  run(deck: Draft<Deck>, args: A, env: CommandEnv): R;
}

/** What a command may know beyond the deck: the deck's theme, once loaded (named styles need it). */
export interface CommandEnv {
  theme?: Theme | undefined;
  /** Who runs it (decision 0050): comments and replies record their author from this. */
  actor?: Actor | undefined;
}

/** A command with its argument type erased, as stored in the registry. */
export interface RegisteredCommand {
  id: string;
  title: string;
  description: string;
  args: z.ZodType;
  /** Validate `rawArgs` and apply the command to the draft. */
  apply(deck: Draft<Deck>, rawArgs: unknown, env?: CommandEnv): unknown;
}

/** Who runs a command: the user in the app, or a script or agent (decision 0016). */
export type Actor = 'user' | 'agent';

export interface RunOptions {
  /** `agent`: changes to human-owned objects are refused. Default `user`. */
  actor?: Actor;
  /** The deck's theme (named styles apply from it; decision 0023). */
  theme?: Theme | undefined;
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
  readonly #derive: ((deck: Draft<Deck>, env: CommandEnv) => void)[] = [];

  /**
   * Keep derived state in step: `f` runs after every command, in the same change (so it undoes
   * with it). Connectors use it to follow the objects they join (decision 0015).
   */
  addDerivation(f: (deck: Draft<Deck>, env: CommandEnv) => void): void {
    this.#derive.push(f);
  }

  register<A, R>(spec: CommandSpec<A, R>): void {
    if (this.#commands.has(spec.id)) throw new Error(`command "${spec.id}" is already registered`);
    this.#commands.set(spec.id, {
      id: spec.id,
      title: spec.title,
      description: spec.description,
      args: spec.args,
      apply: (deck, rawArgs, env = {}) => {
        const parsed = spec.args.safeParse(rawArgs ?? {});
        if (!parsed.success) {
          throw new CommandError(`${spec.id}: invalid arguments\n${z.prettifyError(parsed.error)}`);
        }
        return spec.run(deck, parsed.data, env);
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
  run<R = unknown>(deck: Deck, id: string, args?: unknown, options: RunOptions = {}): CommandResult<R> {
    const command = this.#commands.get(id);
    if (!command) throw new CommandError(`unknown command "${id}"`);
    let result: unknown;
    const env: CommandEnv = { theme: options.theme, actor: options.actor ?? 'user' };
    const [next, patches, inverse] = produceWithPatches(deck, (draft) => {
      result = command.apply(draft, args, env);
      for (const f of this.#derive) f(draft, env);
    });
    if (options.actor === 'agent' && patches.length) {
      const touched = humanOwnedChange(deck, next);
      if (touched) throw new CommandError(`"${touched}" is human-owned: scripts and agents may not change it`);
    }
    return { deck: next, result: result as R, patches, inverse };
  }
}

/**
 * The first human-owned object (or one inside a human-owned group) that `next` changed, moved to
 * another slide or removed, compared with `prev`; undefined if none. A connector's route
 * (`points`) may still follow the shapes it joins.
 */
export function humanOwnedChange(prev: Deck, next: Deck): string | undefined {
  const nextSlides = new Map(next.slides.map((s) => [s.id, s]));
  for (const slide of prev.slides) {
    const after = nextSlides.get(slide.id);
    if (after === slide) continue;
    const owned = [...walkObjects(slide.objects)].filter((o) => o.owner === 'human');
    if (!owned.length) continue;
    const now = new Map(after ? [...walkObjects(after.objects)].map((o) => [o.id, o] as const) : []);
    for (const o of owned) {
      const n = now.get(o.id);
      if (n === o) continue;
      if (!n || stableJson(withoutRoute(o)) !== stableJson(withoutRoute(n))) return o.id;
    }
  }
  return undefined;
}

function withoutRoute(o: SlideObject): unknown {
  if (o.type !== 'connector') return o;
  const { points: _points, ...rest } = o;
  return rest;
}

function stableJson(v: unknown): string {
  return JSON.stringify(v, (_k, x: unknown) =>
    x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x,
  );
}
