"""How a Deck talks to ComboDeck: the app's local API, or the `combodeck` command on the files.

Neither re-implements deck logic (rule 1 in CLAUDE.md): the app or the CLI runs every command.
"""

from __future__ import annotations

import json
import os
import shlex
import shutil
import subprocess
import tempfile
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path
from typing import Any

API_VERSION = 1


class ComboDeckError(Exception):
    """A command was refused or failed; the deck is unchanged."""


def state_dir() -> Path:
    env = os.environ.get("COMBODECK_STATE_DIR")
    return Path(env) if env else Path.home() / ".combodeck"


def _same_deck(a: str, b: str) -> bool:
    def norm(p: str) -> str:
        r = os.path.normpath(os.path.abspath(p)).rstrip("\\/")
        return r if os.name != "nt" else r.lower()

    return norm(a) == norm(b)


def _instances() -> list[dict[str, Any]]:
    folder = state_dir() / "instances"
    if not folder.is_dir():
        return []
    out = []
    for file in folder.glob("*.json"):
        try:
            info = json.loads(file.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if info.get("api") == API_VERSION and isinstance(info.get("port"), int) and isinstance(info.get("token"), str):
            out.append(info)
    return out


def find_app(deck: str | os.PathLike[str] | None = None) -> "AppBackend | None":
    """The running app with `deck` open (or, with no deck named, the only one running)."""
    candidates = []
    for info in _instances():
        # A .cdh open in the app is advertised as `file`; `deck` is then its working copy.
        named = [p for p in (info.get("deck"), info.get("file")) if isinstance(p, str)]
        if deck is not None and not any(_same_deck(p, os.fspath(deck)) for p in named):
            continue
        backend = AppBackend(info)
        if backend.alive():
            candidates.append(backend)
    if deck is not None:
        return candidates[0] if candidates else None
    return candidates[0] if len(candidates) == 1 else None


class AppBackend:
    """The local API of a running ComboDeck window (decision 0017)."""

    mode = "app"

    def __init__(self, info: dict[str, Any]):
        self.port: int = info["port"]
        self._token: str = info["token"]
        self.deck_dir: str | None = info.get("deck")

    def _request(self, method: str, path: str, body: Any = None, timeout: float = 120) -> tuple[str, bytes]:
        data = None if body is None else json.dumps(body).encode("utf-8")
        req = urllib.request.Request(f"http://127.0.0.1:{self.port}/v{API_VERSION}/{path}", data=data, method=method)
        req.add_header("Authorization", f"Bearer {self._token}")
        if data is not None:
            req.add_header("Content-Type", "application/json")
        try:
            with urllib.request.urlopen(req, timeout=timeout) as res:
                return res.headers.get("Content-Type", ""), res.read()
        except urllib.error.HTTPError as e:
            text = e.read().decode("utf-8", "replace")
            try:
                message = json.loads(text).get("error", text)
            except ValueError:
                message = text
            raise ComboDeckError(message) from None

    def _json(self, method: str, path: str, body: Any = None) -> Any:
        return json.loads(self._request(method, path, body)[1].decode("utf-8"))

    def alive(self) -> bool:
        try:
            self._request("GET", "status", timeout=2)
            return True
        except (OSError, ComboDeckError):
            return False

    def status(self) -> dict[str, Any]:
        return self._json("GET", "status")

    def outline(self) -> list[dict[str, Any]]:
        return self._json("GET", "slides")

    def deck(self) -> dict[str, Any]:
        return self._json("GET", "deck")

    def slide(self, slide_id: str) -> dict[str, Any]:
        return self._json("GET", f"slides/{urllib.parse.quote(slide_id, safe='')}")

    def png(self, slide_id: str, dpi: int) -> bytes:
        return self._request("GET", f"slides/{urllib.parse.quote(slide_id, safe='')}/png?dpi={int(dpi)}")[1]

    def apply(self, steps: list[dict[str, Any]], label: str | None, human: bool) -> list[Any]:
        body: dict[str, Any] = {"steps": steps}
        if label:
            body["label"] = label
        if human:
            body["human"] = True
        return [r.get("result") for r in self._json("POST", "commands", body)["results"]]

    def refresh(self, ids: list[str] | None) -> list[dict[str, Any]]:
        return self._json("POST", "refresh", {"ids": ids} if ids else {})["objects"]

    def selection(self) -> dict[str, Any]:
        return self._json("GET", "selection")

    def select(self, slide: str, objects: list[str]) -> dict[str, Any]:
        return self._json("POST", "selection", {"slide": slide, "objects": objects})

    def check(self) -> dict[str, Any]:
        return self._json("GET", "check")

    def commands(self) -> list[dict[str, Any]]:
        return self._json("GET", "commands")


def _installed_app_cli(exe: str) -> list[str] | None:
    """The CLI bundled with an installed ComboDeck app, if `exe` is that app's executable.

    The Linux package puts the app itself on PATH as `combodeck` (decision 0052), so running it would
    open a window. Its bundled CLI is run by the same executable as Node (`ELECTRON_RUN_AS_NODE`), as
    the app's AI features do. Returns None when `exe` is not the app (a real `combodeck` command),
    and [] when it is the app but has no bundled CLI.
    """
    real = Path(exe).resolve()
    resources = real.parent / "resources"
    if not (resources / "app.asar").is_file():
        return None
    script = resources / "app.asar.unpacked" / "out" / "cli" / "combodeck.mjs"
    return [str(real), str(script)] if script.is_file() else []


def cli_command() -> list[str]:
    """How to run the `combodeck` command: `COMBODECK_CLI`, `combodeck` on PATH (the command, or the
    CLI bundled with an installed app), or this checkout's."""
    env = os.environ.get("COMBODECK_CLI")
    if env:
        return shlex.split(env, posix=os.name != "nt")
    found = shutil.which("combodeck")
    if found:
        bundled = _installed_app_cli(found)
        if bundled is None:
            return [found]
        if bundled:
            return bundled
    script = Path(__file__).resolve().parents[2] / "packages" / "cli" / "bin" / "combodeck.mjs"
    node = shutil.which("node")
    if script.is_file() and node:
        return [node, str(script)]
    raise ComboDeckError("cannot find the combodeck command: put it on PATH or set COMBODECK_CLI")


def run_cli(args: list[str], stdin: str | None = None) -> subprocess.CompletedProcess[str]:
    """Run the `combodeck` command. An installed app's executable runs its bundled CLI as Node; the
    CLI removes `ELECTRON_RUN_AS_NODE` again before it starts Electron to draw pictures."""
    env = {**os.environ, "ELECTRON_RUN_AS_NODE": "1"}
    return subprocess.run([*cli_command(), *args], input=stdin, capture_output=True, text=True, encoding="utf-8", env=env)


class FileBackend:
    """A deck on disk, changed through the `combodeck` command."""

    mode = "files"

    def __init__(self, deck_dir: str | os.PathLike[str]):
        self.deck_dir = os.path.abspath(os.fspath(deck_dir))

    def _run(self, *args: str, stdin: str | None = None) -> str:
        proc = run_cli(list(args), stdin=stdin)
        if proc.returncode != 0:
            raise ComboDeckError((proc.stderr or proc.stdout).strip() or f"combodeck {args[0]} failed")
        return proc.stdout

    def _json(self, *args: str, stdin: str | None = None) -> Any:
        return json.loads(self._run(*args, stdin=stdin))

    def status(self) -> dict[str, Any]:
        outline = self.outline()
        return {"app": None, "deck": self.deck_dir, "slides": len(outline)}

    def outline(self) -> list[dict[str, Any]]:
        return self._json("outline", self.deck_dir)

    def deck(self) -> dict[str, Any]:
        if self.deck_dir.lower().endswith(".cdh"):
            # A .cdh is the bundle folder zipped (decision 0044).
            with zipfile.ZipFile(self.deck_dir) as z:
                deck = json.loads(z.read("deck.json").decode("utf-8"))
        else:
            deck = json.loads((Path(self.deck_dir) / "deck.json").read_text(encoding="utf-8"))
        deck["slides"] = [self.slide(s["id"]) for s in self.outline()]
        return deck

    def slide(self, slide_id: str) -> dict[str, Any]:
        return self._json("outline", self.deck_dir, "--slide", slide_id)

    def png(self, slide_id: str, dpi: int) -> bytes:
        with tempfile.TemporaryDirectory(prefix="combodeck-") as out:
            self._run("render", self.deck_dir, "--png", "-o", out, "--dpi", str(int(dpi)), "--slides", slide_id, "--no-refresh")
            files = sorted(Path(out).glob("*.png"))
            if not files:
                raise ComboDeckError(f"slide {slide_id} did not render")
            return files[0].read_bytes()

    def apply(self, steps: list[dict[str, Any]], label: str | None, human: bool) -> list[Any]:
        args = ["apply", self.deck_dir, "-"] + (["--human"] if human else [])
        return [r.get("result") for r in self._json(*args, stdin=json.dumps(steps))["results"]]

    def refresh(self, ids: list[str] | None) -> list[dict[str, Any]]:
        reports = self._json("refresh", self.deck_dir, "--json")
        # Data-merge and live-value reports belong to the deck, not to one object, so they have no id.
        out = [
            {"id": r["id"], "type": {"picture": "image"}.get(r["kind"], r["kind"]), "status": r["status"], **({"message": r["error"]} if r.get("error") else {})}
            for r in reports
            if "id" in r
        ]
        return [r for r in out if not ids or r["id"] in ids]

    def selection(self) -> dict[str, Any]:
        raise ComboDeckError("the deck is not open in ComboDeck, so nothing is selected")

    def select(self, slide: str, objects: list[str]) -> dict[str, Any]:
        raise ComboDeckError("the deck is not open in ComboDeck")

    def check(self) -> dict[str, Any]:
        proc = run_cli(["check", self.deck_dir, "--json"])
        try:
            r = json.loads(proc.stdout)
        except ValueError:
            raise ComboDeckError(proc.stderr.strip() or "combodeck check failed") from None
        return {"errors": r["errors"], "warnings": r["warnings"], "findings": r["lint"]}

    def commands(self) -> list[dict[str, Any]]:
        return self._json("commands", "--json")
