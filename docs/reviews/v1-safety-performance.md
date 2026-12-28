# v1 safety and performance review

Done 28 December 2026, on prototype v0 (commit `1b4b437`), before the first release. Security came
first; the performance baseline was taken before any change and measured again at the end.

## Threat model

ComboDeck is used by one person on their own computer. Nobody is expected to attack its author
in particular, so the aim is a *defensible* level: no harm from ordinary use, including the things
people ordinarily do with slide decks. The risks looked at:

1. **A deck from someone else**: a `.cdh` or folder received by mail, downloaded, or from a
   student. Opening, viewing, editing and exporting it must not run anything, read the user's
   other files into it, or write outside it.
2. **A web page**: a link clicked in a deck, a picture dragged from a browser, a page reaching
   the local API.
3. **AI assistants** doing more than the user asked (decision 0050 already set consent per deck).
4. **Dependencies**: known vulnerabilities in what ships.
5. **Losing work**: crashes, full disks, locked files, two windows on one deck.

**Severity.** *High*: harm with no unusual action by the user. *Medium*: harm in a plausible
situation; fixed before release. *Low*: needs an unusual action or gives little; documented here
and in [SECURITY.md](../../SECURITY.md).

## How it was reviewed

Four reviewers read the code in parallel, each with one area: (A) Electron main, preload and IPC;
(B) deck files, the CLI, the API and MCP; (C) TeX, live objects and external programs; (D) data
safety. Each finding was checked against the code before it was fixed. `pnpm audit` (with and
without `--prod`) found no known vulnerabilities; Electron 45.8.2 was the latest release.

## Findings and fixes

| # | Finding | Sev. | Fix | Test |
|---|---|---|---|---|
| 1 | A deck's LaTeX could run programs when its project set `shell_escape = true` | High | Shell escape removed: always `-no-shell-escape`; the key is ignored (decision 0014). TeX also runs with `openin_any=p` and `openout_any=p` | `latex.test.ts` |
| 2 | Live scripts: a deck could name a command the app would run | High | Live scripts removed (decision 0025, superseded); an old deck's `script` is dropped on load | `schema.test.ts`, CLI `main.test.ts` |
| 3 | A deck's live objects, theme and project file could read any file and keep it inside the deck | Medium | Trusted Folders (decision 0051): one read gate in core and in main's readers | `readGate.test.ts`, e2e `m73-trust` |
| 4 | The window could be navigated to another page, which would then have the preload bridge | Medium | Navigation, redirects, webviews and new windows stopped for every web contents (`main/hardening.ts`); https links open in the browser | e2e `m73-trust` |
| 5 | IPC handlers answered any frame | Medium | Every `ipcMain.handle` and `ipcMain.on` checks the sender is the app page | e2e (whole suite runs through it) |
| 6 | Permission requests (camera, notifications, …) were granted by default | Low | Only clipboard, fullscreen and local fonts, only for the app page | — |
| 7 | CSP left `object-src`, `frame-src`, `base-uri` and `form-action` open | Low | Set to `'none'` | — |
| 8 | A file dropped outside the drop targets made the window navigate to it | Medium | The page cancels stray drops | — |
| 9 | Links inside MathJax output were live | Low | Removed before the SVG is used | — |
| 10 | `applyBundleChanges` wrote any path it was given | Medium | Only `deck.json` and `slides/<id>.json` | `readGate.test.ts` |
| 11 | `theme:write` could create a file at any path a deck named | Medium | Only a theme that loaded or a path chosen in a save dialog | — |
| 12 | LaTeX snapshot ids were used in paths unchecked | Medium | Ids checked against the id pattern | — |
| 13 | History: a change record could name any file as a blob, and `openFile` opened anything | Medium | Blob names must be SHA-256 hashes (schema and reader); hidden and skipped folders are left out; only document and picture types open, others are shown in their folder | `readGate.test.ts` |
| 14 | A comment's text was typed into the assistant's terminal with control characters | Medium | `promptLine` turns control characters into spaces | `review.test.ts` |
| 15 | The AI terminal's folder came from the page; its MCP config had a guessable name | Low | Folder from main (the deck's); config in a private temp folder, created exclusively, mode 0600; Windows does not search the current folder for programs | — |
| 16 | Print windows loaded the dev server URL in a packaged app | Low | Dev URL only when unpackaged | — |
| 17 | `writeFileAtomic` did not flush, and failed outright when Windows held the file | Medium | Flush before rename; retry a busy rename three times; temp file removed on failure | `bundleFs.test.ts` |
| 18 | A `.cdh` that failed to save said nothing | Medium | The window is told once; changes are kept; ComboDeck retries | — |
| 19 | A `.cdh` could unpack to any size, and entry names could name a drive or stream | Medium | At most 10,000 entries, 1 GB each, 2 GB in all; `:` and control characters refused | `portable.test.ts` |
| 20 | Deeply nested deck files could overflow the stack in validation and rendering | Low | Deck files nested more than 256 levels are refused | `bundle.test.ts` |
| 21 | `.cdh` working copies were keyed by the lowercased path on Linux too | Low | Lowercased only where paths ignore case | — |
| 22 | History stores were named without the extension (`talk.cdh` and `talk.combodeck` shared one) | Low | Named with the extension; an old store is still found | — |
| 23 | The API added an exit handler at every start; a discovery file left by a crash kept its mode | Low | One handler; `chmod 0600` after writing | — |

### Documented, not changed (Low)

- **The local API's `human` flag.** A client holding the token can mark commands as the user's.
  The token is the boundary: anything that can read it can also edit the deck's files directly.
- **The MCP files backend and the CLI** have no Trusted Folders list: they run as the user, on a
  deck the user names. SECURITY.md says to look at what a stranger's deck points to first.
- **AI consent is keyed by the deck's path.** A different deck saved over the same path inherits
  it. Overwriting a deck is a deliberate act; the AI notice shows whenever AI is on.
- **`picture:fetch` can reach the local network** when a dragged web picture names such an
  address. It fetches only http(s) and keeps only image bytes.
- **Symbolic links in folder decks** are followed. A folder deck is something the user built or
  unpacked; `.cdh` files cannot contain links.
- **The Codex CLI's token on its command line** is visible to other processes of the same user,
  who could read its config file anyway.
- **A fresh assistant session** may receive typed text before it is ready; the text is the user's
  own prompt.
- **`deck:create` and `picture:import` take paths from the page.** The page is ComboDeck's own
  code (CSP `script-src 'self'`, sender checks), and the paths come from the user's dialogs and
  drops.
- **MiKTeX ignores `openin_any`.** With MiKTeX, a deck's LaTeX can read the user's files and show
  them on a slide (it cannot run programs). SECURITY.md recommends TeX Live for untrusted decks.

## Performance

Measured with `pnpm perf` (decision 0033) on the built app.

*To be completed at the end of the review: baseline, clean re-measure, profile and changes.*
