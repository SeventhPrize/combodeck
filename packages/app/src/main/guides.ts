/**
 * Help ▾ (decision 0054): the guide window, which shows a guide's page, and practice copies of a
 * guide's example slides.
 *
 * - **Guide pages** are Markdown files, served as HTML on `combodeck-guide://docs/…` to one window
 *   of their own. Links between pages work as in the repository; https links open in the browser;
 *   `combodeck-guide://app/example/<id>` (the page's Open the Example Slides button) opens the
 *   guide's example slides. The window has no preload, so its pages cannot reach the app.
 * - **Example slides** open as a practice copy: the built guide folder (`out/guides/<id>/`) is
 *   copied to a new temporary folder and opened in a new window, so the slides can be changed
 *   freely. That window's process deletes the folder when it quits; housekeeping removes one left
 *   behind by a crash.
 */
import { app, BrowserWindow, protocol } from 'electron';
import { existsSync } from 'node:fs';
import { cp, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path';
import { Marked } from 'marked';
import { GUIDE_SCHEME, guideById, GUIDES, type Guide } from '../shared/guides.ts';
import { OWNER_FILE } from './housekeeping.ts';
import { allowGuidePages } from './hardening.ts';

export const PRACTICE_PREFIX = 'combodeck-practice-';

/** The built guides: example slides and, in a packaged app, the pages (scripts/buildGuides.mjs). */
const builtGuides = (): string => join(app.getAppPath(), 'out', 'guides');

/** The pages' folder: the copy made by the build, or in development the repository's own `docs/`. */
const docsRoot = (): string => (app.isPackaged ? join(builtGuides(), 'docs') : resolve(app.getAppPath(), '..', '..', 'docs'));

// ------------------------------------------------------------------------------------------------
// Practice copies

/**
 * The practice folder this process was started for (`COMBODECK_PRACTICE`, set by `openPractice`), or
 * null. Only a folder in the temporary folder with the practice name counts. The variable is removed,
 * so windows this one starts do not inherit it.
 */
function takePracticeDir(): string | null {
  const value = process.env['COMBODECK_PRACTICE'];
  delete process.env['COMBODECK_PRACTICE'];
  if (!value) return null;
  const dir = resolve(value);
  return dirname(dir) === resolve(tmpdir()) && basename(dir).startsWith(PRACTICE_PREFIX) ? dir : null;
}

export const PRACTICE_DIR = takePracticeDir();

/** The practice copy's deck file, while this window's deck is one: a `.cdh` inside `PRACTICE_DIR`. */
export function isPracticeFile(file: string | null | undefined): boolean {
  if (!PRACTICE_DIR || !file) return false;
  const rel = relative(PRACTICE_DIR, resolve(file));
  return rel !== '' && !rel.startsWith('..') && !rel.includes(sep);
}

/** The practice copy's deck file, or null when this window was not opened for one. */
export function practiceFile(): string | null {
  if (!PRACTICE_DIR) return null;
  const guide = GUIDES.find((g) => existsSync(join(PRACTICE_DIR, `${g.title}.cdh`)));
  return guide ? join(PRACTICE_DIR, `${guide.title}.cdh`) : null;
}

/**
 * Copy guide `id`'s example slides to a new temporary folder and open the copy with `open` (a new
 * window, started with `COMBODECK_PRACTICE` naming the folder).
 */
export async function openPractice(id: string, open: (deck: string, practiceDir: string) => void): Promise<void> {
  const guide = guideById(id);
  if (!guide?.slides) throw new Error(`There are no example slides named ${String(id)}.`);
  const source = join(builtGuides(), guide.id);
  const deck = `${guide.title}.cdh`;
  if (!existsSync(join(source, deck))) throw new Error(`The example slides for ${guide.title} were not built with ComboDeck. Run pnpm build (or pnpm dev) to build them.`);
  const dir = await mkdtemp(join(tmpdir(), PRACTICE_PREFIX));
  await cp(source, dir, { recursive: true, filter: (from) => basename(from) !== '.sources' });
  open(join(dir, deck), dir);
}

/** Mark the practice folder as this process's (housekeeping leaves it alone while it runs). */
export async function claimPracticeDir(): Promise<void> {
  if (PRACTICE_DIR) await writeFile(join(PRACTICE_DIR, OWNER_FILE), `${process.pid}\n`).catch(() => {});
}

// ------------------------------------------------------------------------------------------------
// Guide pages

/** A heading's anchor, as GitHub makes it, so links such as `user-guide.md#trusted-folders` work. */
export function headingSlug(html: string): string {
  const text = html
    .replace(/<[^>]*>/g, '')
    .replace(/&(amp|lt|gt|quot|#39);/g, (_m, e: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[e] ?? '');
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');
}

const escapeHtml = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);

/** A Markdown page as HTML: its title (the first heading) and body. */
export function renderPage(markdown: string): { title: string; body: string } {
  const used = new Map<string, number>();
  let title = '';
  const marked = new Marked({
    gfm: true,
    renderer: {
      heading({ tokens, depth }) {
        const inner = this.parser.parseInline(tokens);
        let id = headingSlug(inner);
        const n = used.get(id) ?? 0;
        used.set(id, n + 1);
        if (n) id = `${id}-${n}`;
        if (!title) title = inner.replace(/<[^>]*>/g, '');
        return `<h${depth} id="${escapeHtml(id)}">${inner}</h${depth}>\n`;
      },
    },
  });
  const body = marked.parse(markdown, { async: false });
  return { title, body };
}

/** The guide a page belongs to: `guide/<id>.md`. */
function guideOfPage(rel: string): Guide | undefined {
  const m = /^guide\/([a-z0-9-]+)\.md$/.exec(rel.split(sep).join('/'));
  return m ? guideById(m[1]) : undefined;
}

const PAGE_STYLE = `
:root { color-scheme: light; --ink: #1f2328; --muted: #59636e; --rule: #d1d9e0; --accent: #1a7f64; --code: #f3f4f6; }
* { box-sizing: border-box; }
body { margin: 0; font: 16px/1.6 "Source Sans 3", "Segoe UI", system-ui, sans-serif; color: var(--ink); background: #fff; }
.bar { position: sticky; top: 0; display: flex; gap: 16px; align-items: center; padding: 10px 32px; background: #f6f8fa; border-bottom: 1px solid var(--rule); font-size: 14px; }
.bar a { color: var(--accent); text-decoration: none; font-weight: 600; }
.bar a:hover { text-decoration: underline; }
.bar .button { margin-left: auto; padding: 5px 12px; border: 1px solid var(--accent); border-radius: 6px; background: #fff; }
main { max-width: 820px; margin: 0 auto; padding: 24px 32px 64px; }
h1, h2, h3 { line-height: 1.25; margin: 1.6em 0 0.6em; }
h1 { font-size: 2em; margin-top: 0.4em; }
h2 { font-size: 1.45em; padding-bottom: 0.25em; border-bottom: 1px solid var(--rule); }
h3 { font-size: 1.15em; }
a { color: var(--accent); }
code { font: 0.9em "Source Code Pro", Consolas, monospace; background: var(--code); padding: 0.1em 0.35em; border-radius: 4px; }
pre { background: var(--code); padding: 12px 16px; border-radius: 6px; overflow-x: auto; }
pre code { background: none; padding: 0; }
img { max-width: 100%; border: 1px solid var(--rule); border-radius: 4px; }
table { border-collapse: collapse; margin: 1em 0; }
th, td { border: 1px solid var(--rule); padding: 6px 12px; text-align: left; vertical-align: top; }
th { background: #f6f8fa; }
blockquote { margin: 1em 0; padding: 0 1em; color: var(--muted); border-left: 4px solid var(--rule); }
`;

/** A page of the guide window: the bar (all guides, and the example slides) above the page. */
export function pageHtml(markdown: string, rel: string): string {
  const { title, body } = renderPage(markdown);
  const guide = guideOfPage(rel);
  const index = rel.split(sep).join('/').startsWith('guide/') ? '../user-guide.md' : 'user-guide.md';
  const example = guide?.slides ? `<a class="button" href="${GUIDE_SCHEME}://app/example/${guide.id}">Open the Example Slides</a>` : '';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${GUIDE_SCHEME}:; style-src 'unsafe-inline'">
<title>${escapeHtml(title || 'ComboDeck guide')}</title>
<style>${PAGE_STYLE}</style>
</head>
<body>
<nav class="bar"><a href="${index}">All Guides</a>${example}</nav>
<main>
${body}
</main>
</body>
</html>`;
}

const PICTURE_TYPES: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.gif': 'image/gif', '.webp': 'image/webp' };

/** Serve the pages: `combodeck-guide://docs/<path>`, a Markdown page or a picture inside the pages' folder. */
export function handleGuideProtocol(): void {
  protocol.handle(GUIDE_SCHEME, async (request) => {
    const url = new URL(request.url);
    if (url.host !== 'docs') return new Response(null, { status: 404 });
    const root = docsRoot();
    const path = resolve(root, decodeURIComponent(url.pathname).replace(/^\/+/, ''));
    const rel = relative(root, path);
    if (rel === '' || rel.startsWith('..') || resolve(root, rel) !== path) return new Response(null, { status: 403 });
    const ext = extname(path).toLowerCase();
    try {
      if (ext === '.md') {
        const html = pageHtml(await readFile(path, 'utf8'), rel);
        return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
      }
      const type = PICTURE_TYPES[ext];
      if (!type) return new Response(null, { status: 404 });
      return new Response(new Uint8Array(await readFile(path)), { headers: { 'content-type': type } });
    } catch {
      return new Response(null, { status: 404 });
    }
  });
}

let guideWindow: BrowserWindow | null = null;

/** The example-slides link on a page (`combodeck-guide://app/example/<id>`), as the guide id. */
function exampleLink(url: string): string | null {
  const m = new RegExp(`^${GUIDE_SCHEME}://app/example/([a-z0-9-]+)$`).exec(url);
  return m?.[1] ?? null;
}

/**
 * Show guide `id`'s page in the guide window (one per ComboDeck window, reused). `openExample` opens
 * a guide's example slides, for the page's button.
 */
export function openGuidePage(id: string, openExample: (id: string) => void): void {
  const guide = guideById(id);
  if (!guide) throw new Error(`There is no guide named ${String(id)}.`);
  const url = `${GUIDE_SCHEME}://docs/guide/${guide.id}.md`;
  if (guideWindow && !guideWindow.isDestroyed()) {
    void guideWindow.loadURL(url);
    if (guideWindow.isMinimized()) guideWindow.restore();
    guideWindow.focus();
    return;
  }
  const win = new BrowserWindow({
    width: 960,
    height: 1000,
    minWidth: 480,
    minHeight: 400,
    title: `${guide.title} guide`,
    icon: join(app.getAppPath(), 'resources', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    autoHideMenuBar: true,
    backgroundColor: '#ffffff',
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  win.setMenuBarVisibility(false);
  allowGuidePages(win.webContents);
  // The example-slides button: hardening has already stopped the navigation itself.
  win.webContents.on('will-navigate', (_e, target) => {
    const example = exampleLink(target);
    if (example) openExample(example);
  });
  win.on('closed', () => {
    if (guideWindow === win) guideWindow = null;
  });
  guideWindow = win;
  void win.loadURL(url);
}
