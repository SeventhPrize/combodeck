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
