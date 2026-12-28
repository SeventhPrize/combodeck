"""ComboDeck from Python: a thin client (decision 0017).

    import combodeck

    deck = combodeck.open("talk.combodeck")   # the app's copy if it is open there, else the files
    s = deck.add_slide()
    deck.add_text(s, "# Results\\n- loss falls as $n^{-1/2}$", x=60, y=40, width=840)
    deck.add_picture(s, "figures/loss.pdf", live=True, x=60, y=140, width=500)
    open("preview.png", "wb").write(deck.png(s))

When the deck is open in ComboDeck, calls go to the app's local API: edits show at once and each
call undoes in one step. Otherwise the `combodeck` command changes the files. Either way the app
or the CLI runs every command; this package only sends them. Scripts run as an agent, so objects
the user marked human-owned are refused unless `human=True`.

Text may be a Markdown string (see docs/format.md): headings, lists, **bold**, *italic*, $math$,
$$display math$$, \\cite{key}, [text]{color=accent1 size=28}.
"""

from __future__ import annotations

import os
from contextlib import contextmanager
from typing import Any, Iterator

from ._backends import AppBackend, ComboDeckError, FileBackend, find_app, state_dir

__all__ = ["Deck", "Batch", "ComboDeckError", "open", "connect", "state_dir", "figure_size", "output_path"]
__version__ = "0.1.0"


def open(path: str | os.PathLike[str], *, live: bool | None = None) -> "Deck":  # noqa: A001 - mirrors builtins.open on purpose
    """A deck file (`*.cdh`) or folder (`*.combodeck`). `live=None` (default): through the app if it has the deck
    open, else the files; `live=True`: the app only; `live=False`: the files only."""
    if live is not False:
        app = find_app(path)
        if app is not None:
            return Deck(app)
        if live:
            raise ComboDeckError(f"{path} is not open in ComboDeck")
    if os.fspath(path).lower().endswith(".cdh"):
        if not os.path.isfile(path):
            raise ComboDeckError(f"{path} not found")
    elif not os.path.isfile(os.path.join(os.fspath(path), "deck.json")):
        raise ComboDeckError(f"{path} is not a deck (no deck.json)")
    return Deck(FileBackend(path))


def figure_size(default: tuple[float, float] = (6.4, 4.8)) -> tuple[float, float]:
    """The size in inches to draw a figure at: the live picture's box when ComboDeck runs this
    script (`COMBODECK_WIDTH_IN`, `COMBODECK_HEIGHT_IN`), else `default`. For example
    `plt.figure(figsize=combodeck.figure_size())`, then save to `combodeck.output_path()`."""
    try:
        return (float(os.environ["COMBODECK_WIDTH_IN"]), float(os.environ["COMBODECK_HEIGHT_IN"]))
    except (KeyError, ValueError):
        return default


def output_path(default: str | None = None) -> str | None:
    """Where ComboDeck expects the live picture's file (`COMBODECK_OUTPUT`), else `default`."""
    return os.environ.get("COMBODECK_OUTPUT", default)


def connect() -> "Deck":
    """The deck open in the only running ComboDeck window."""
    app = find_app()
    if app is None:
        raise ComboDeckError("no single running ComboDeck window with the local API (open one, or use combodeck.open(path))")
    return Deck(app)


class Deck:
    def __init__(self, backend: AppBackend | FileBackend):
        self._b = backend

    def __repr__(self) -> str:
        return f"<combodeck.Deck {self.path!r} via {self.mode}>"

    @property
    def mode(self) -> str:
        """`"app"` (the open window's copy) or `"files"`."""
        return self._b.mode

    @property
    def path(self) -> str | None:
        return self._b.deck_dir

    # --- reading ---------------------------------------------------------------------------

    def status(self) -> dict[str, Any]:
        return self._b.status()

    def slides(self) -> list[dict[str, Any]]:
        """The outline: each slide's id, index, title and objects (type, box, text excerpt)."""
        return self._b.outline()

    def slide_ids(self) -> list[str]:
        return [s["id"] for s in self.slides()]

    def slide(self, slide_id: str) -> dict[str, Any]:
        """One slide's full JSON."""
        return self._b.slide(slide_id)

    def json(self) -> dict[str, Any]:
        """The whole deck as JSON."""
        return self._b.deck()

    def box_size(self, slide_id: str, object_id: str) -> tuple[float, float]:
        """An object's box in inches (width, height): the size to draw its figure at."""

        def find(objects: list[dict[str, Any]]) -> dict[str, Any] | None:
            for o in objects:
                if o.get("id") == object_id:
                    return o
                found = find(o.get("children", []))
                if found is not None:
                    return found
            return None

        o = find(self.slide(slide_id).get("objects", []))
        if o is None:
            raise ComboDeckError(f'slide "{slide_id}" has no object "{object_id}"')
        return (o["width"] / 72, o["height"] / 72)

    def png(self, slide_id: str, dpi: int = 96) -> bytes:
        """The slide rendered as the app draws it."""
        return self._b.png(slide_id, dpi)

    def check(self) -> dict[str, Any]:
        """Lint findings (off-slide, small-text, mixed-fonts, low-contrast, overflow, equation-ref)."""
        return self._b.check()

    def commands(self) -> list[dict[str, Any]]:
        """Every command with its description and the JSON Schema of its arguments."""
        return self._b.commands()

    def selection(self) -> dict[str, Any]:
        """The slide shown in the app and the selected objects (app only)."""
        return self._b.selection()

    def select(self, slide: str, objects: list[str] | None = None) -> dict[str, Any]:
        """Show a slide in the app and select objects on it (app only)."""
        return self._b.select(slide, objects or [])

    # --- changing --------------------------------------------------------------------------

    def apply(self, steps: list[dict[str, Any]], *, label: str | None = None, human: bool = False) -> list[Any]:
        """Run `[{"command": ..., "args": {...}}, ...]` all or nothing; returns each result."""
        return self._b.apply(steps, label, human)

    def run(self, command: str, /, **args: Any) -> Any:
        """Run one command: `deck.run("object.move", slide=s, ids=[i], dx=10, dy=0)`."""
        return self.apply([{"command": command, "args": args}])[0]

    def refresh(self, ids: list[str] | None = None) -> list[dict[str, Any]]:
        """Re-read the files behind live pictures and tables; returns their state."""
        return self._b.refresh(ids)

    @contextmanager
    def batch(self, label: str | None = None, *, human: bool = False) -> Iterator["Batch"]:
        """Collect commands and apply them together (one undo step) when the block ends."""
        b = Batch()
        yield b
        if b.steps:
            b.results = self.apply(b.steps, label=label, human=human)

    # --- conveniences ----------------------------------------------------------------------

    def add_slide(self, *, after: str | None = None, id: str | None = None, parent: str | None = None, layout: str | None = None) -> str:  # noqa: A002
        """A new slide; `layout` is a built-in layout (`titleBody`, …) or one of the deck's own (`layout-…`)."""
        args = {k: v for k, v in (("after", after), ("id", id), ("parent", parent), ("layout", layout)) if v}
        return self.run("slide.add", **args)["id"]

    def add_object(self, slide: str, obj: dict[str, Any]) -> str:
        return self.run("object.add", slide=slide, object=obj)["id"]

    def add_text(self, slide: str, text: str, *, x: float, y: float, width: float, height: float | None = None, **props: Any) -> str:
        """A text box; `text` is Markdown. Other fields (style, fill, id, …) pass through."""
        obj: dict[str, Any] = {"type": "text", "x": x, "y": y, "width": width, "height": height or 40, "content": text, **props}
        if height is None:
            obj.setdefault("autoHeight", True)
        return self.add_object(slide, obj)

    def add_picture(
        self,
        slide: str,
        path: str,
        *,
        live: bool = True,
        x: float | None = None,
        y: float | None = None,
        width: float | None = None,
        height: float | None = None,
        **props: Any,
    ) -> str:
        """A picture. `live=True`: follows the file (`path` relative to the deck's folder or
        absolute); `live=False`: `path` is a file inside the bundle. The size defaults to the
        image's own (fitted to the slide), keeping its aspect ratio. A video or GIF (`.mp4`,
        `.webm`, `.gif`, ...) plays in the slide show and exports the frame at `media["frame"]`
        seconds: `add_picture(s, "../anim.mp4", media={"frame": 2.0, "loop": True})`."""
        obj: dict[str, Any] = {"type": "image", **props}
        if live:
            obj["live"] = {"path": path}
        else:
            obj["src"] = path
        for k, v in (("x", x), ("y", y), ("width", width), ("height", height)):
            if v is not None:
                obj[k] = v
        return self.add_object(slide, obj)

    def set_text(self, slide: str, object_id: str, text: str) -> None:
        """Replace a text box's text (or a rectangle's or oval's, keeping its style) with Markdown."""
        kind = next((o["type"] for o in self.slide(slide)["objects"] if o["id"] == object_id), None)
        if kind is None:
            raise ComboDeckError(f"no object {object_id} on slide {slide}")
        self.run("object.update", slide=slide, id=object_id, props={"content": text} if kind == "text" else {"text": text})

    def add_markdown(self, slide: str, markdown: str, **column: float) -> list[str]:
        """Markdown as objects stacked down a column: text boxes, a table per pipe table, a code
        listing per ``` fence, a styled block per callout (`> [!theorem] Title`). Optional `x`, `y`,
        `width`, `fontSize`. Returns the new ids."""
        return self.run("slide.addMarkdown", slide=slide, markdown=markdown, **column)["ids"]

    def set_notes(self, slide: str, notes: str | None) -> None:
        """Set a slide's speaker notes (Markdown with `$…$` math), or remove them with None."""
        self.run("slide.setNotes", id=slide, notes=notes)

    def apply_style(self, slide: str, ids: list[str], style: str | None) -> None:
        """Link objects to the theme's named style (theme.json › styles), or unlink them with None."""
        self.run("object.applyStyle", slide=slide, ids=ids, style=style)

    def make_symbol(self, slide: str, ids: list[str], name: str) -> dict[str, str]:
        """Make a symbol from objects; an instance takes their place. Returns {'symbol': id, 'id': instance id}."""
        return self.run("symbol.create", slide=slide, ids=ids, name=name)

    def place_symbol(self, slide: str, symbol: str, **box: float) -> str:
        """Put an instance of a symbol on a slide (optional x, y, width, height in pt); returns its id."""
        return self.run("symbol.place", slide=slide, symbol=symbol, **box)["id"]

    def set_symbol_text(self, slide: str, instance: str, child: str, text: str | None) -> None:
        """Replace the text of a symbol's text box or shape in one instance (Markdown), or restore it with None."""
        self.run("symbol.setText", slide=slide, id=instance, child=child, text=text)

    def merge(
        self,
        slide: str,
        rows: Any = None,
        *,
        source: str | None = None,
        key: str | None = None,
        copies: str | None = None,
    ) -> dict[str, Any]:
        """Make `slide` a data-merge template: one child slide per row, `{{column}}` placeholders filled.

        `rows` is a list of dicts or a pandas DataFrame; without it, `source` (a CSV/TSV file relative
        to the deck folder) is read by the app or `combodeck refresh`. `key` names the column that
        names the slides, `copies` the column saying how many slides a row makes. Returns
        `{ids, added, removed}`.
        """
        args: dict[str, Any] = {"id": slide}
        if rows is not None:
            records = rows.to_dict("records") if hasattr(rows, "to_dict") else list(rows)
            args["rows"] = [{str(k): _cell(v) for k, v in r.items()} for r in records]
        if source is not None:
            args["source"] = source
        if key is not None:
            args["key"] = key
        if copies is not None:
            args["copies"] = copies
        return self.run("slide.merge", **args)


def _cell(value: Any) -> str | int | float | bool | None:
    """A merge value as JSON: numbers and text as they are, anything else (numpy, dates) as text."""
    if value is None or isinstance(value, (str, bool, int, float)):
        return None if isinstance(value, float) and value != value else value  # NaN → empty
    return str(value)


class Batch:
    """Commands collected by `Deck.batch()`; `results` is filled in when the block ends."""

    def __init__(self) -> None:
        self.steps: list[dict[str, Any]] = []
        self.results: list[Any] = []

    def run(self, command: str, /, **args: Any) -> None:
        self.steps.append({"command": command, "args": args})
