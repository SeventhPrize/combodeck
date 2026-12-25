# 0017 — Agent integration (M12)

**Status:** accepted · 2026-12-25

## Context

SCOPE §6.11 and PLAN M12: scripts and LLM agents should build and fix slides as easily as the user
does. That needs (1) a text form an LLM writes without effort, (2) a way to reach the deck while it
is open in the app, (3) an MCP server so Claude can look at a slide and change it, (4) a Python
SDK for experiment pipelines, and (5) checks that catch what agents get wrong. Architecture rule 1
holds throughout: every client sends named commands; only `core` (in the app or the CLI) runs them.

## Markdown in text strings

Wherever a script may give text as a string (a text box's `content`, a shape's `text`, table
cells, `object.update` props), the string is now **Markdown**, parsed by `markdownToDoc` in core.
The dialect is what LLMs write unprompted, limited to what a slide can hold:

- One paragraph per line (a slide is not prose; blank lines are not needed to split paragraphs).
- `#`–`###` headings, `-`/`*`/`+` and `1.` lists, nested by two spaces or a tab per level.
- `**bold**`, `*italic*` / `_italic_`, `~~strike~~`, `` `code` ``, `^sup^`, `~sub~`, links (text kept).
- `$…$` and `$$…$$` math with Pandoc's dollar rule (so `$5 and $10` stays text), `\cite{…}`.
- Pandoc-style attribute spans for what Markdown lacks: `[text]{color=accent1 size=28 font=mono}`,
  and a line-final `{align=center}`.

Plain one-line strings parse exactly as before, so existing scripts keep working. Rejected: full
CommonMark (block quotes, images, HTML have no place in a text box) and a home-made markup.

## `check` lint rules

`lintDeck(deck, theme)` in core, reported by `combodeck check`, the local API and MCP:
`off-slide` (top-level objects past the edge, 1 pt slack), `small-text` (below 12 pt scaled by
$\sqrt{H/540}$ for slide height $H$, so posters need bigger text; references may be 75 % of that),
`mixed-fonts` (more than two families on a slide), `low-contrast` (below 3:1 against the box's fill
or the topmost filled object underneath, else the background), `overflow` (estimated text height
over 1.2 × a fixed box). The estimates are deliberately conservative: a finding should be worth
fixing. Findings are warnings, never errors.

## Local API

The renderer holds the document, so main runs an HTTP server and forwards each request to the
renderer over IPC; the renderer answers from the session (`editor/agentApi.ts`). PNGs are rendered
by main with the same print page as export.

- **Transport:** HTTP/JSON on `127.0.0.1`, a random port (`COMBODECK_API_PORT` to fix it),
  versioned paths `/v1/…`. Rejected: a Unix socket or named pipe (awkward from Python and curl on
  Windows) and WebSocket (requests are one-shot; nothing needs push yet).
- **Security:** a random bearer token per run; the request's `Host` must be the loopback address
  (defeats DNS rebinding); any `Origin` header is refused (no browser page may call it). Port and
  token are in `<state dir>/instances/<pid>.json` (mode 0600; state dir `COMBODECK_STATE_DIR` or
  `~/.combodeck`), removed on exit; clients skip files whose process is gone. `COMBODECK_API=0`
  turns the API off.
- **Edits:** `POST /v1/commands` takes a script and runs it with `DocumentSession.executeScript`:
  all or nothing, **one undo step** (labelled by the request), as an **agent** so human-owned
  objects are refused (decision 0016) unless the body says `"human": true`.
- **Endpoints:** `status`, `deck`, `slides` (outline), `slides/<id>`, `slides/<id>/png?dpi=`,
  `commands` (GET: the list; POST: run), `refresh`, `selection` (GET; POST shows a slide and
  selects objects), `check`.

## MCP server

`combodeck mcp [deck]`: stdio, built on the official TypeScript SDK (`@modelcontextprotocol/sdk`).
Tools: `list_slides`, `get_slide` (JSON plus a PNG rendered exactly as the app draws it, so the
agent sees its result), `apply_commands`, `refresh_live`, `get_selection`, `check`, and
`list_commands` (the command catalogue with JSON Schemas). The server's instructions give the
coordinate system, the Markdown dialect and a working order (outline → slide → apply → look →
check).

Each call resolves its backend afresh: the app's local API when a running window has the deck open
(edits appear live, undoable), else the files through the CLI's own functions. The MCP client is
always an agent: there is no `human` override. Rejected: an MCP server inside the app (the agent's
host launches stdio servers itself, and the file mode must work with the app closed).

## Python SDK

`python/combodeck`: **standard library only** (`urllib`, `json`, `subprocess`), not `httpx` and
generated pydantic models as PLAN first said. The SDK is imported into experiment environments
(conda, clusters) where a dependency is a cost and pinned versions clash; the deck is JSON and plain
dicts serve; generated models would duplicate the Zod schema and churn with it. `combodeck.open()`
uses the app when it has the deck open and the `combodeck` command otherwise (`outline`, `apply`,
`render`, `refresh`, `check`), so no logic is re-implemented. Conveniences (`add_slide`,
`add_text`, `add_picture`, `set_text`, `batch`) only build commands.

## Consequences

- An agent's edit in the open app is one undo step; the user can always take it back.
- Instance discovery is shared code (`core/node/instances.ts`) for the app, CLI and MCP; the Python
  SDK reads the same files and checks liveness over HTTP (never with `os.kill`, which terminates
  processes on Windows).
- Not done: streaming change notifications, authentication beyond the local user, and editing
  while the user types in the same text box (the last writer wins, as with external file edits).
