# 0003 — Live files: debounce + completeness check + double-buffered display (spike S3)

**Status:** accepted · 2026-12-24

## Context

Live objects show files that other programs keep rewriting (matplotlib in a training loop). They must
refresh quickly and never show a broken or half-written image.

## What we measured

Spike S3 (`src/main/liveFile.ts`, `spikes/SpikeS3.tsx`, writers in `packages/app/scripts/`). 30 frames
each, one every 0.5 s; latency = time from the writer finishing a file to the new image being painted.

| Writer | Frames shown | Broken shown | Half-written reads caught | Latency median / p95 / max |
|---|---|---|---|---|
| Chunked ~1 MB PNG, 40 ms pauses mid-write | 30/30 | 0 | 0 (debounce absorbed them) | 264 / 269 / 274 ms |
| Chunked ~1 MB PNG, **400 ms pauses** mid-write | 30/30 | 0 | **90**, all retried | 266 / 268 / 271 ms |
| Real matplotlib `savefig` loop | 30/30 | 0 | 0 | 319 / 327 / 328 ms |

## Decision

- Watching lives in the **main process** (`LiveFileWatcher`, chokidar 6).
- Per object: **250 ms debounce** after the last change event; read the file; **structural
  completeness check** (PNG ends with `IEND`, JPEG with `FFD9`, SVG ends with `</svg>`); if incomplete
  retry every 150 ms (up to 20 times); skip if the content hash is unchanged.
- Complete bytes go to the renderer over IPC; the renderer decodes into an off-screen `Image` and
  swaps it in **only after `decode()` succeeds** (double buffering). The old image stays until then.
- Status events (`missing`, `unreadable`, `unsupported`) drive the stale/missing badge.

## Consequences

- ~0.3 s end-to-end is well inside the 1 s target.
- PDF sources (P1) need their own completeness check (`%%EOF` at the end).
- PNG `tEXt` chunks are parsed already; matplotlib's `metadata=` can feed provenance (SCOPE §6.9).
