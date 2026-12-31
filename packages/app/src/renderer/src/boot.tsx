import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { PrintRoot } from './PrintRoot.tsx';
import { CODE_CSS, LATEX_CSS, PICTURE_CSS, TABLE_CSS, TEXT_CSS } from '@combodeck/render';
import './text/fonts.ts';
import './styles.css';
import { removeSplash } from './ui/splash.ts';
import { ignoreSignpostPastes } from './editor/clipboardCommands.ts';
import { startup } from './editor/store.ts';

const root = document.getElementById('root');
if (!root) throw new Error('missing #root element');

const textCss = document.createElement('style');
textCss.textContent = TEXT_CSS + PICTURE_CSS + TABLE_CSS + LATEX_CSS + CODE_CSS;
document.head.appendChild(textCss);

// Throwaway spike pages (M0) load with ?spike=s1 / ?spike=s2. See docs/decisions/.
const params = new URLSearchParams(window.location.search);
const spike = params.get('spike');
// The hidden PDF export window loads ?print=1.
const print = params.get('print') === '1';
const SpikeRoot = lazy(() => import('./spikes/SpikeRoot.tsx'));
// Only the editor shows the loading page; the PDF export window must not print it.
if (print || spike) removeSplash();
else ignoreSignpostPastes();

// The editor renders once the deck is in the store (v1 review): its first render is the deck, not
// an empty editor drawn and then replaced. The loading page covers the window until then.
const ready = print || spike ? Promise.resolve() : startup().catch(() => {});
void ready.then(() =>
  createRoot(root).render(
    <StrictMode>
      {print ? (
        <PrintRoot />
      ) : spike ? (
        <Suspense fallback={null}>
          <SpikeRoot spike={spike} />
        </Suspense>
      ) : (
        <App />
      )}
    </StrictMode>,
  ),
);
