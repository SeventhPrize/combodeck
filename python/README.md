# combodeck (Python)

A thin client for ComboDeck decks (decision 0017). It has no dependencies and no deck logic of its
own: when the deck is open in the app, calls go to the app's local API (edits show at once and each
call undoes in one step); otherwise the `combodeck` command changes the files.

```python
import combodeck

deck = combodeck.open("talk.combodeck")
s = deck.add_slide()
deck.add_text(s, "# Results\n- error falls as $n^{-1/2}$", x=60, y=40, width=840)
deck.add_picture(s, "../figures/loss.pdf", x=60, y=140, width=500, height=300)  # a live picture
with deck.batch("Tidy up") as b:                                   # one undo step
    b.run("object.move", slide=s, ids=[...], dx=0, dy=10)
open("preview.png", "wb").write(deck.png(s))
print(deck.check()["findings"])
```

`combodeck.open` takes a deck folder (`*.combodeck`) or a deck file (`*.cdh`). A live picture's path
is relative to the deck folder. For a `.cdh` file it is relative to a folder of the same name beside
the file (`talk.cdh` → `talk.combodeck`), so in both cases `../figures` above is a folder beside the
deck.

- **The app.** Calls go to the app only when it has the deck open and serves its local API: AI
  features turned on for the deck (**Review › Turn On AI Features**), or the app started with
  `COMBODECK_API=1`. Otherwise the SDK changes the files.
- **Picture sizes.** Through the app, give a picture's `width` and `height`; the app rejects a
  picture without them. On the files, the `combodeck` command fills in a missing size from the image.
- **The `combodeck` command,** for the files, is found in this order: `COMBODECK_CLI` (e.g.
  `node /path/to/packages/cli/bin/combodeck.mjs`); `combodeck` on PATH, which on Linux may be the
  installed app, whose bundled command is then used; or this checkout's, with `node` on PATH.

Install in development: `pip install -e python`. Tests: `python -m unittest discover python/tests`.
