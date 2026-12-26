import { useEffect, useState, type ReactElement } from 'react';
import { runAppCommand } from '../editor/appCommands.ts';
import { setZoom, useEditor } from '../editor/store.ts';

const NOTICE_MS = 5000;

function SaveStatus(): ReactElement {
  const save = useEditor((s) => s.save);
  const autosave = useEditor((s) => s.autosave);
  const text = {
    untitled: 'Not saved: use Save/Export ▾ › Save As…',
    saved: autosave ? 'Saved (AutoSave)' : 'Saved',
    modified: 'Not saved (AutoSave off)',
    saving: 'Saving…',
    error: 'Save failed',
  }[save.state];
  return (
    <span className={`save save-${save.state}`} title={save.message} data-save-state={save.state}>
      {text}
    </span>
  );
}

function Notice(): ReactElement | null {
  const notice = useEditor((s) => s.notice);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => tick((n) => n + 1), NOTICE_MS);
    return () => clearTimeout(t);
  }, [notice]);
  if (!notice || Date.now() - notice.at > NOTICE_MS) return null;
  return <span className={`notice notice-${notice.kind}`}>{notice.text}</span>;
}

function ExternalError(): ReactElement | null {
  const error = useEditor((s) => s.externalError);
  if (!error) return null;
  return (
    <button
      type="button"
      className="badge-error"
      title={error}
      onClick={() => useEditor.setState({ dialog: { title: 'The deck files on disk have errors', message: error } })}
    >
      Files on disk have errors; showing the last good version
    </button>
  );
}

/** A badge when the theme file is missing or broken (the deck shows its kept copy meanwhile). */
function ThemeBadge(): ReactElement | null {
  const info = useEditor((s) => s.themeInfo);
  if (info.status !== 'missing' && info.status !== 'invalid') return null;
  const text = info.status === 'missing' ? 'Theme file missing' : 'Theme file has errors';
  return (
    <button
      type="button"
      className="badge-error"
      data-testid="theme-badge"
      title={`${info.path ?? ''}${info.error ? `\n${info.error}` : ''}`}
      onClick={() => useEditor.setState({ themeDialog: true })}
    >
      {text}; showing the last good version
    </button>
  );
}

function Zoom(): ReactElement {
  const zoom = useEditor((s) => s.zoom);
  const fit = useEditor((s) => s.fit);
  return (
    <span className="zoom">
      <button type="button" title="Zoom out" onClick={() => runAppCommand('view.zoomOut')}>
        −
      </button>
      <input
        type="range"
        min={10}
        max={400}
        value={Math.round(zoom * 100)}
        aria-label="Zoom"
        onChange={(e) => setZoom(Number(e.target.value) / 100)}
      />
      <button type="button" title="Zoom in" onClick={() => runAppCommand('view.zoomIn')}>
        +
      </button>
      <span className="zoom-value" data-testid="zoom-value">
        {Math.round(zoom * 100)}%
      </span>
      <button
        type="button"
        className={fit ? 'fit active' : 'fit'}
        title="Fit slide to window"
        onClick={() => runAppCommand('view.zoomFit')}
      >
        Fit
      </button>
    </span>
  );
}

export function StatusBar(): ReactElement {
  const count = useEditor((s) => s.deck.slides.length);
  const index = useEditor((s) => s.deck.slides.findIndex((x) => x.id === s.currentSlideId));
  const hidden = useEditor((s) => s.deck.slides[index]?.hidden === true);
  return (
    <footer className="status">
      <span className="status-left">
        <span>{count ? `Slide ${index + 1} of ${count}${hidden ? ' (hidden)' : ''}` : 'No slides'}</span>
        <SaveStatus />
        <ExternalError />
        <ThemeBadge />
        <Notice />
      </span>
      <Zoom />
    </footer>
  );
}
