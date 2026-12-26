# 0038 — Flip as a setting

## Context

The user asked for Flip Horizontal and Flip Vertical in Draw › Transform and in the Format panel.
Rotation already matches a flip for most presets (rectangles, ovals, rings, slices, regular
polygons, stars and block arrows are mirror-symmetric). It cannot mirror things with a handedness,
such as a photo, a freeform path or a whole diagram, without turning them upside down. PowerPoint
and Illustrator both have flips.

## Options

- **A setting.** Boxed objects get `flipH` / `flipV`, drawn as a mirror inside the box before the
  rotation. The flip stays visible, can be undone by flipping again, and maps one to one to
  PowerPoint's `flipH` / `flipV` for a later export.
- **Baked into the geometry.** Mirror the points and change each kind's parameters (arrow
  direction, slice angles, rotation). This adds no field, but every kind needs its own rule, the flip
  leaves no visible state, and pictures still need a field.

## Choice

- A setting, for the kinds whose drawing can be mirrored: `rect`, `ellipse`, `shape`, `image` and
  `symbol` (`FLIPPABLE_TYPES`). They are drawn flipped in their own box, then rotated. Text inside
  is never mirrored.
- Other kinds have no setting:
  - Text boxes, tables, equations, code and references only move to the mirrored place and
    reverse their rotation, so their text stays readable.
  - Lines, paths and connectors have their points mirrored, since they have no box to flip.
  - A connector's attached ends swap sides (left and right, or top and bottom), so a mirrored
    diagram stays connected the same way.
  - Groups pass the flip to their children; a group has no box of its own.
- `object.flip` (`axis`: `horizontal` or `vertical`) mirrors the objects across the center of their
  combined bounds, or across `about`. On a flippable object it toggles the setting and reverses the
  rotation. This is exact: a mirror of an object rotated by θ is the flipped object rotated by −θ.
- Geometry uses one pair of helpers in `core/geometry.ts`. `boxToSlide` flips then rotates;
  `slideToBox` is its inverse. Everything that works from a box (`shapePoints`, the yellow handles of
  shapes and ovals, `toPathObject` and therefore Convert to Path, Combine, Cut and Outline Stroke)
  goes through them. Bounds are unchanged, because a mirror stays inside its box.
- In the app:
  - Draw › Transform › Flip ▾ holds Flip Horizontal and Flip Vertical.
  - The Format panel has two flip toggles. They show as pressed while the one selected object is
    flipped that way.
