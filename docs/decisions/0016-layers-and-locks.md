# 0016 — Layers and locks (M11)

**Status:** accepted · 2026-12-25

## Context

SCOPE §6.6 asks for a layers panel per slide (rename, reorder, show/hide, lock) and for edit locks:
an object locked against moving, or marked *human-owned* so scripts and agents may not change it
(§6.11: honoured by the SDK and MCP). With agents editing decks (M12), the user needs a way to
protect hand-tuned work, such as a figure they placed to the point, from an agent's "cleanup".

## Options and choices

**Layers: real layer objects, or a view of the z-order.** Illustrator has layers that contain
objects; PowerPoint's selection pane is just the slide's z-order. A second container level would
complicate the file format and every command that walks objects, for little gain on a slide.
**Chosen: the panel is a view of the slide's objects** (front first, groups expandable, inherited
objects listed read-only below). Reordering is `object.reorder`; renaming sets `name`.

**Where the flags live.** **On the object** (`hidden`, `locked`, `owner`), so they travel with copy
and paste, duplicate and child slides, and an LLM reading a slide file sees them. They are optional
and left out when off, so existing files do not change.

- `hidden`: drawn nowhere (editor, show, PDF/PNG export). PowerPoint's selection pane hides from
  the show as well, and a "hidden but exported" state would be a trap.
- `locked`: a canvas concern. Clicks pass through to what is underneath; marquee and select-all
  skip it; selected from the panel it gets an outline but no handles, and drags and arrow keys
  leave it. Commands still apply to it (the panel's fields, scripts), so a locked object can be
  repositioned deliberately.
- `owner: "human"`: an agent concern. Enforced **in core**, not in each client: `CommandRegistry.run`
  takes `{ actor: 'agent' }`; after the command (and its derivations) it compares every
  human-owned object, including one inside a human-owned group, with the result. If one changed, moved
  to another slide or disappeared, the command fails and nothing changes. Comparing results rather
  than listing "forbidden commands" covers every present and future command, including deleting the
  slide or moving a group that contains the object. Exception: a connector's cached route may follow
  the shapes it joins. Grouping a human-owned object leaves it unchanged and is allowed; moving that
  group then is refused.

**Who is an agent.** The app's own UI is the user. `combodeck apply` runs scripts as an agent (the
common case is a script or an LLM writing them); `--human` runs one as the user. The local API and
MCP server (M12) will run as agents. Session undo is unaffected.

**Not covered.** Editing the JSON files directly bypasses every check (the file is the API). The
app takes such edits as external changes. Agents are expected to go through commands; `check` may
later warn about human-owned objects that changed on disk.
