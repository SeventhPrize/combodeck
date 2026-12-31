"""The SDK on deck files, through the combodeck command (needs node on PATH)."""

from __future__ import annotations

import json
import os
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import combodeck  # noqa: E402
from combodeck._backends import FileBackend, _installed_app_cli  # noqa: E402

DEMO = Path(__file__).resolve().parents[2] / "examples" / "demo.combodeck"


class FilesTest(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.mkdtemp(prefix="combodeck-py-")
        self.path = os.path.join(self.tmp, "talk.combodeck")
        shutil.copytree(DEMO, self.path)
        # No running app is found here, so the SDK uses the files.
        self.saved = os.environ.get("COMBODECK_STATE_DIR")
        os.environ["COMBODECK_STATE_DIR"] = os.path.join(self.tmp, "state")
        self.deck = combodeck.open(self.path)

    def tearDown(self) -> None:
        if self.saved is None:
            os.environ.pop("COMBODECK_STATE_DIR", None)
        else:
            os.environ["COMBODECK_STATE_DIR"] = self.saved
        shutil.rmtree(self.tmp, ignore_errors=True)

    def slide_file(self, slide_id: str) -> dict:
        return json.loads(Path(self.path, "slides", f"{slide_id}.json").read_text(encoding="utf-8"))

    def test_reads(self) -> None:
        self.assertEqual(self.deck.mode, "files")
        outline = self.deck.slides()
        self.assertEqual(outline[0]["index"], 1)
        first = outline[0]["id"]
        self.assertEqual(self.deck.slide(first)["id"], first)
        self.assertEqual(len(self.deck.json()["slides"]), len(outline))
        self.assertTrue(any(c["id"] == "object.add" for c in self.deck.commands()))
        self.assertEqual(self.deck.check()["errors"], [])

    def test_adds_a_slide_with_markdown(self) -> None:
        s = self.deck.add_slide(id="py-results")
        self.assertEqual(s, "py-results")
        t = self.deck.add_text(s, "# Results\n- loss is **lower**\n- $x^2$", x=60, y=40, width=600)
        content = next(o for o in self.slide_file(s)["objects"] if o["id"] == t)["content"]["content"]
        self.assertEqual([b["type"] for b in content], ["heading", "bulletList"])
        self.deck.set_text(s, t, "Replaced")
        content = next(o for o in self.slide_file(s)["objects"] if o["id"] == t)["content"]["content"]
        self.assertEqual(content[0]["content"][0]["text"], "Replaced")

    def test_batch_is_all_or_nothing(self) -> None:
        first = self.deck.slide_ids()[0]
        before = self.slide_file(first)
        with self.assertRaises(combodeck.ComboDeckError):
            with self.deck.batch() as b:
                b.run("object.add", slide=first, object={"type": "rect", "x": 0, "y": 0, "width": 10, "height": 10})
                b.run("no.such.command")
        self.assertEqual(self.slide_file(first), before)
        with self.deck.batch() as b:
            b.run("object.add", slide=first, object={"type": "rect", "id": "py-rect", "x": 0, "y": 0, "width": 10, "height": 10})
        self.assertEqual(b.results[0]["id"], "py-rect")

    def test_merge_rows(self) -> None:
        s = self.deck.add_slide(id="badge")
        self.deck.add_text(s, "{{name}} scored {{score}}", x=20, y=20, width=400)
        r = self.deck.merge(s, [{"name": "Ada", "score": 9}, {"name": "Alan", "score": float("nan")}], key="name")
        self.assertEqual(r["ids"], ["badge-ada", "badge-alan"])
        self.assertEqual(self.slide_file("badge-ada")["mergeRow"]["values"], {"name": "Ada", "score": "9"})
        self.assertEqual(self.slide_file("badge-alan")["mergeRow"]["values"]["score"], "")

    def test_box_size(self) -> None:
        s = self.deck.add_slide(id="fig")
        self.deck.run("object.add", slide=s, object={"type": "rect", "id": "box", "x": 0, "y": 0, "width": 432, "height": 216})
        self.assertEqual(self.deck.box_size(s, "box"), (6.0, 3.0))

    def test_human_owned_objects_are_refused(self) -> None:
        first = self.deck.slide_ids()[0]
        self.deck.apply([{"command": "object.add", "args": {"slide": first, "object": {"type": "rect", "id": "mine", "x": 0, "y": 0, "width": 9, "height": 9, "owner": "human"}}}], human=True)
        with self.assertRaises(combodeck.ComboDeckError) as e:
            self.deck.run("object.delete", slide=first, ids=["mine"])
        self.assertIn("human", str(e.exception))
        self.deck.apply([{"command": "object.delete", "args": {"slide": first, "ids": ["mine"]}}], human=True)

    def test_selection_needs_the_app(self) -> None:
        with self.assertRaises(combodeck.ComboDeckError):
            self.deck.selection()
        with self.assertRaises(combodeck.ComboDeckError):
            combodeck.open(self.path, live=True)

    def test_cdh_file(self) -> None:
        # A .cdh (decision 0044): read, and changed through the combodeck command, which rewrites it.
        file = os.path.join(self.tmp, "talk.cdh")
        self.deck._b._run("pack", self.path, file)  # noqa: SLF001 - the CLI's pack, to make one
        before = Path(file).read_bytes()
        deck = combodeck.open(file)
        self.assertEqual(deck.mode, "files")
        self.assertEqual(len(deck.json()["slides"]), len(deck.slides()))
        self.assertEqual(Path(file).read_bytes(), before)
        deck.add_slide(id="from-python")
        self.assertIn("from-python", [s["id"] for s in combodeck.open(file).slides()])
        self.assertNotEqual(Path(file).read_bytes(), before)

    def test_refresh_skips_deck_reports(self) -> None:
        # Data-merge and live-value reports have no object id, so refresh() leaves them out.
        reports = [
            {"kind": "merge", "slide": "s1", "path": "rows.csv", "status": "unchanged"},
            {"kind": "values", "path": "values.json", "status": "updated"},
            {"kind": "picture", "id": "p1", "status": "unchanged"},
        ]
        with mock.patch.object(FileBackend, "_json", return_value=reports):
            self.assertEqual(self.deck.refresh(), [{"id": "p1", "type": "image", "status": "unchanged"}])

    def test_installed_app_cli(self) -> None:
        # The Linux package puts the app on PATH as `combodeck`: its bundled CLI is used instead.
        app = Path(self.tmp, "opt", "ComboDeck")
        exe = app / "combodeck"
        (app / "resources").mkdir(parents=True)
        exe.write_text("")
        self.assertIsNone(_installed_app_cli(str(exe)))  # no app.asar: a real combodeck command
        (app / "resources" / "app.asar").write_text("")
        self.assertEqual(_installed_app_cli(str(exe)), [])  # the app, without a bundled CLI
        script = app / "resources" / "app.asar.unpacked" / "out" / "cli" / "combodeck.mjs"
        script.parent.mkdir(parents=True)
        script.write_text("")
        self.assertEqual(_installed_app_cli(str(exe)), [str(exe.resolve()), str(script.resolve())])


if __name__ == "__main__":
    unittest.main()
