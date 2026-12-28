/**
 * The renderer's entry. It is kept tiny so the window can paint the loading page in index.html
 * (decision 0047) before the app's script, about 6.5 MB, is read and run: Chromium runs a local
 * module script before painting anything, so without this wait the loading page would never show.
 */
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

void (editor ? painted() : Promise.resolve()).then(() => import('./boot.tsx'));
