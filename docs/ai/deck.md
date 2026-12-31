# The deck model

This guide covers how a ComboDeck deck is stored and what is in it: files, slides, objects,
groups, slide inheritance, layouts, sections, themes, and the paths that point outside the deck.
Text and math have their own guides (`text`, `equations`); pictures, tables and diagrams are in
`figures`.

## Folder and `.cdh` file

A deck is either a folder named `*.combodeck` or a single `.cdh` file. The `.cdh` is that folder
zipped (first entry a `mimetype` file), and it is what the app saves by default. The format is the
folder:

```
talk.combodeck/
  deck.json            settings and the slide order
  slides/<id>.json     one file per slide; the file name is the slide id
  assets/              pictures copied into the deck
  snapshots/           last good copies of live pictures, LaTeX renders, the theme, project.json
```

Things to know:

- A slide file that is not listed in `deck.json` › `slides` is ignored. If you write files by
  hand, write `slides/<id>.json` first, then add the id to `deck.json`.
- The JSON is pretty-printed and the app picks up edits to the folder within a second, even while
  the deck is open. Commands are still the better route: they validate every change, apply all or
  nothing, enforce the human-owned rule, and keep connectors and derived state in step.
- A `.cdh` cannot be edited in place. Through MCP it is served only by the app that has it open.
  The CLI (`combodeck apply talk.cdh script.json`) unpacks it to a scratch folder and rewrites the
  file afterwards if anything changed. `combodeck unpack` / `combodeck pack` convert between the
  two forms.
- `snapshots/` is maintained by the app and by `combodeck refresh`. Do not write it yourself.
- `.combodeck-history/` beside the deck is the app's history store. Never read or edit it.

## `deck.json`

```json
{
  "format": "combodeck",
  "version": 1,
  "title": "Group meeting",
  "units": "in",
  "slideSize": { "width": 960, "height": 540 },
  "macros": { "R": "\\mathbb{R}" },
  "theme": "../theme.json",
  "slides": ["title", "results"]
}
```

| Field | Meaning | Command |
|---|---|---|
| `title` | The deck title (the `{title}` field shows it) | `deck.setTitle` |
| `units` | Unit the app's panels show. Stored numbers are always points | `deck.setUnits` |
| `slideSize` | Points; 960 × 540 is 16:9, 720 × 540 is 4:3 | `deck.setSlideSize` (objects keep their positions) |
| `macros` | TeX macros for every equation (see `equations`) | `deck.setMacros` (replaces the whole set) |
| `theme` | A theme file path, or an embedded theme | `deck.setTheme` |
| `project` | Path of a `project.toml` (otherwise found beside or above the deck) | — |
| `citeStyle` | The deck's citation style, overriding the project's | `deck.setCiteStyle` |
| `footer` | Header and footer on every slide | `deck.setFooter` |
| `layouts` | The deck's own slide layouts | `layout.save`, `layout.rename`, `layout.delete` |
| `symbols` | Reusable drawings (see `figures`) | `symbol.*` |
| `values` | Last values read for live values (see `text`); written by `apply`, the app and `combodeck refresh` | Do not set |
| `changes` | Change sets waiting for the user's review | Not for agents: `change.*` is refused |
| `guides`, `grid`, `nudge` | Editing aids, never drawn | `deck.setGuides`, `deck.setGrid`, `deck.setNudge` |

The MCP tools do not return `deck.json`. If you need its current contents (to extend `macros`, say,
since `deck.setMacros` replaces them all), read the file when you have file access, or ask.

## Slides

```json
{ "id": "results", "objects": [ … ] }
```

Optional slide fields:

| Field | Meaning | Command |
|---|---|---|
| `name` | What slide lists call the slide (else its title text) | `slide.rename` |
| `parent` | A slide id whose objects show underneath (see Inheritance) | `slide.setParent`, `slide.promote`, `slide.demote` |
| `hidden` | `true`: not presented or exported (masters) | `slide.setHidden` |
| `hide`, `restyle` | Inherited objects hidden or drawn differently here | `slide.hideInherited`, `slide.restyle` |
| `section` | Title of a section this slide starts | `slide.setSection` (`null` ends it) |
| `notes` | Speaker notes (rich text; Markdown accepted by the command) | `slide.setNotes` |
| `footer` | `false`: the deck's header and footer are left off | `slide.setFooter` |
| `comments` | Review comments (use the comment tools) | `comment.*` |
| `merge`, `mergeRow` | Data merge template and its rows | `slide.merge`, `slide.unmerge` |

Slide commands:

- `slide.add`: `id`, `after` (default: after `parent` if given, else at the end), `parent`, `hidden`,
  `layout`. Returns `{ id }`. Always pass `id` so later steps can refer to the slide.
- `slide.duplicate`: `id`, optional `newId`; objects get fresh ids. Returns `{ id }`.
- `slide.delete`: `ids`. Children of a deleted slide keep their look (they get copies of what they
  inherited) and move up to its parent.
- `slide.move`: `ids`, `index` (0-based position in the resulting order).

A deck made by `combodeck new` holds one empty slide with a random id (`slide-` and eight hex
digits; `list_slides` or `combodeck outline` gives it). Left alone, the talk opens on a blank slide.
Either put your opening content on it with `object.add`, or end your first script with
`{ "command": "slide.delete", "args": { "ids": ["slide-…"] } }`, after the slides you add.

There is no title-slide layout. `title` is a slide with only a title box, 36 pt at the top, meant
for slides whose content you place yourself. A talk's title slide (title, authors, venue) is built
from your own text boxes on a `blank` slide; `recipes` has one.

## Ids

Slide and object ids match `^[A-Za-z0-9][A-Za-z0-9_-]*$`. A slide's id is its file name. Slides,
objects (group children included) and the objects inside deck layouts all share **one namespace**:
an object can't be called `results` if a slide is. Commands refuse a duplicate. If you edit the
files by hand, two objects with one id on a slide, or one object id on two slides, make the whole
deck fail to load, and other clashes make later commands fail, so search before you pick one. Pick
readable ids (`loss-fig`, `intro-title`): later commands address objects by id, and the user sees
them in diffs. When you leave an id out, the command makes one like `text-3fa2b9c1` and returns it.

## Objects

Every object has `type`, `id`, optional `name`, and `opacity` (0–1, default 1). Optional flags:
`hidden` (drawn nowhere), `locked` (not clickable on the canvas), `owner: "human"`, `alert` (text in
the theme's alert colour), `namedStyle` (follows a theme style), `behindParent` (drawn behind the
inherited objects). Fields with defaults can be omitted; the app writes them back.

| `type` | Main fields (defaults) |
|---|---|
| `text` | `x y width height`, `rotation` (0), `content`, `style`, `autoHeight` (true), `autofit`, `verticalAlign` (`top`), `padding`, `fill` (`none`), `stroke` (null), `placeholder`, `block` |
| `rect` | `x y width height`, `rotation`, `cornerRadius` (0), `fill` (`light`), `stroke` (null), `text` |
| `ellipse` | `x y width height`, `rotation`, `fill` (`light`), `stroke` (null), `hole`, `startAngle`/`endAngle`, `arc`, `text` |
| `shape` | `x y width height`, `kind` (`blockArrow`, `polygon`, `star`), `direction`, `sides`, `shaft`, `head`, `inner`, `fill` (`light`), `text` |
| `line` | `x1 y1 x2 y2`, `stroke` (1.5 pt `text`), `startArrow`/`endArrow` (`none`, `triangle`, `open`, `circle`) |
| `path` | `points` (`{x, y}` with optional `r`, `in`, `out`), `closed` (true), `smooth`, `fill` (`none`), `stroke`, `text` when closed |
| `connector` | `from`/`to` (`{ "object": id, "anchor": "top" \| "right" \| "bottom" \| "left" \| "center" }`), `routing` (`straight`, `elbow`) |
| `image` | `x y width height`, exactly one of `src` (inside the deck) or `live` (`{ "path": … }`), `fit` (`contain`, `cover`, `fill`), `crop` |
| `table` | `x y width height`, `columns`, `rows` of cells, `style`, optional `live` |
| `latex` | `x y width height`, `source`, `preamble`, `scale` (2), optional `float` |
| `code` | `x y width`, `source`, `language`, `fontSize` (14), `lineNumbers` |
| `references` | `x y width height`, `fontSize` (12): the list of cited works |
| `symbol` | `x y width height`, `symbol` (a symbol id), `text` overrides |
| `group` | `children`, `clip`, `mask` |

Geometry: `x`, `y`, `width`, `height` describe the box before rotation; `rotation` turns it
clockwise about its centre, in degrees. Lines, paths and connectors use slide-coordinate points instead of a
box. `rect`, `ellipse`, `shape`, `image` and `symbol` may also carry `flipH` / `flipV`.

A **stroke** is `{ "color": "accent1", "width": 2 }` plus optional `dash` (`solid`, `dash`, `dot`,
`dashDot`, `longDash`, or a list of lengths), `cap`, `join`, `opacity`. `null` means no outline.
A **fill** is a colour or `"none"`; `fillOpacity` (0–1) fades it without fading text or outline.

### Commands for objects

- `object.add`: `slide`, `object` (a full object; `id` optional), optional `index` (0 = back;
  default on top) and `group` (add into that group). Returns `{ id }`.
- `object.update`: `slide`, exactly one of `id` or `ids`, `props`. Works inside groups. Cannot
  change `id` or `type`.
- `object.delete`: `slide`, `ids`.
- `object.move`: `slide`, `ids`, `dx`, `dy`.
- `object.setFrame`: `slide`, `id`, any of `x`, `y`, `width`, `height`, `rotation`.
- `object.order` (`to`: `front`, `forward`, `backward`, `back`) and `object.reorder` (`id`, `index`).
- `object.align` (`edge`: `left`, `center`, `right`, `top`, `middle`, `bottom`; `relativeTo`:
  `selection` or `slide`; `keepSpacing`), `object.distribute` (`axis`; `relativeTo`).
- `object.duplicate` (`dx`, `dy`), `object.repeat` (`rows`, `columns`, `gapX`, `gapY`).
- `object.setFlags`: `hidden`, `locked`, and `owner` (`"human"` or `null`).

**`object.update` replaces top-level properties; it does not merge them.** `props: { "style": {
"bold": true } }` swaps the whole `style` for `{ "bold": true }`, and the schema then fills in the
defaults, so a 36 pt heading drops back to 20 pt. Either pass the complete object (copy it from
`get_slide` and change what you need), or use a command that merges: `text.setStyle` for text style,
`object.setFrame` for geometry, `table.setStyle` / `table.setCells` for tables. The same goes for
`stroke`, `padding` and a shape's `text`. The exception is text content: a Markdown string for
`content` (text box) or `text` (shape) keeps the shape's text style.

## Groups

A group's `children` are full objects, in slide coordinates, back to front. A group has no box of
its own: its bounds are its children's. Commands that take several `ids` need them to be siblings:
all on the slide's top level, or all children of the same group. `object.group` (`ids`, at least
two, optional `id`, `name`, `clip`) makes a group in place of the topmost one and returns `{ id }`;
`object.ungroup` frees the children (the group's opacity is multiplied into them). `object.update`
and `object.setFlags` reach objects inside groups by id. `object.add` with `group` adds into one.

## Inheritance: masters and build steps

A slide with `parent` draws its parent's objects (and the parent's parents', back to the root)
underneath its own. One mechanism covers two things:

- **Masters.** A `hidden: true` slide is not presented or exported. Slides that name it as `parent`
  show its logo, footer, background and placeholders.
- **Build steps.** A visible child of a visible parent is the next step of the same frame, like
  beamer's `\pause`: it shares the parent's slide number, and a handout keeps only the last step.
  The show steps through slides in deck order, so each step must come right after the one before.
  For a chain of steps, make each step the parent of the next (`claim` → `claim-2` → `claim-3`);
  `slide.add` with `parent` and no `after` inserts the new slide directly after its parent, which
  is right for a chain. If you give one slide several children, pass `after` so they stay in order.

What the child can do with what it inherits:

- `hide`: ids of inherited objects this slide and its children do not show.
  `slide.hideInherited` (`slide`, `ids`, `hidden`).
- `restyle`: properties merged over inherited objects on this slide and its children (nested
  settings merge). `slide.restyle` (`slide`, `ids`, `props`; a property set to `null` returns to the
  parent's; `props: null` clears the slide's changes). Typical uses: `{ "opacity": 0.3 }` to dim a
  point already made, `{ "alert": true }` to colour it, `{ "style": { "bold": true } }`.
- `behindParent: true` on one of the child's own objects draws it beneath the inherited ones.
- An `alert` mark with `from: 2` in the parent's text lights up on the second step without any
  restyle (see `text`).

Inherited objects are **not** in the child's JSON and cannot be edited through the child: commands
on the child that name them fail with "no object". Edit them on the slide that owns them, and every
descendant shows the change. `list_slides` gives each slide's `parent`, so you can walk up the chain.

Text boxes with a `placeholder` show that prompt in the editor while empty. To fill an inherited
placeholder, use `slide.fillPlaceholder` (`slide`, `id` of the inherited box, `content`): it copies
the box onto the slide under a fresh id, hides the inherited one, and returns the new id.

Other inheritance commands: `slide.setParent` (`id`, `parent` or `null`, `flatten: true` to copy
in what it showed when detaching; changing parent clears `hide` and `restyle`), `slide.promote`
(`id`: becomes its parent's sibling), `slide.demote` (`id`: becomes the last child of the slide
before it). A missing parent or a cycle is an error; a `hide` id the parent does not show is a
`check` warning.

Example: a two-step frame where step 2 dims the first point and adds a second.

```json
[
  { "command": "slide.add", "args": { "id": "claim", "layout": "title" } },
  { "command": "object.update", "args": { "slide": "claim", "id": "claim-title", "props": { "content": "Why it works" } } },
  { "command": "object.add", "args": { "slide": "claim", "object": { "type": "text", "id": "claim-p1", "x": 48, "y": 140, "width": 864, "height": 40, "content": "- Gradients stay bounded" } } },
  { "command": "slide.add", "args": { "id": "claim-2", "parent": "claim" } },
  { "command": "slide.restyle", "args": { "slide": "claim-2", "ids": ["claim-p1"], "props": { "opacity": 0.35 } } },
  { "command": "object.add", "args": { "slide": "claim-2", "object": { "type": "text", "id": "claim-p2", "x": 48, "y": 190, "width": 864, "height": 40, "content": "- **The step size decays**" } } }
]
```

## Starter layouts and their box ids

`slide.add` with `layout` puts empty text boxes with prompts on the new slide, as the slide's own
objects, sized for the deck's slide size. Each box's id is the slide id plus its name, lower-cased
with spaces turned into `-`:

| `layout` | Boxes (ids for `"id": "s"`) |
|---|---|
| `blank` (default) | none |
| `title` | Title (`s-title`) |
| `titleBody` | Title, Text (`s-title`, `s-text`) |
| `twoColumns` | Title, Text, Text 2 (`s-title`, `s-text`, `s-text-2`) |
| `threeColumns` | Title, Text, Text 2, Text 3 (`s-title`, `s-text`, `s-text-2`, `s-text-3`) |
| `titleSidebar` | Title, Text, Sidebar (`s-title`, `s-text`, `s-sidebar`) |

If an id is already taken, that box gets a random one instead (check the `slide.add` result or
`get_slide`). Fill boxes with `object.update` and `props: { "content": "…" }` (Markdown allowed);
this keeps their style.

On a 960 × 540 slide:

- The title is at x 48, y 29, 864 × 80, heading font, 36 pt bold, aligned to the bottom of its box.
- Body boxes start at y 127 and end at y 492 (height 365), 20 pt body font. `titleBody` is 864 wide;
  `twoColumns` are 417.5 wide with a 29 pt gap; `threeColumns` are 268.7 wide at x 48, 345.7 and
  643.3.
- `titleSidebar`: title 28 pt at x 48, y 30, 507 × 44, aligned to the **top** of its box; text at
  x 48, y 88, 507 × 404; a sidebar filled `light` at x 584, y 20, 328 × 472, 16 pt. Both end at
  y 492, like the other layouts' bodies, so a footer stays clear.
- Padding is 3.6 pt top and bottom and 7.2 pt left and right, except the sidebar's 14 pt all round.

All of these boxes have `autoHeight: false` and `autofit: "shrink"`: they keep their size and shrink
text that would overflow. Every picture (`get_slide`, `combodeck render`, exports) and the slide
show measure the box and draw the shrunk text, so the picture is what the audience sees. `check`
can't measure text and won't flag a heavily shrunk box. If the text in the picture is visibly
smaller than its neighbours, cut it or split the slide.

## The deck's own layouts

`deck.json` › `layouts` holds layouts saved from slides. `layout.save` (`slide`, `name`, `prompts`,
optional `layout` to replace one) stores a copy of the slide's objects, its master, `hide`,
`restyle` and footer setting, and returns `{ id }` (like `layout-lecture`). With `prompts: true`,
text boxes are saved empty with their text as a grey prompt. `slide.add` with `layout` set to that
id stamps a copy onto the new slide **under fresh random ids**, on the layout's master unless you
pass `parent`. So after adding a slide from a deck layout, `get_slide` it to learn the box ids.
`layout.rename` (`layout`, `name`) and `layout.delete` (`layout`) manage them. An unknown layout
name fails with a message listing the built-in and deck layouts.

## Sections, notes, header and footer

- `slide.setSection` (`id`, `section`) makes a slide start a section (beamer's `\section`); it and
  the slides after it belong to the section until the next one. Hidden slides start none.
  `{section}` fields and `{agenda}` blocks show sections (see `text`).
- `slide.setNotes` (`id`, `notes`: Markdown, rich text, or `null`) sets speaker notes.
- `deck.setFooter` (`footer`: `{ text, header, number: "number" | "numberOfCount", section: true,
  skipFirst, countHidden }` or `null`) puts small text on every slide; `text` and `header` may hold
  `{title}`, `{section}`, `{slideNumber}`, `{slideCount}`. `slide.setFooter` (`ids`, `show`) turns it
  off per slide.

## Themes and colour names

`deck.json` › `theme` is a path to a theme file (shared by several decks, usually `../theme.json`),
or a theme object embedded in the deck, or absent (the built-in theme). `deck.setTheme` takes
`{ "path": "../theme.json" }`, `{ "path": null }`, or `{ "theme": { … } }`.

Built-in colour names and their default values:

| Name | Default | | Name | Default |
|---|---|---|---|---|
| `text` | `#1f2328` | | `accent4` | `#e69f00` |
| `background` | `#ffffff` | | `accent5` | `#cc79a7` |
| `accent1` | `#0072b2` | | `accent6` | `#56b4e9` |
| `accent2` | `#d55e00` | | `light` | `#dbe7f0` |
| `accent3` | `#009e73` | | `muted` | `#6e7781` |

The accents are the Okabe–Ito palette. A theme may redefine any of them and add its own names
(a lower-case letter, then letters and digits). `alert`, when defined, is the colour of alerted
text; otherwise `accent2` is. A colour name the theme lacks draws magenta and `check` warns. Fonts
are named by role, `body`, `heading` and `mono`, which the theme maps to families. Colours written
by name follow theme changes; `#rrggbb` values do not. Restyling and named styles are in `design`.

## Paths that leave the deck

Live pictures, live tables, live values, data merge sources, the theme file and `project.toml` may
point outside the deck. A relative path is resolved from the deck's **home**: the `*.combodeck`
folder itself, or for a `.cdh` file, a folder of the same name beside it. So beside
`courses/talk.cdh`, the path `../figs/loss.png` means `courses/figs/loss.png`, and `project.toml` is
looked for from `courses/` upward (up to three folders above). Use forward slashes. Absolute paths
work too.

The app reads files outside the deck only from folders the user has trusted; until then it shows the
last snapshot. The `combodeck` command reads them as the user running it.

## Human-owned objects

`owner: "human"` marks an object as the user's. A script run as an agent (MCP, `combodeck apply`
without `--human`, the local API) is refused as a whole if it changes, moves, re-flags or deletes
such an object, or anything inside a human-owned group, or deletes the slide holding it. (A
human-owned connector may still re-route when the shapes it joins move.) `list_slides` and `get_slide` show the flag. Plan
around these objects: place new content beside them, and if one needs to change, say so to the user
instead. Do not edit the files to get around the rule.

Watch for commands that touch many objects at once: `text.replace` across all slides, `object.align`
on a set, `slide.delete` of a slide holding a human-owned object. One human-owned object in the set
fails the whole script.

## Checking your work

- `check` (MCP) or `combodeck check <deck> [--json]` validates the files (when reached as files)
  and lints the slides; `design` has the table of lint rules.
- `get_slide` with the picture is the real test: look at it after every change.
- `combodeck apply <deck> script.json --dry-run` validates a script without writing.
