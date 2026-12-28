# ComboDeck

A Linux-first slide editor for academic talks: PowerPoint's familiar layout and Word-like text,
introductory Illustrator's precision, native TeX math, and **live objects** — figures, tables and
LaTeX snippets bound to files that update as your experiments run. Clean hooks (a plain-text deck
format, a Python SDK and an MCP server) let scripts and LLMs build figures and whole slides.

> **Status:** planning and early prototyping. Nothing is usable yet.

## Documents

- [Scope](notes/SCOPE.md) — design philosophy, requirements and priorities, live-object specs.
- [Plan](notes/PLAN.md) — architecture, stack, milestones and testing.

## Stack (planned)

TypeScript · Electron · React · TipTap (ProseMirror) · MathJax · SVG canvas · optional TeX Live
for full-LaTeX objects · Python SDK.

## License

ComboDeck is released under the [Apache License 2.0](LICENSE). Anyone who redistributes it, changed
or not, must pass on the attribution in [NOTICE](NOTICE). The packages, fonts and styles ComboDeck
uses are listed with their licenses in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Versions up to and including commit `0ba8787` (28 December 2026) were released under the MIT
License, and copies taken from them keep those terms.

## AI integration: no responsibility

ComboDeck can connect to AI assistants: through its MCP server, local API and Python SDK, and
through the AI features in the app (see the [user guide](docs/user-guide.md#ai-features)). An AI assistant is a separate program
that you choose, install and run under its own terms; ComboDeck does not supply, control or check
it.

ComboDeck's authors and contributors accept no responsibility and no liability for any loss or
damage arising from AI integration, including:

- changes or deletions an AI assistant makes to decks, slides or other files;
- content that an AI assistant reads and sends to its provider;
- costs or usage charged by an AI provider;
- commands an AI assistant runs, and requests answered by Auto-submit Prompts;
- the accuracy of anything an AI assistant writes, draws or reports.

You use AI integration at your own risk. Keep backups, review every change, and do not turn on AI
features for material you may not share with an AI provider. This statement repeats, and does not
replace or narrow, the disclaimer of warranty and limitation of liability in sections 7 and 8 of
the [Apache License 2.0](LICENSE).
