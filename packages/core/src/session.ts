/**
 * An open document: the current deck, the command registry it runs against, and undo/redo built
 * from Immer patches. The app, CLI (`apply`) and local API each drive one of these.
 */
import { applyPatches, produceWithPatches, type Patch } from 'immer';
import type { Actor, CommandRegistry } from './commands.ts';
import { reconcile } from './reconcile.ts';
import type { Deck } from './schema.ts';

export interface HistoryEntry {
  /** What the user sees on the Undo button ("Undo Add slide"). */
  label: string;
  patches: Patch[];
  inverse: Patch[];
  /** Commands with the same key in a row merge into one undo step (e.g. a drag). */
  coalesceKey?: string;
}

export interface ExecuteOptions {
  /** Undo-button label for this step (default: the command's title). */
  label?: string;
  /** Merge into the previous undo step if it has the same key. */
  coalesceKey?: string;
  /**
   * Fold into the previous undo step whatever it is, without clearing redo: for derived values
   * the app keeps in step with the rendering (e.g. an auto-height text box's measured height).
   * With no previous step the change is applied but not recorded.
   */
  amend?: boolean;
  /** `agent` for scripts and agents: changes to human-owned objects are refused (decision 0016). */
  actor?: Actor;
}

export type SessionChange =
  | { kind: 'command'; id: string; patches: Patch[] }
  | { kind: 'undo' | 'redo'; patches: Patch[] }
  | { kind: 'external'; patches: Patch[] }
  | { kind: 'reset' };

export class DocumentSession {
  readonly registry: CommandRegistry;
  readonly historyLimit: number;
  #deck: Deck;
  #undo: HistoryEntry[] = [];
  #redo: HistoryEntry[] = [];
  #listeners = new Set<(change: SessionChange) => void>();
  #version = 0;

  constructor(deck: Deck, registry: CommandRegistry, historyLimit = 500) {
    this.#deck = deck;
    this.registry = registry;
    this.historyLimit = historyLimit;
  }

  get deck(): Deck {
    return this.#deck;
  }

  /** Increases on every change; handy for `useSyncExternalStore`. */
  get version(): number {
    return this.#version;
  }

  get undoLabel(): string | undefined {
    return this.#undo.at(-1)?.label;
  }

  get redoLabel(): string | undefined {
    return this.#redo.at(-1)?.label;
  }

  subscribe(listener: (change: SessionChange) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Run a registered command. Throws `CommandError` (and changes nothing) on failure. */
  execute<R = unknown>(id: string, args?: unknown, options: ExecuteOptions = {}): R {
    const out = this.registry.run<R>(this.#deck, id, args, options.actor ? { actor: options.actor } : {});
    if (out.patches.length === 0) return out.result;
    if (options.amend) {
      const last = this.#undo.at(-1);
      if (last) {
        last.patches = [...last.patches, ...out.patches];
        last.inverse = [...out.inverse, ...last.inverse];
      }
      this.#commit(out.deck, { kind: 'command', id, patches: out.patches });
      return out.result;
    }
    const { label = this.registry.get(id)?.title ?? id, coalesceKey } = options;
    this.#record({ label, patches: out.patches, inverse: out.inverse, ...(coalesceKey !== undefined ? { coalesceKey } : {}) });
    this.#commit(out.deck, { kind: 'command', id, patches: out.patches });
    return out.result;
  }

  undo(): boolean {
    const entry = this.#undo.pop();
    if (!entry) return false;
    this.#redo.push(entry);
    this.#commit(applyPatches(this.#deck, entry.inverse), { kind: 'undo', patches: entry.inverse });
    return true;
  }

  redo(): boolean {
    const entry = this.#redo.pop();
    if (!entry) return false;
    this.#undo.push(entry);
    this.#commit(applyPatches(this.#deck, entry.patches), { kind: 'redo', patches: entry.patches });
    return true;
  }

  /**
   * Bring the document to `next` (e.g. after the bundle changed on disk) as one undoable step,
   * patching only what differs. Returns false if nothing changed.
   */
  applyExternal(next: Deck, label = 'External change'): boolean {
    const [deck, patches, inverse] = produceWithPatches(this.#deck, (draft) => {
      reconcile(draft as unknown as Record<string, unknown>, next as unknown as Record<string, unknown>);
    });
    if (patches.length === 0) return false;
    this.#record({ label, patches, inverse });
    this.#commit(deck, { kind: 'external', patches });
    return true;
  }

  /** Replace the document and clear history (open, new). */
  reset(deck: Deck): void {
    this.#undo = [];
    this.#redo = [];
    this.#commit(deck, { kind: 'reset' });
  }

  #record(entry: HistoryEntry): void {
    this.#redo = [];
    const last = this.#undo.at(-1);
    if (entry.coalesceKey !== undefined && last?.coalesceKey === entry.coalesceKey) {
      last.patches = [...last.patches, ...entry.patches];
      last.inverse = [...entry.inverse, ...last.inverse];
      return;
    }
    this.#undo.push(entry);
    if (this.#undo.length > this.historyLimit) this.#undo.shift();
  }

  #commit(deck: Deck, change: SessionChange): void {
    this.#deck = deck;
    this.#version++;
    for (const listener of this.#listeners) listener(change);
  }
}
