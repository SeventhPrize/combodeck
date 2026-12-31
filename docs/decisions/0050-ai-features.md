# 0050 · Review tab, tracked changes and AI features (design plan)

Status: **built, not yet released** (designed with the user in chat, 2026-12-28; built the same
day, then revised after the user's hands-on review). The local API starts only with AI features on
(`COMBODECK_API=1` for tests); Gemini CLI is not wired to the MCP server yet (a note says so in the
Terminal tab). The review changed these parts of the plan:

- **AI activity** (second review): one AI color, the purple of AI replies. The Terminal tab is
  purple while the assistant's output keeps coming (not the echo of typing), the Comments tab is
  purple, with its count, while AI replies, comments or cards wait unseen, and both pulse when
  the assistant goes quiet. Each AI item that lands shows a notice naming the slide ("AI assistant
  replied on slide 7. Open the Comments tab for details.").
- **Resolve** (second review): `comment.resolve` grays a comment out and moves it to Resolved, as a
  record of what was dealt with; AI assistants may resolve too (`resolve_comment`).
- **Direct edits in History** (third review): with AI Edits set to Directly there is no card, so
  each burst of an assistant's direct edits (ended by 5 s without an edit while it is quiet) is
  written to History as **Applied directly**, with Compare and Revert. Only deck edits: no file
  snapshot is taken in this mode.
- **Colors** (third review): the review follows the brand palette of decision 0042. Comments are
  chalk yellow; what is selected (a comment's area, its marker ring, its card) is the accent green;
  AI assistants' work is purple, including the edge of an AI change card and its outline on the
  slide, while your own change cards and outlines are the accent. The colors are CSS tokens
  (`--ai`, `--chalk` and their variants) beside `--accent` and `--brand`.
- **Connections:** the "Allow outside programs to connect" setting is gone. While AI features are
  on, the discovery file is written, so any AI assistant on the computer can connect (the user wants
  to work with an assistant in the Terminal tab and one elsewhere at once). The turn-on dialog says
  so, and adds that turning AI off does not stop an assistant that already has file access.
- **AI Edits** (a ribbon dropdown): As Change Cards (default), Directly, or Suggest Only, enforced by
  the API, not left to the assistant. A card opens at `begin_change` (new MCP tool, snapshots the
  files) or at an assistant's first edit; `finish_change` closes it.
- **History** is no longer tied to AI: it records every kept or reverted change, yours too, with its
  own setting (default on). Your own edits never change files in the folder, so they need no file
  copies. Records are small and capped (below).
- **Smaller change sets:** an edited slide stores only the objects and fields that changed plus the
  object ids before and after; Revert rebuilds the rest from the slide as it is now. History records
  are gzipped, stored once per content, listed in an append-only `index.jsonl`, and the store drops
  unneeded files, then the oldest records past 100 MB. A walk skips files whose size and modified
  time are unchanged; a snapshot copies at most 64 MB of new content.
- **Ribbon:** Check Deck (the CLI and MCP check stay) and New Change were dropped; Auto-submit
  Prompts moved into AI Settings; the AI group reads "Ask AI About" Slide, Selection, Comment, with
  Turn On AI Features, AI Edits and AI Settings stacked beside it.
- **Comments:** editing a comment can move or resize its area on the slide.

Milestones
M32–M36 in `notes/PLAN.md`. Before building any ribbon or panel change, show the layout in chat and
wait for the go-ahead, as for every ribbon change.

## Context

ComboDeck already has the plumbing for agents (decision 0017): a local API to the running app and an
MCP server (`combodeck mcp`) with `list_slides`, `get_slide` (structure and rendered picture),
`apply_commands`, `refresh_live`, `get_selection` and `check`. Objects can be locked as human-owned,
which agents may not edit. What is missing is the way in: a person looking at a slide should be able
to point at it, ask a question, and review what an AI assistant changed.

Use cases that drive the design:

- improve a figure the user is unhappy with (for example the logo build script);
- check whether a data figure is correct (read the data, the script and the picture);
- build a whole figure, kept as a script and a live object so it stays reproducible;
- pull a figure or table out of a paper (a PDF in the deck's folder).

Constraints from the user:

- Work with any terminal AI assistant that speaks MCP, but optimize for Claude Code.
- No installs, no downloads, no install links, no sign-in handling, no searching for credentials or
  API keys. If the assistant is missing, show an error and stop.
- As small a footprint as possible outside the deck's folder.
- AI features off by default, turned on per deck with a disclosure.
- The UI says "AI" (clearer for people who do not know LLMs); "LLM" appears only in the docs.

## Options considered

- **A built-in chat that calls a model API directly.** Needs a pay-per-use developer account and
  rebuilds what Claude Code already does (agent loop, file editing, permissions, PDF and web
  reading). Rejected.
- **Background (one-shot) runs of the assistant with answers parsed into Comments.** Friendlier, and
  it could report "not signed in", but needs an adapter per assistant and a permission bridge.
  Rejected for now: MCP gives the same results without it (below).
- **The assistant running in a terminal inside ComboDeck, connected through MCP. Chosen.** It uses
  the sign-in the user already has, works with any MCP-capable assistant, and its results still
  reach Comments because the assistant writes them through ComboDeck's MCP tools.

## Choice

### 1. Review ribbon tab

Groups (layout to be confirmed in chat before building):

- **Comments:** New Comment, Previous Comment, Next Comment, Show Comments.
- **Ask AI:** Ask AI about Slide, Ask AI about Selection, Ask AI about Comment, Auto-submit Prompts
  (toggle).
- **Changes:** Track Changes (toggle), New Change, Keep, Revert, Compare, Previous Change, Next
  Change, Keep All, Revert All, History.
- **AI:** Turn On AI Features / Turn Off AI Features.
- **Check Deck** (the existing `check` lint) moves here.

While AI features are off, every AI control is greyed out with the tooltip "Turn on AI features to
use this button." Comments and Track Changes work without AI.

### 2. Comments

- **New Comment** acts by gesture: with objects selected it pins the comment to them; a click on the
  slide makes a point comment; a drag makes a **rectangle comment**, a dashed box shown in the
  editor only. Rectangle comments replace the earlier "attention region" idea: familiar from
  Acrobat's area comments, no new term to learn.
- Threads are shown in a new **Comments** tab in the right panel; markers show on the slide.
- Comments never appear in the slide show or in any export.
- SCOPE.md listed comments as a non-goal because of collaboration; these are notes to oneself, to
  the AI assistant and to co-authors reading the deck file, which the user wants.

### 3. Change sets: Track Changes, Keep, Revert, Compare

A **change set** is a group of edits, not each keystroke (unlike Word's Track Changes).

- From the AI assistant: one change set per Ask (see §7).
- From the user: with **Track Changes** on, edits gather into a change set until **New Change**
  starts the next one or tracking is turned off. Edits with tracking off are ordinary undo history.
- Each change set shows as a change comment pinned to the objects it touched, with its summary.
- **Keep** accepts it and closes it. **Revert** applies the inverse of its Immer patches, even after
  later edits; if a later edit changed the same properties, ComboDeck warns and offers to revert
  anyway or cancel. **Compare** shows the slide as it was before (editing is paused while
  comparing). Useful for A/B design as well as for review.
- **Storage (proposed, confirm when building):** open change sets and comments live in the deck, so
  a co-author sees pending review items. Once kept or reverted, a change set leaves the deck; its
  record moves to the history store (§8) if history is on. Sharing a deck never shares its history.

### 4. Turning AI features on, per deck

Off for every deck by default. **Turn On AI Features** opens:

> **Turn on AI features for this deck?**
> AI features and connections are off for this slide deck. If you turn them on, your AI assistant
> can read and edit this deck and the files in its folder, and its provider may receive that
> content. You can turn AI features off again in the Review tab. Use caution.
>
> *ComboDeck accepts no responsibility for any loss or damage caused by AI features or AI
> assistants. See the user guide.*
> [Turn On] [Cancel]

- Consent is per deck and remembered in ComboDeck's own settings, keyed by the deck's path, never in
  the deck file: a co-author who opens the deck starts with AI off.
- **The local API follows the switch** (this changes decision 0017, where it is on by default):
  - AI off: no local API and no token file in `~/.combodeck/instances/`. Nothing outside ComboDeck
    can reach the deck. Scripts still work on saved decks through the CLI.
  - AI on: the terminal's assistant gets the port and token through `COMBODECK_` environment
    variables, so no file is needed. The token file is written only when the setting **Allow
    outside programs to connect** is on (off by default), for the Python SDK in live mode or an
    assistant started outside ComboDeck.
  - Tests that use the API (m12) turn it on explicitly.

### 5. Terminal tab and the AI assistant setting

- A **Terminal** tab in the right panel after Properties, Layers and Comments, hidden while AI
  features are off. Familiar from VS Code. The right panel becomes resizable so the terminal can
  be widened (terminal assistants want about 80 columns). No bottom docking for now.
- The session runs in the main process (`node-pty`, ComboDeck's first native package, also used by
  VS Code's terminal); the tab only displays it, so switching tabs does not interrupt it. One session
  per deck window; it ends when the window closes (the close prompt mentions a running assistant).
- Working folder: the deck's home folder (`deckHome`).
- Setting **AI assistant**: presets for Claude Code (`claude`), Codex CLI (`codex`), Gemini CLI
  (`gemini`) and a custom command. Each preset is a command line plus how to pass the MCP connection
  (Claude Code takes `--mcp-config` on the command line; check each tool's options when building).
  Prefer command-line flags; if a tool only reads a config file, use one in the deck folder or a
  temporary file deleted on exit. Never edit a tool's global configuration.
- The environment is passed through untouched; ComboDeck adds only its `COMBODECK_` variables.
- **Errors:** if the command cannot start, a sentence naming the assistant and the command it
  looked for, and pointing to AI Settings, with no install link. Everything
  after that is the assistant's own business: if it is not signed in, it shows its own sign-in in
  the terminal. ComboDeck never starts a sign-in, reads credentials or looks for API keys.

### 6. Ask AI

Three buttons on purpose: they send different, deliberately small context (tokens and context
bloat matter), so they do not collapse into one auto-detecting button.

| Button | The prompt names | The assistant can fetch |
|---|---|---|
| Ask AI about Slide | the slide | the whole slide's structure and picture |
| Ask AI about Selection | the slide and the selected object ids | those objects; the full slide with them outlined; a sharp crop |
| Ask AI about Comment | the comment | its thread and anchor (objects, point or rectangle); the full slide with the anchor outlined; a sharp crop |

Flow:

1. The user types the question; ComboDeck creates a comment holding it (for Slide and Selection) or
   adds it to the thread (for Comment).
2. The Terminal tab opens; if no session runs, the preset starts (§5).
3. ComboDeck pastes the prompt, for example: "ComboDeck comment 12 on slide 4, about objects fig-3
   and label-7: Is this plot's y-axis correct? Reply with reply_to_comment on comment 12. Change the
   slide only if the question asks for a change, and call finish_change with a summary when done."
4. **Auto-submit Prompts** (toggle, off by default) decides whether ComboDeck also presses Enter.
   Notices:
   - Off: "Press Enter in the Terminal tab to send the prompt to the AI assistant. To send prompts
     automatically, turn on Auto-submit Prompts."
   - On: "The prompt was sent to the AI assistant. To check prompts before they are sent, turn off
     Auto-submit Prompts."
   - Tooltip, and a one-time confirmation when it is first turned on: "Auto-submit presses Enter in
     the Terminal tab. If your AI assistant is showing a question or permission request in the
     Terminal tab at that moment, the Enter may answer it by accident. Use with caution."
   - Later refinement for Claude Code: its hooks can tell ComboDeck when it waits for permission, so
     ComboDeck can hold the prompt until that is answered.

Setting **Slide pictures for the AI assistant**: Full slide with outline (default; the crop on
request), Cropped only (fewest tokens), Both up front. It changes the prompt's hint; MCP only sends a
picture when the assistant asks for it. A full slide costs very roughly 1,500 image tokens for
Claude.

### 7. MCP additions

- `get_slide` gains a `region` (crop) and an `outline` (draw the selection or comment anchor on the
  picture only).
- Comment tools: `list_comments`, `get_comment`, `reply_to_comment`.
- `finish_change(summary)`: closes the assistant's change set and posts it as an **AI comment**. If
  the assistant never calls it, the change set closes at the next Ask with "AI changes (no summary
  given)".
- All edits still go through commands, so they are undoable and respect human-owned locks.
- The server's instructions (read by every MCP client) explain comments, change sets and that the
  history folder is to be ignored. A deck folder may also carry `AGENTS.md` or `CLAUDE.md`.

### 8. AI comments, file snapshots and History

- An **AI comment** is a change comment (§3) from the assistant: summary, the deck edits and the
  files it changed, with Keep, Revert, Compare and Reply (Reply pastes a follow-up into the
  terminal).
- **File snapshots:** at each Ask, ComboDeck copies the files in the deck's folder (under a size
  limit, about 1 MB; skipping `.git` and the history folder) into `.combodeck-history/<deck file name>/` (with its extension since the v1 review)
  inside that folder, stored once per distinct content. A folder watcher notes which files change
  during the turn. Revert restores them; Compare shows old and new figures and a text diff for
  scripts.
- **Attribution:** deck edits made through MCP are certainly the assistant's. File changes are only
  "made during the assistant's turn": the watcher cannot tell them from the user's own edits made at
  the same time.
- **History** (Review ribbon) lists change sets newest first, like a CAD history: time, who (AI
  assistant or you), summary, slides and files changed, with Compare, Revert and Open File. It holds
  the on/off toggle (default on while AI features are on), Clear History (with a confirmation), the
  space used, and this explanation: "Before each AI request, ComboDeck saves a copy of the files in
  the deck's folder to a hidden folder named .combodeck-history. Use it to compare or revert the AI
  assistant's changes and to review what it did. Turning this off stops new copies; the existing
  history stays until you clear it."
- The history folder lives beside the deck, never inside the `.cdh` file, and is a natural
  `.gitignore` entry.

### 9. Footprint

- ComboDeck's settings file: the chosen preset, the decks with AI on, the toggles.
- The deck's folder: comments and open change sets (in the deck), the history folder, any file the
  assistant writes, and a temporary MCP config file only if a tool needs one.
- Outside both: only the assistant tool's own history and sign-in (for Claude Code, `~/.claude`),
  which is the tool's footprint, the same as using it on its own. With AI off, ComboDeck no longer
  writes `~/.combodeck/instances/`.

### 10. Docs and disclosure

- The user guide says that AI features send what the assistant reads to its provider, which matters
  for unpublished research and co-authors' material.
- **No responsibility, stated explicitly.** Apache-2.0 (decision 0048) already disclaims warranty
  and liability for all of ComboDeck, but the user wants it said plainly for AI. The statement is in
  the README ("AI integration: no responsibility"), and the same text goes in the user guide's AI
  section. A one-line version sits under the turn-on dialog (§4). It covers changes or deletions an
  assistant makes, content sent to its provider, provider charges, commands the assistant runs,
  requests answered by Auto-submit Prompts, and the accuracy of what the assistant produces. It
  repeats the licence's sections 7 and 8 and must never be worded so that it narrows them.
- With no data sent by ComboDeck itself, no credentials handled, everything off by default and the
  auto-submit warning, that is the responsible pattern. If ComboDeck is ever sold or offered as a
  service, ask a lawyer.

## Order of work

1. **M32 · Comments and the Review tab** (no AI).
2. **M33 · Change sets:** Track Changes, Keep, Revert, Compare.
3. **M34 · AI switch and Terminal tab:** per-deck consent, the local API following it, the AI
   assistant setting and presets, `node-pty`.
4. **M35 · Ask AI:** the three buttons, prompts, Auto-submit Prompts, the picture setting, the MCP
   additions.
5. **M36 · AI comments, file snapshots and History.**

## To check when building

- Each preset's exact way to pass an MCP server on the command line.
- `node-pty` with Electron 45 on Windows and Linux; THIRD_PARTY_NOTICES.md entry.
- Whether the assistant makers' terms allow an app to start their tool in a terminal for the user
  (it is the user's own tool and sign-in, which should be fine; confirm before release).
- Image token cost of a full slide and a crop with the current Claude models.
