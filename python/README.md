# combodeck (Python)

A thin client for ComboDeck decks (decision 0017). It has no dependencies and no deck logic of its
own: when the deck is open in the app, calls go to the app's local API (edits show at once and each
call undoes in one step); otherwise the `combodeck` command changes the files.

```python
import combodeck

deck = combodeck.open("talk.combodeck")
s = deck.add_slide()
deck.add_text(s, "# Results\n- error falls as $n^{-1/2}$", x=60, y=40, width=840)
deck.add_picture(s, "figures/loss.pdf", x=60, y=140, width=500)   # a live picture
with deck.batch("Tidy up") as b:                                   # one undo step
    b.run("object.move", slide=s, ids=[...], dx=0, dy=10)
open("preview.png", "wb").write(deck.png(s))
print(deck.check()["findings"])
```

Install in development: `pip install -e python`. Offline use needs the `combodeck` command: on PATH,
in `COMBODECK_CLI` (e.g. `node /path/to/packages/cli/bin/combodeck.mjs`), or this checkout's (found
automatically, with `node` on PATH). Tests: `python -m unittest discover python/tests`.
