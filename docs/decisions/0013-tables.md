# 0013 — Tables and live tables (M8)

**Status:** accepted · 2026-12-25

## Context

SCOPE §6.8 asks for PowerPoint-style tables whose cells hold rich text and math, with merge/split,
column widths, border presets including booktabs, and decimal alignment. §6.9 asks for a **live
table**: a CSV that becomes a formatted results table and follows the file as experiments finish,
with every setting keyed by column name. The format must stay easy to write by hand and by an LLM,
and a live table must never show a blank box (architecture rule 6).

## Options

1. **Cells as separate slide objects** (text boxes snapped to a grid). Reuses the text box, but
   merge, row height and borders become layout problems across objects, and the file is unreadable.
2. **A table object with a cell grid** (chosen): `columns`, `rows`, and per cell a rich-text
   document, the same one text boxes use. Merges are `colSpan`/`rowSpan` on the anchor cell, with
   `null` in the positions it covers, as in HTML. Every row has the same number of entries, so the
   grid is checkable (`tableGridProblem`) and readable.
3. **A table as Markdown/CSV text** rendered on the fly. Compact, but no per-cell formatting,
   merges or math beyond what the mini-language allows.

For the live table:

- **(a) Render from the file at draw time.** Then the deck cannot be drawn without the file.
- **(b) The table rows are the snapshot** (chosen). Refreshing rebuilds `rows` and `columns` from
  the file with `table.refresh`, an ordinary command. A missing or broken file leaves the rows as
  they were (with a badge in the app), so the deck renders anywhere, export needs no extra files,
  and undo covers refreshes.

## Choice

- `table` is a box object: `width` is the sum of column widths and `height` the sum of row heights.
  Resizing the frame scales both (`fitTableToFrame`). Row `height` is a minimum: the app raises it to
  the measured content (an amended, label-less step, like auto-height text boxes).
- Style lives on the table (`style`): font, colours, header row, first column, banded rows, border
  preset (`all`, `outer`, `horizontal` — the default, `booktabs`, `none`), header and band fills.
  Booktabs draws 1.5× rules at top and bottom and a light rule under the header, no verticals.
- **Decimal alignment** is a column alignment: the renderer splits each cell's text at the decimal
  point and pads both halves to the column's longest (in `ch`), so `0.91 ± 0.02`, `12.5` and `−3`
  line up. Header cells of decimal columns are centred.
- Commands: `table.setCell`, `insertRows`, `deleteRows`, `insertColumns`, `deleteColumns`, `merge`,
  `split`, `setColumns`, `setCells`, `setStyle`, `refresh`. Merging concatenates the merged cells'
  paragraphs; splitting gives the covered positions empty cells.
- `apply` shorthand: `"data": [["Method", "Acc"], ["ours", "0.91"]]` (or `rows` as arrays of
  strings) with optional `columns` (a count or objects) and `width`; a live table may omit the rows.
- **Live tables** read CSV/TSV (RFC 4180 quoting). Settings keyed by column name: label, format
  (`auto`, `fixed`, `percent`, `scientific` as `m × 10^e` in math), decimals, thousands, `std`
  (shown as `mean ± std` at matching precision), `best` max/min in bold with optional underlined
  second, a two-colour scale; plus filter, sort and limit (top-k) and the missing-value text.
  Column widths are kept by `key` (the data column name) across refreshes, so a new column in a
  later run does not shift the others. The app watches the file (decision 0003) and applies each
  change as an undo step labelled "Refresh table"; `combodeck refresh`, `export` and `render`
  refresh too and save the deck.

## Deferred

- Shrink-font-to-fit for live tables (rows grow instead), JSON/Parquet sources, encodings other
  than UTF-8, per-cell borders, column resizing by dragging the grid lines (widths are set in the
  Properties panel), and cell text styling from the ribbon beyond what the text editor offers.
