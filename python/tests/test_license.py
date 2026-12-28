"""The Python package carries its own copies of the repository's LICENSE and NOTICE (decision 0048),
so a wheel or sdist built from `python/` includes them. The copies must match the originals."""

from __future__ import annotations

import unittest
from pathlib import Path

PYTHON_DIR = Path(__file__).resolve().parents[1]
REPO_DIR = PYTHON_DIR.parent


class LicenseCopiesTest(unittest.TestCase):
    def test_copies_match_the_repository(self) -> None:
        for name in ("LICENSE", "NOTICE"):
            with self.subTest(file=name):
                self.assertEqual(
                    (PYTHON_DIR / name).read_bytes(),
                    (REPO_DIR / name).read_bytes(),
                    f"python/{name} differs from {name}: copy it again",
                )


if __name__ == "__main__":
    unittest.main()
