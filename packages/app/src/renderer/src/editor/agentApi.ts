/**
 * The editor's side of the local API (decision 0017). Main forwards each HTTP request here; the
 * answer comes from the open document. Edits run as one script through the session, as an agent
 * unless the request says `human: true`, so they undo in one step and human-owned objects are safe.
 */
import { CommandError, commandDocs, lintDeck, outlineDeck, ScriptSchema, walkObjects, type Deck } from '@combodeck/core';
import type { ApiReply, ApiRequest } from '../../../preload/index.ts';
import { usePictures } from '../picture/pictures.ts';
import { useLiveTables } from '../table/liveTables.ts';
import { liveIdsOf, printableDeck, select, session, setCurrentSlide, useEditor } from './store.ts';

const ok = (json: unknown): ApiReply => ({ status: 200, json });
const fail = (status: number, error: string): ApiReply => ({ status, json: { error } });

const MAX_DPI = 600;
const REFRESH_TIMEOUT_MS = 10_000;

function slideOf(deck: Deck, id: string) {
  return deck.slides.find((s) => s.id === id);
}

function status(): unknown {
  const s = useEditor.getState();
  return {
    app: 'ComboDeck',
    deck: s.dir,
    file: s.file,
    title: session.deck.title,
    slides: session.deck.slides.length,
    version: session.version,
    currentSlide: s.currentSlideId,
    selection: s.selection,
    save: s.save.state,
  };
}

function selection(): unknown {
  const s = useEditor.getState();
  return { slide: s.currentSlideId, objects: s.selection, editing: s.editingId };
}

/** Body of `POST commands`: a script (one step or a list), or `{ steps, human?, label? }`. */
function runCommands(body: unknown): ApiReply {
  const wrapped = body !== null && typeof body === 'object' && !Array.isArray(body) && 'steps' in body;
  const options = (wrapped ? body : {}) as { human?: unknown; label?: unknown };
  const parsed = ScriptSchema.safeParse(wrapped ? (body as { steps: unknown }).steps : body);
  if (!parsed.success) return fail(400, `not a script: ${parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ')}`);
  try {
    const r = session.executeScript(parsed.data, {
      actor: options.human === true ? 'user' : 'agent',
      ...(typeof options.label === 'string' && options.label ? { label: options.label } : {}),
    });
    return ok({ results: r.results, version: session.version });
  } catch (e) {
    if (e instanceof CommandError) return fail(400, e.message);
    throw e;
  }
}

/** Re-read every live picture and table (or the ids given) and wait for their new state. */
async function refresh(body: unknown): Promise<ApiReply> {
  const only = (body as { ids?: unknown } | undefined)?.ids;
  const wanted = Array.isArray(only) ? new Set(only.filter((x): x is string => typeof x === 'string')) : null;
  const pictures: string[] = [];
  const tables: string[] = [];
  for (const slide of session.deck.slides)
    for (const o of walkObjects(slide.objects)) {
      if (wanted && !wanted.has(o.id)) continue;
      if (o.type === 'image' && o.live && !o.live.frozen) pictures.push(o.id);
      if (o.type === 'table' && o.live && !o.live.frozen) tables.push(o.id);
    }
  const before = { ...usePictures.getState() };
  const tablesBefore = { ...useLiveTables.getState() };
  const settled = () =>
    pictures.every((id) => usePictures.getState()[id] !== before[id]) && tables.every((id) => useLiveTables.getState()[id] !== tablesBefore[id]);
  const done = new Promise<void>((resolve) => {
    const timer = setTimeout(finish, REFRESH_TIMEOUT_MS);
    const offs = [usePictures.subscribe(check), useLiveTables.subscribe(check)];
    function check(): void {
      if (settled()) finish();
    }
    function finish(): void {
      clearTimeout(timer);
      offs.forEach((off) => off());
      resolve();
    }
    check();
  });
  await Promise.all([...pictures.map((id) => window.combodeck.picture.refresh(id)), ...tables.map((id) => window.combodeck.table.refresh(id))]);
  await done;
  const pics = usePictures.getState();
  const tbls = useLiveTables.getState();
  return ok({
    objects: [
      ...pictures.map((id) => ({ id, type: 'image', status: pics[id]?.status ?? 'loading', ...(pics[id]?.message ? { message: pics[id]?.message } : {}) })),
      ...tables.map((id) => ({ id, type: 'table', status: tbls[id]?.status ?? 'loading', ...(tbls[id]?.message ? { message: tbls[id]?.message } : {}) })),
    ],
  });
}

function setSelection(body: unknown): ApiReply {
  const b = (body ?? {}) as { slide?: unknown; objects?: unknown };
  if (typeof b.slide !== 'string' || !slideOf(session.deck, b.slide)) return fail(404, `no slide ${String(b.slide)}`);
  setCurrentSlide(b.slide);
  const objects = Array.isArray(b.objects) ? b.objects.filter((x): x is string => typeof x === 'string') : [];
  if (objects.length) select(objects);
  return ok(selection());
}

async function route(req: ApiRequest): Promise<ApiReply> {
  const parts = req.path.split('/').filter(Boolean).map(decodeURIComponent);
  const key = `${req.method} ${parts[0] ?? ''}`;
  const deck = session.deck;
  switch (key) {
    case 'GET status':
      return ok(status());
    case 'GET deck':
      return ok(deck);
    case 'GET slides': {
      if (parts.length === 1) return ok(outlineDeck(deck));
      const slide = slideOf(deck, parts[1]!);
      if (!slide) return fail(404, `no slide ${parts[1]}`);
      if (parts.length === 2) return ok(slide);
      if (parts.length === 3 && parts[2] === 'png') {
        const dpi = Math.min(MAX_DPI, Math.max(24, Number(req.query['dpi'] ?? 96) || 96));
        return {
          status: 200,
          render: { deck: printableDeck(deck), liveIds: liveIdsOf(deck), theme: JSON.stringify(useEditor.getState().theme), slide: slide.id, dpi },
        };
      }
      break;
    }
    case 'GET selection':
      return ok(selection());
    case 'POST selection':
      return setSelection(req.body);
    case 'GET commands':
      return ok(commandDocs(session.registry.list()));
    case 'POST commands':
      return runCommands(req.body);
    case 'POST refresh':
      return refresh(req.body);
    case 'GET check':
      return ok({ findings: lintDeck(deck, useEditor.getState().theme) });
  }
  return fail(404, `unknown request ${req.method} /${req.path}`);
}

let listening = false;

/** Answer the local API's requests (called once at startup). */
export function listenForApi(): void {
  if (listening) return;
  listening = true;
  window.combodeck.api.onRequest((req) => {
    void route(req)
      .catch((e: unknown) => fail(500, e instanceof Error ? e.message : String(e)))
      .then((reply) => window.combodeck.api.reply(req.id, reply));
  });
}
