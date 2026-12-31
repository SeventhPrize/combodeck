/**
 * The loading page in index.html (decision 0047): shown on the window's first paint, before this
 * script has loaded. It fades out once the deck is on screen.
 */
export function hideSplash(): void {
  const el = document.getElementById('splash');
  if (!el || el.classList.contains('gone')) return;
  // Two frames: the deck's first slide has painted under the loading page before it fades.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      el.classList.add('gone');
      setTimeout(() => el.remove(), 250);
    }),
  );
}

/** Pages that are not the editor (the PDF export window, spikes) never show it. */
export function removeSplash(): void {
  document.getElementById('splash')?.remove();
}
