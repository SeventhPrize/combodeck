# Hands-on test decks

Each phase ends with a deck the user works through by hand (notes/PLAN.md §6). `testing/phase-<n>/`
holds:

- `deck.mjs`: the slides, as a command script. Each slide has the objects to try and a gray panel
  of numbered checks (`14.3` is the third check of M14). Checks are complete sentences that name the
  objects and the controls, and say what should happen.
- `files/`: the data, theme and TeX files the slides use; they are copied beside the deck.

```sh
pnpm sandbox 2            # build ~/combodeck-sandbox/phase-2/ once, then open it with pnpm dev
pnpm sandbox 2 --reset    # throw away the changes made while testing and build it again
pnpm sandbox 2 --no-launch
```

`COMBODECK_SANDBOX` moves the sandbox folder. The build runs `combodeck apply`, then
`refresh --run-scripts` (it compiles LaTeX boxes and runs the deck's figure script), then `check`.

Review and tutorial decks use the same layout under a name instead of a number:
`pnpm sandbox panels` (the panel review, one slide per Format panel section),
`pnpm sandbox masks` (a short tutorial on clipping and opacity masks) and `pnpm sandbox review`
(a tutorial on the Review tab: comments, Track Changes, History and the AI features).
