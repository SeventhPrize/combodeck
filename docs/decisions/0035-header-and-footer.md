# 0035 — Header and footer

## Context

The review questioned masters: one slide's look rarely suits a whole talk, since title slides,
section slides and content slides differ a lot. The one thing nearly every slide shares is a small
footer (a venue and date, the slide number, the section). Until now that needed a master holding
text fields, and every slide that should have it had to build on that master.

## Options

1. Keep footers on masters only.
2. A deck-wide footer setting, drawn on every slide by the renderer, as PowerPoint's Header and
   Footer dialog does.
3. Drop masters altogether.

## Choice

Option 2, keeping masters. `deck.json` gains an optional `footer` (`text` bottom left, `header` top
right, `section` bottom center, `number` bottom right, `skipFirst`, `countHidden`); a slide can opt
out with `"footer": false`. The renderer draws it after the slide's objects in the theme's body font
at 11 pt and 60 % opacity, so the app, exports, the CLI and print sheets all show it. Text may hold
the same fields as text boxes (`{slideNumber}`, `{slideCount}`, `{title}`, `{section}`).

`countHidden` numbers hidden slides too, so hiding a slide for one talk does not renumber the rest.
Masters are never numbered either way.

Masters stay, but quieter: they are no longer on the ribbon (New Master is the last item of New
Slide ▾), since the footer covered their main use. They remain the way to share a background, a
logo or a layout among some slides (several masters can coexist, each slide building on one), and
child slides (build steps) use the same mechanism.

The fourth round of decision 0034 drops the word: there is no New Master command. A master is just a
hidden slide that others inherit from (tick Hidden, then pick it as their Parent), which the file
format always allowed.

Commands: `deck.setFooter`, `slide.setFooter`.
