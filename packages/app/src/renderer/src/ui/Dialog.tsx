import type { ReactElement } from 'react';
import { closeDialog, useEditor } from '../editor/store.ts';

export function Dialog(): ReactElement | null {
  const dialog = useEditor((s) => s.dialog);
  if (!dialog) return null;
  return (
    <div className="dialog-backdrop" onPointerDown={closeDialog}>
      <div className="dialog" role="alertdialog" aria-label={dialog.title} onPointerDown={(e) => e.stopPropagation()}>
        <h2>{dialog.title}</h2>
        <pre>{dialog.message}</pre>
        <div className="dialog-buttons">
          <button type="button" autoFocus onClick={closeDialog}>
            OK
          </button>
        </div>
      </div>
    </div>
  );
}
