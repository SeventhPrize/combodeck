# 0055 — Guides for AI agents

## Context

An AI agent works on a deck through the MCP server (`combodeck mcp`), the CLI or the deck's files.
Until now, everything it was told about ComboDeck was the MCP server's instructions, a few hundred
words in `packages/cli/src/mcp.ts`. The human user guides (decision 0054) explain the app's buttons
and menus, which an agent does not use. The user asked for separate guides for agents that work
with any model, so files that only one vendor's tools read (such as `CLAUDE.md` or Claude skills)
do not fit.

## Options

For how an agent receives the guides:

1. **Everything in the MCP instructions.** Every agent gets all of it on every connection, so about
   15,000 words of context would be spent before the first question.
2. **Short instructions on connect, plus topic guides on demand.** The instructions carry the rules
   every task needs and list the topics. An agent fetches a topic with the MCP tool `read_guide`,
   or with `combodeck guide <topic>` when it works without MCP. Chosen.

For how the bundled CLI gets the texts: the CLI inside the installed app is one bundled file and has
no `docs/` folder (decision 0052). Reading the files at run time would therefore fail there.
`scripts/aiGuides.mjs` writes the guides into `packages/cli/src/aiGuides.ts`, and a CLI test fails
while that module differs from `docs/ai/`.

## Choice

- Seven files in `docs/ai/`:
  - `instructions.md` is sent on connect. It replaces the old instructions and keeps every rule
    they had.
  - `deck`, `text`, `equations`, `figures`, `design` and `recipes` are the topic guides.
- Each recipe in `recipes.md` is a complete `apply_commands` script in a fenced `json` block. A CLI
  test applies each one to a new deck and runs `check` on it.
- The user asked that the guides be written in the agents' natural voice rather than the house
  style of the human guides. Two fresh-context agents each wrote half of the guides. Each then
  reviewed the other's half, ran its examples with the CLI, and settled the facts its partner had
  marked as unconfirmed. A third agent, given only the guides and a scratch deck, did typical tasks
  to test them by use.

Two bugs found while checking the guides were fixed in code rather than documented:

- **Fitted text in pictures.** The editor stores each fitted box's text scale (`fontScale`, decision
  0020), but it measures only the slide on its canvas. A slide that an agent wrote kept a stale
  scale, so exports, `get_slide` pictures and the slide show drew overfull layout boxes with text
  running off the slide. The export page and the slide show now fit the text themselves
  (`text/fitText.ts`), in the page only, without changing the deck.
- **Numbered full-LaTeX equations.** A label becomes `\tag{n}` (decision 0021), and amsmath does not
  allow `\tag` in the box a full-LaTeX equation is set in, so every numbered full-LaTeX equation
  failed and showed with MathJax. The full-LaTeX source now leaves out a single number
  (`splitTag`), and the number is drawn at the right edge beside the render. An equation with a
  number on each of several rows still shows with MathJax, because `align` and `gather` cannot be
  set in a box.

The test by use also found that the Title, Text and Sidebar layout (decision 0053) ran its sidebar
and text box to 20 pt above the bottom edge, over a footer's slide number. With the user's
agreement, both now end at the bottom margin of the other layouts (y 492 on a 540 pt slide).
Slides made earlier keep their boxes.

## Consequences

- After editing a guide, run `node scripts/aiGuides.mjs`; the CLI tests say when it was forgotten.
- A recipe that stops applying (for example after a command's arguments change) fails a test.
- `check` still cannot measure text, so it does not report a heavily shrunk box. The guides tell
  agents to look at the slide picture instead.
