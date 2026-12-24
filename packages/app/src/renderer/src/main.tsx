import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('missing #root element');

// Throwaway spike pages (M0) load with ?spike=s1 / ?spike=s2. See docs/decisions/.
const spike = new URLSearchParams(window.location.search).get('spike');
const SpikeRoot = lazy(() => import('./spikes/SpikeRoot.tsx'));

createRoot(root).render(
  <StrictMode>
    {spike ? (
      <Suspense fallback={null}>
        <SpikeRoot spike={spike} />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>,
);
