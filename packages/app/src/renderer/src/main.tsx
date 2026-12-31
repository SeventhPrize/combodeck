/**
 * The renderer's entry. It is kept tiny so the window can paint the loading page in index.html
 * (decision 0047) before the app's script, about 6.5 MB, is read and run: Chromium runs a local
 * module script before painting anything, so without this wait the loading page would never show.
 */
// A file or link dropped where nothing takes it would make the window open it (v1 review): refuse
// such drops. Places that take drops (the canvas, the slide list) handle them first.
document.addEventListener('dragover', (e) => {
  if (e.defaultPrevented) return;
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'none';
});
document.addEventListener('drop', (e) => e.preventDefault());

const params = new URLSearchParams(window.location.search);
// The PDF export window and spike pages are hidden or have no loading page: start at once there.
const editor = params.get('print') !== '1' && !params.get('spike');

/** After the next frame has painted; at most 100 ms, since a hidden window may never paint. */
const painted = (): Promise<void> =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, 100);
    requestAnimationFrame(() =>
      setTimeout(() => {
        clearTimeout(timer);
        resolve();
      }, 0),
    );
  });

if (editor) {
  // Ask for the deck now (v1 review): main reads its files while the app's script loads, which
  // takes far longer. The store picks up the answer (startup in editor/store.ts).
  const opening = window.combodeck.deck.initialPath().then((dir) => (dir ? { dir, opened: window.combodeck.deck.open(dir) } : null));
  // Errors are reported by the store when it reads the answer; until then they are not unhandled.
  opening.then((o) => o?.opened.catch(() => {}), () => {});
  window.__combodeckOpening = opening;
}

void (editor ? painted() : Promise.resolve()).then(() => import('./boot.tsx'));
