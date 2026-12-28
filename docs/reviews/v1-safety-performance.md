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

### The installed app (decision 0052)

The installers set Electron's fuses: `NODE_OPTIONS` and `--inspect` are ignored, the app loads
only from its archive, and on Windows the archive must match the hash compiled into the program.
`runAsNode` stays on, since the AI features run the bundled CLI with the app's executable; anyone
who can set that variable for the app can already run programs as the user. Developer tools open
only from the sources. The installers are unsigned; each release lists SHA-256 checksums.

## Performance

Measured with `pnpm perf` (decision 0033) on the built app, on this development machine, with
nothing else running. Times end after two drawn frames, so 33 ms is the next frame at 60 Hz.

**What looked like regressions.** The first baseline, taken while the security reviewers were
starting, showed opening at 1.67 s and a 72–86 MB heap against decision 0033's 0.95 s and 29 MB.

- *Heap:* `perf` read the heap without a garbage collection, so it counted what the timed steps
  had left for the collector. It now collects first (Chrome DevTools `HeapProfiler`): the
  100-slide deck keeps **22.4 MB** alive, less than in decision 0033.
- *Opening* now includes the loading page (decision 0047), whose fade takes 0.25 s by design, and
  the features added since (citations, AI, review). A profile split the 1.65 s into Electron
  starting the window (0.49 s), loading and compiling the 7.1 MB renderer script (about 0.5 s), a
  first render of an empty editor, the deck's files read twice and parsed twice in main (0.16 s
  round trip), the theme (0.08 s) and drawing the deck (0.25 s).

**Changes.**

1. *The deck is asked for at once.* The tiny entry script asks main for the deck before the app's
   script loads, so main reads the files during the load; the editor's first render is the deck
   (no empty editor drawn first); snapshot tidying runs after main has answered instead of reading
   and parsing the whole deck again first.
2. *Less script to load.* The terminal (xterm, for the AI Terminal tab) and the font reader
   (opentype.js, for Create Outlines) load on first use: the startup script went from 7.10 MB to
   6.21 MB. citeproc (about 1 MB) stays, since core calls it synchronously.
3. *Less work per edit.* The color picker listed the deck's colors (a walk of every object) on
   every render of every color button; now only while its menu is open. Equation numbering reads
   only the objects that changed (labelled rows cached per object, as decision 0033 does for
   other caches).

| | Baseline | After | 6 slides |
|---|---|---|---|
| Open the deck (launch to editable canvas) | 1654 ms | 1537 ms | 1439 ms |
| Next slide, Alt+Right (median) | 50 ms | 50 ms | 33 ms |
| Jump to a far slide (median) | 58 ms | 52 ms | 33 ms |
| Move an object (median) | 33 ms | 33 ms | 33 ms |
| Drag, per pointer move | 34.6 ms | 30.1 ms | 17.4 ms |
| Type a character | 22.7 ms | 18.9 ms | 11.9 ms |
| Start the slide show | 133 ms | 132 ms | 105 ms |
| JavaScript heap, after a collection | 22.8 MB | 22.4 MB | 18.6 MB |

Of the remaining opening time, about 0.75 s is fixed: Electron's start and the loading page's
fade. Editing a 100-slide deck stays within two frames.

**Left for later** (`notes/FUTURE.md`): thumbnails still compare their slide's numbering and
equations on every change (about 1.5 ms per edit per 100 slides), and slide numbers, sections and
block numbers are recomputed per deck state; caching them by the deck's structure, and loading
citeproc on demand, would take a few more milliseconds off each edit and about 1 MB off startup.

## Second round (after the fixes and the installers)

The same day, three fresh reviewers read everything changed since `1b4b437` (the fixes above and
the installers, decision 0052): the file-access boundary, packaging and processes, and parsing of
untrusted decks. Each finding was checked against the code (the LuaLaTeX one by running it) before
it was fixed.

| # | Finding | Severity | Fix | Test |
|---|---|---|---|---|
| 24 | Watchers and Show File touched a deck's path before the gate; on Windows a `\\server\share` path sends the user's sign-in hash to that server on open | High (Windows) | Every watcher asks `mayRead` first; `\\?\` and `\\.\` paths refused outright | core `readGate` |
| 25 | A refused preamble or bibliography still put its folder on TeX's search path, so a box could `\input` files from it | Medium | `loadProject` lists only files the gate allows | core `readGate` |
| 26 | A deck's project could choose LuaLaTeX, whose Lua reads any file whatever `openin_any` says | Medium | LuaLaTeX only for decks in a trusted folder; always `--nosocket` | e2e `m73` |
| 27 | Pasted objects named pictures by path and were read without the gate | Medium | Picture reads go through the gate | — |
| 28 | Housekeeping could delete a crashed deck's unsaved changes, even while the Recover question was open | Medium | Copies with unsaved changes are kept; `owner` written before the question | e2e `m74` |
| 29 | On Linux, housekeeping deleted any `combodeck-*` folder in the shared `/tmp`, so another user could swap a link into one | Medium (shared machines) | Only folders this user owns, mode 0700 | e2e `m74` (Linux) |
| 30 | One-click Trust Folder could offer `.ssh`, Documents, AppData or `/etc`; it was worked out again at the click | Low | Narrower suggestions, full path shown, the shown folder checked | e2e `m73` |
| 31 | A file the user picked was trusted for every deck | Low | Trusted for the deck it was picked for | — |
| 32 | Deck text typed into the assistant could attach a file with `@path`; invisible bidi characters passed | Low–Medium | `@` at a word's start becomes `＠`; zero-width and bidi characters dropped | core `review` |
| 33 | A small `.cdh` holding a huge JSON file could exhaust the memory and end the app | Low–Medium | JSON files over 64 MB refused, in `.cdh` and folder decks | core `portable` |
| 34 | Citing `constructor` or a malformed bibliography snapshot broke rendering | Low | `bibEntry` looks up own, well-formed entries only | core `readGate` |
| 35 | Revert on someone else's change card could delete a file of the user's by its hash | Low | Reverted new files go to the trash | — |
| 36 | `APPIMAGE` from another program was trusted for New and Open; a failed start crashed main | Low | Used only when this process runs from the AppImage; error reported | — |
| 37 | A failed data-folder move started with empty settings for good | Low | Old folder used for that run, move retried | — |
| 38 | Release actions pinned by tag; checkout left its token | Low | Pinned by commit, `persist-credentials: false` | — |
| 39 | The installer let the user pick a folder other users may write to | Low | The install folder is always the user's own | — |

Found sound in the second round: the fuses, the MCP server's script path, argument handling for
double-clicked decks, `.cdh` unpacking (fflate allocates no more than the checked size), JSON
nesting, the renderer's HTML sinks and CSP, the protocol handler, the startup change, and the
IPC sender checks.

**Performance, measured again** on the build with the installers, before this round's fixes, which add only
path checks (`pnpm perf`, 100 slides, two runs):

| | After the review | Now (run 1, run 2) |
|---|---|---|
| Open the deck | 1537 ms | 1460 ms, 1336 ms |
| Next slide, Alt+Right (median) | 50 ms | 50 ms, 50 ms |
| Jump to a far slide (median) | 52 ms | 55 ms, 53 ms |
| Drag, per pointer move | 30.1 ms | 30.7 ms, 30.5 ms |
| Type a character | 18.9 ms | 19.0 ms, 19.1 ms |
| Start the slide show | 132 ms | 91 ms, 102 ms |
| JavaScript heap, after a collection | 22.4 MB | 22.5 MB, 22.5 MB |

Nothing got slower; opening varies by about 0.1 s between runs. Starting the app on the demo deck
until it is drawn (median of five, `COMBODECK_SMOKE`): the installed app 1846 ms, the source build
(`pnpm start`) 1839 ms, the Windows launcher of decision 0036 1942 ms (its check for a stale build
and a second Electron start).
