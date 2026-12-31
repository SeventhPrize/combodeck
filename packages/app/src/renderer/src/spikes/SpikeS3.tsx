// Spike S3: a live rectangle showing an image file that another process keeps rewriting.
// The new image replaces the old one only after it has fully decoded (double buffering),
// so a half-written file can never show as a broken image.
import { useEffect, useRef, useState } from 'react';

interface Shown {
  frame: string | null;
  at: number;
}

export function SpikeS3() {
  const [src, setSrc] = useState<string | null>(null);
  const [status, setStatus] = useState('waiting for file…');
  const shown = useRef<Shown[]>([]);
  const decodeErrors = useRef(0);
  const brokenDisplayed = useRef(0);

  useEffect(() => {
    let current: string | null = null;
    const offUpdate = window.combodeck.live.onUpdate((u) => {
      const url = URL.createObjectURL(new Blob([u.bytes as Uint8Array<ArrayBuffer>], { type: u.mime }));
      const img = new Image();
      img.src = url;
      img
        .decode()
        .then(() => {
          setSrc(url);
          setStatus(`frame ${u.text['frame'] ?? '?'} · ${(u.bytes.length / 1024).toFixed(0)} KB`);
          requestAnimationFrame(() => shown.current.push({ frame: u.text['frame'] ?? null, at: Date.now() }));
          if (current) URL.revokeObjectURL(current);
          current = url;
        })
        .catch(() => {
          decodeErrors.current++;
          URL.revokeObjectURL(url);
        });
    });
    const offStatus = window.combodeck.live.onStatus((s) => setStatus(`source ${s.state}: ${s.path}`));
    window.__spike = {
      watch: (path: string) => window.combodeck.live.watch('s3', path),
      log: () => ({ shown: shown.current, decodeErrors: decodeErrors.current, brokenDisplayed: brokenDisplayed.current }),
      reset: () => {
        shown.current = [];
        decodeErrors.current = 0;
      },
    };
    return () => {
      offUpdate();
      offStatus();
      delete window.__spike;
    };
  }, []);

  return (
    <div className="spike-s3">
      <div className="spike-toolbar">
        <strong>Spike S3</strong>
        <span>{status}</span>
      </div>
      <div className="s3-stage">
        <div className="s3-live-rect">
          {src && (
            <img
              src={src}
              alt="live figure"
              onError={() => {
                brokenDisplayed.current++;
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
