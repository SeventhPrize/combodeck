# 0012 — Slide inheritance: build steps and masters in one mechanism (M7)

**Status:** accepted · 2026-12-25

## Context

SCOPE asks for parent/child slides: a child shows everything its parent shows plus its own
objects, can hide some inherited objects, and steps through in the show like Beamer overlays. The
same mechanism should cover PowerPoint's slide masters and layouts (header, footer, slide number,
title placeholders) without a second concept. The file must stay easy to read and edit by hand and
by an LLM.

## Options

1. **Separate masters and layouts** (PowerPoint): a master section in `deck.json`, layouts under it,
   slides naming a layout, and a different build mechanism (animations). Familiar but three
   concepts, and an LLM must learn all of them.
2. **Inheritance only** (chosen): every slide may name a `parent`. A *hidden* slide is not presented
   or exported, which is all a master is. A child of a visible slide is a build step.
3. **Copy on create** (Beamer's `\pause` expanded at authoring time): no live link, so a fix on the
   first step does not reach the others.

How a child shows inherited objects:

- (a) Copy them into the child file. Easy to render, but the link is lost.
- (b) Resolve them when drawing (chosen): the child file holds only its own objects and a `hide`
  list of inherited ids.

## Choice

**Option 2 with (b).**

- Slide file fields: `parent` (slide id), `hidden` (bool), `hide` (ids of inherited objects not
  shown). Hiding is passed on: a grandchild does not see what its parent hid.
- Inherited objects are drawn beneath the slide's own, root ancestor first, and are **locked** in
  the editor (not selectable). Smart guides still snap to them.
- A text box may have a `placeholder` prompt, shown only in the editor while the box is empty.
  Clicking an inherited placeholder **fills** it: the slide gets its own copy (fresh id, no
  `placeholder`) and hides the inherited one (`slide.fillPlaceholder`). Trade-off: moving the
  placeholder on the master later does not move filled copies. PowerPoint has the same behaviour for
  edited placeholders, and it keeps every slide file self-explanatory.
- Rich text gains an inline `field` node (`attrs.kind`: `slideNumber`, `slideCount`, `title`).
- **Numbering counts frames:** a visible slide whose parent is visible is a build step and shares the
  parent's number; other visible slides start a new frame. Hidden slides get the number of the frame
  before them (so a master previewed alone looks plausible).
- **Show and export** use the visible slides, each flattened with what it inherits. A *handout*
  (PDF) keeps only the last build step of each frame: visible slides that no later visible slide
  names as parent.
- **New Slide** keeps the master: its parent is the nearest hidden slide among the current slide and
  its ancestors. **New Child Slide** (Ctrl+Shift+M) adds a build step.
- **Deleting a parent keeps the look of its children**: each child gets copies of the objects it
  showed from the deleted slide and is reparented to the deleted slide's parent. **Detach** does the
  same for one slide (`slide.setParent` with `flatten`).
- A missing or looping parent is a bundle error; a stale `hide` id is a `combodeck check` warning.

## Consequences

- One concept serves builds, masters and layouts; an LLM editing the files only needs `parent`,
  `hidden`, `hide` and `placeholder`.
- Renderers need the whole deck to draw a slide (`SlideContent` takes `deck`). Exports send the
  whole deck plus a list of slide ids to print.
- No per-object animation. A build step is a whole slide, which is also what a PDF handout needs.
