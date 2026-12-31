# 0054 — Help ▾: example slides as practice copies, and the guide window

## Context

Each user guide is two things: a page to read (`docs/guide/<id>.md`) and a deck of example slides
to try (`guides/<id>/deck.mjs`). Until now the slides opened only from the command line
(`pnpm sandbox guide-<name>`), which a user of the installed app does not have. The user asked for
a button with two lists: Example Slides, which opens a copy of a guide's slides in a new window, so
that the copy is a sandbox separate from the source, and User Guides, which opens a guide's page in
a window of its own.

## Options

1. **A Help group on the View tab.** The View tab is about how this deck is shown; help applies on
   every tab.
2. **Help ▾ in the header**, beside Find ▾ and Present ▾, replacing the Keyboard Shortcuts icon.
   Chosen with the user.

For where a copy of example slides lives:

1. **A temporary folder,** deleted when the copy's window closes. Chosen with the user: practice
   leaves nothing behind, and Save As keeps a copy that is worth keeping.
2. **A numbered copy in a "ComboDeck Examples" folder under Documents.** Nothing is lost, but the
   folder fills up with copies.

For showing a page: Markdown rendered by the main process with `marked` (MIT), served to a window
of its own, rather than the renderer's own Markdown conversion, which covers only slide text (no
headings with anchors, tables, pictures or links between pages).

## Choice

- **Help ▾** holds Example Slides › and User Guides ›, each listing the guides in
  `packages/app/src/shared/guides.ts` (the menu order), then Keyboard Shortcuts (F1) and About
  ComboDeck. In the header the order is Help ▾ (with a question-mark icon), Find ▾, Commands (the
  command palette) and Present ▾. Help comes first so that a new user sees it. Each entry is an app command (`help.example.<id>`, `help.guide.<id>`), so the command
  palette finds them too.
- **Build.** `packages/app/scripts/buildGuides.mjs` builds each guide's slides with the same code as
  the sandbox script (`scripts/deckBuilder.mjs`) and packs them into
  `out/guides/<id>/<title>.cdh`, with any files the slides use beside the deck. It copies the pages
  to `out/guides/docs/`. `pnpm build` rebuilds all of them; `pnpm dev` and `pnpm e2e` rebuild only a
  guide whose sources changed. In development the guide window reads `docs/` itself, so an edited
  page shows on the next open.
- **Practice copy.** Example Slides copies the guide's built folder to a new temporary folder
  (`combodeck-practice-*`) and opens the copy in a new window, as Open does (a second process,
  decision 0034), with `COMBODECK_PRACTICE` naming the folder. That process deletes the folder when
  it quits; housekeeping removes one left by a crash, but not while its window runs. A practice
  copy:
  - shows a bar above the slide, "This is a practice copy. Use Save As to keep it.", with Save As
    and Close buttons;
  - closes without asking, since AutoSave saves into the copy;
  - is not added to Open Recent;
  - refuses to turn on AI features until it is saved elsewhere, because the AI assistant works in
    the deck's folder, which is deleted with the window. The Review and AI guide's slides say to
    save first.
- **Guide window.** One window per ComboDeck window, reused for the next page. Pages are served on
  `combodeck-guide://docs/<path>` from the pages' folder only. Headings get GitHub's anchors, so a
  link such as `files.md#trusted-folders` works in the window and on GitHub alike. A bar
  above each page links to the list of guides (`docs/user-guide.md`) and, for a guide with slides,
  to Open the Example Slides. The window has no preload and a content security policy with no
  scripts. The app's hardening (`hardening.ts`) lets only this window move between guide pages,
  and https links open in the browser.

- **The guides.** Nine, in this order: Getting Started, Text, Equations, Shapes and Drawing,
  Layouts and Themes, Figures, Tables and Code, Presenting, Review and AI, and Files and Sharing.
  Files and Sharing is a page only (`slides: false`): saving, opening and trusting files are
  better read about than practised in a throwaway copy. `docs/user-guide.md` is the list of
  guides that the bar's All Guides link opens.
- **Guide decks** share `guides/guideKit.mjs`: a slide per task on the Title, Text and Sidebar
  layout, examples to click on the left and numbered steps in the sidebar, a cover slide that says
  how to use the guide, and a quick-reference table at the end. A build step (`childPage`) hides
  its parent's sidebar and shows its own, so that its steps read right on the child slide.

## Consequences

- A guide's slides that use files beside the deck (a live figure's data, say) are copied with it,
  but those files sit outside the deck's own folder, so the deck reads them only after the user
  trusts the practice folder (decision 0051). The guides written so far need no such files: the
  Figures guide asks the user to pick a picture or data file of their own, which is then trusted
  for that deck. A later guide that needs side files should keep them inside the deck.
- The pages are written for GitHub and for the guide window at once: relative links and pictures
  only, and no HTML of their own.
