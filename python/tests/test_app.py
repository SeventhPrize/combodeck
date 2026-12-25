"""The SDK through a running app. The app's end-to-end tests run this with COMBODECK_TEST_APP_DECK
naming the deck the app has open (and COMBODECK_STATE_DIR its discovery folder); skipped otherwise."""

from __future__ import annotations

import os
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import combodeck  # noqa: E402

DECK = os.environ.get("COMBODECK_TEST_APP_DECK")


@unittest.skipUnless(DECK, "needs a running app (COMBODECK_TEST_APP_DECK)")
class AppTest(unittest.TestCase):
    def test_through_the_app(self) -> None:
        deck = combodeck.open(DECK, live=True)
        self.assertEqual(deck.mode, "app")
        self.assertEqual(combodeck.connect().path, deck.path)
        version = deck.status()["version"]
        s = deck.add_slide(id="from-python")
        t = deck.add_text(s, "**Hello** from Python, $e^{i\\pi}$", x=60, y=60, width=500)
        self.assertEqual(deck.status()["version"], version + 2)
        slide = deck.slide(s)
        self.assertEqual([o["id"] for o in slide["objects"]], [t])
        png = deck.png(s, dpi=48)
        self.assertEqual(png[1:4], b"PNG")
        deck.select(s, [t])
        self.assertEqual(deck.selection(), {"slide": s, "objects": [t], "editing": None})
        self.assertIsInstance(deck.refresh(), list)
        self.assertIsInstance(deck.check()["findings"], list)
        with self.assertRaises(combodeck.ComboDeckError):
            deck.run("object.move", slide=s, ids=["nope"], dx=1, dy=0)


if __name__ == "__main__":
    unittest.main()
