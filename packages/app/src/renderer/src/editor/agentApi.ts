/**
 * The editor's side of the local API (decision 0017). Main forwards each HTTP request here; the
 * answer comes from the open document. Edits run as one script through the session, as an agent
 * unless the request says `human: true`, so they undo in one step and human-owned objects are safe.
 */
import { CommandError, commandDocs, commentArea, deckComments, diffDecks, findComment, lintDeck, objectBounds, outlineDeck, RectSchema, ScriptSchema, unionBounds, walkObjects, type Area, type Deck, type Slide } from '@combodeck/core';
import type { ApiReply, ApiRequest } from '../../../preload/index.ts';
import { usePictures } from '../picture/pictures.ts';
import { useLiveTables } from '../table/liveTables.ts';
import { liveIdsOf, printableDeck, select, session, setCurrentSlide, useEditor } from './store.ts';
import { beginAiChange, EDIT_HELP, editMode, finishAiChange, noteDirectEdit, useAi, type AiEdits } from './ai.ts';
import { aiEdited } from './aiActivity.ts';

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
    aiEdits: editMode(),
    aiEditsHelp: EDIT_GUIDE[editMode()],
    changeOpen: useAi.getState().pending !== null,
  };
}

/** What an AI assistant is told about the user's chosen way of changing the deck. */
const EDIT_GUIDE: Record<AiEdits, string> = {
  cards: 'The user reviews AI edits as change cards: call begin_change before editing the deck or its files, and finish_change with a short summary when done.',
  direct: 'AI edits apply directly, with no change card: begin_change and finish_change are not needed.',
  suggest: 'The user wants suggestions only: do not edit the deck or its files. Answer in comments with reply_to_comment instead.',
};

/** `POST commands` from an AI assistant, in the user's chosen mode: refused, gathered into a card, or run. */
function agentCommands(body: unknown): ApiReply {
  const mode = editMode();
  if (mode === 'suggest') return fail(403, `${EDIT_HELP.suggest} ${EDIT_GUIDE.suggest}`);
  if (mode === 'cards' && !useAi.getState().pending) void beginAiChange(undefined, false);
  const before = session.deck;
  const reply = runCommands(body);
  // Edits made directly show a notice; a card announces itself when it lands.
  if (mode === 'direct' && useAi.getState().on && session.deck !== before) {
    const slides = diffDecks(before, session.deck)?.slides.map((s) => s.id) ?? [];
    if (slides.length) aiEdited(slides);
    noteDirectEdit(before);
  }
  return reply;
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

/**
 * The area named by a picture request's `outline` or `region` (decision 0050 §7): a comment id,
 * `selection`, or object ids separated by commas. Null when it names nothing on the slide.
 */
function namedArea(slide: Slide, name: string): Area | null {
  const found = findComment(session.deck, name);
  if (found) return found.slide.id === slide.id ? commentArea(slide, found.comment) : null;
  const ids = name === 'selection' ? useEditor.getState().selection : name.split(',').map((x) => x.trim()).filter(Boolean);
  const wanted = new Set(ids);
  const objects = [...walkObjects(slide.objects)].filter((o) => wanted.has(o.id));
  if (!objects.length) return null;
  const b = unionBounds(objects.map(objectBounds));
  return { x: b.minX, y: b.minY, width: b.maxX - b.minX, height: b.maxY - b.minY };
}

/** Room around an outlined or cropped area, in points. */
const AREA_MARGIN = 12;
/** A crop is drawn about this many pixels wide, so small areas come out sharp. */
const CROP_PIXELS = 1000;

/** `GET slides/<id>/png`: the slide, or a crop of it, with an area outlined on the picture only. */
function pngJob(deck: Deck, slide: Slide, query: Record<string, string>): ApiReply {
  let dpi = Math.min(MAX_DPI, Math.max(24, Number(query['dpi'] ?? 96) || 96));
  let shown = slide;
  const outline = query['outline'] ? namedArea(slide, query['outline']) : null;
  if (query['outline'] && !outline) return fail(404, `nothing called "${query['outline']}" on slide ${slide.id}`);
  if (outline) {
    // Drawn on a copy sent to the print page, never on the deck.
    const mark = RectSchema.parse({
      type: 'rect',
      id: 'combodeck-outline',
      x: outline.x - AREA_MARGIN / 2,
      y: outline.y - AREA_MARGIN / 2,
      width: outline.width + AREA_MARGIN,
      height: outline.height + AREA_MARGIN,
      fill: 'none',
      stroke: { color: '#e0007a', width: 3, dash: 'dash' },
    });
    shown = { ...slide, objects: [...slide.objects, mark] };
  }
  let crop: Area | undefined;
  if (query['region']) {
    const area = namedArea(slide, query['region']);
    if (!area) return fail(404, `nothing called "${query['region']}" on slide ${slide.id}`);
    const { width: W, height: H } = deck.slideSize;
    const x = Math.max(0, area.x - AREA_MARGIN);
    const y = Math.max(0, area.y - AREA_MARGIN);
    crop = { x, y, width: Math.max(8, Math.min(W, area.x + area.width + AREA_MARGIN) - x), height: Math.max(8, Math.min(H, area.y + area.height + AREA_MARGIN) - y) };
    if (!query['dpi']) dpi = Math.min(300, Math.max(96, (CROP_PIXELS * 72) / Math.max(crop.width, crop.height)));
  }
  const printed = shown === slide ? deck : { ...deck, slides: deck.slides.map((s) => (s.id === slide.id ? shown : s)) };
  return {
    status: 200,
    render: { deck: printableDeck(printed), liveIds: liveIdsOf(deck), theme: JSON.stringify(useEditor.getState().theme), slide: slide.id, dpi, ...(crop ? { crop } : {}) },
  };
}

/** A comment as the API gives it: its slide's id and number, and its area. */
function commentInfo(deck: Deck, slide: Slide, comment: NonNullable<ReturnType<typeof findComment>>['comment']): unknown {
  return { ...comment, slide: slide.id, slideNumber: deck.slides.indexOf(slide) + 1, area: commentArea(slide, comment) };
}

/** Requests about comments and the AI assistant's change set (decision 0050 §7). */
function aiRoute(req: ApiRequest, parts: string[]): Promise<ApiReply> | ApiReply | null {
  const deck = session.deck;
  const key = `${req.method} ${parts[0] ?? ''}`;
  if (key === 'GET comments') {
    if (parts.length === 1) return ok({ comments: [...deckComments(deck)].map(({ slide, comment }) => commentInfo(deck, slide, comment)) });
    const found = findComment(deck, parts[1]!);
    return found ? ok(commentInfo(deck, found.slide, found.comment)) : fail(404, `no comment ${parts[1]}`);
  }
  if (key === 'POST comments' && parts.length === 3 && parts[2] === 'reply') {
    const found = findComment(deck, parts[1]!);
    if (!found) return fail(404, `no comment ${parts[1]}`);
    const text = (req.body as { text?: unknown } | undefined)?.text;
    if (typeof text !== 'string' || !text.trim()) return fail(400, 'give the reply as { "text": "…" }');
    return runCommands({ steps: [{ command: 'comment.reply', args: { slide: found.slide.id, comment: found.comment.id, text } }], label: 'AI Reply' });
  }
  if (key === 'POST comments' && parts.length === 3 && parts[2] === 'resolve') {
    const found = findComment(deck, parts[1]!);
    if (!found) return fail(404, `no comment ${parts[1]}`);
    const resolved = (req.body as { resolved?: unknown } | undefined)?.resolved;
    return runCommands({ steps: [{ command: 'comment.resolve', args: { slide: found.slide.id, comment: found.comment.id, resolved: resolved !== false } }], label: resolved === false ? 'AI Reopen' : 'AI Resolve' });
  }
  if (key === 'POST change' && parts[1] === 'begin') {
    const mode = editMode();
    if (mode !== 'cards') return ok({ mode, message: EDIT_GUIDE[mode] });
    const open = useAi.getState().pending !== null;
    return beginAiChange().then(() =>
      ok({ mode, message: open ? 'A change card is already open: keep editing, then call finish_change.' : 'A change card is open: edit the deck and its files, then call finish_change with a short summary.' }),
    );
  }
  if (key === 'POST change' && parts[1] === 'finish') {
    const summary = (req.body as { summary?: unknown } | undefined)?.summary;
    if (editMode() !== 'cards') return ok({ change: null, message: EDIT_GUIDE[editMode()] });
    if (!useAi.getState().pending) return ok({ change: null, message: 'No change card is open, so there is nothing to finish.' });
    return finishAiChange(typeof summary === 'string' ? summary : null).then((r) =>
      ok({ ...r, message: r.change ? 'The change is waiting for the user to review it in ComboDeck.' : 'Nothing in the deck or its folder changed, so no change was recorded.' }),
    );
  }
  return null;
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
      if (parts.length === 3 && parts[2] === 'png') return pngJob(deck, slide, req.query);
      break;
    }
    case 'GET selection':
      return ok(selection());
    case 'POST selection':
      return setSelection(req.body);
    case 'GET commands':
      return ok(commandDocs(session.registry.list()));
    case 'POST commands':
      return agentCommands(req.body);
    case 'POST refresh':
      return refresh(req.body);
    case 'GET check':
      return ok({ findings: lintDeck(deck, useEditor.getState().theme) });
  }
  const ai = aiRoute(req, parts);
  if (ai) return ai;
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
