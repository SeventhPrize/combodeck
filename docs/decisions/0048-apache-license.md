# 0048 — Apache License 2.0, with a NOTICE file

## Context

ComboDeck was public under the MIT License. A closed or commercial license is not realistic: the
project was built in days, and anyone could rebuild it as open source. What the user wants to keep is
credit: a fork or a product built on ComboDeck should say where it came from.

## Options

- **MIT (the old license).** Credit is a copyright line in a file nobody opens.
- **MPL-2.0.** Changes to ComboDeck's own files must stay open, but credit is no stronger than MIT.
- **GPL-3.0 or AGPL-3.0.** Strong copyleft protects little against a rebuild from scratch, makes many
  users wary, and conflicts with citeproc-js's CPAL option.
- **CPAL-1.0.** A credit on the screen of every fork, but rarely used and GPL-incompatible.
- **Apache-2.0 (chosen).** Every redistribution, changed or not, must pass on the text of `NOTICE`
  (§4d), and changed files must say so (§4b). It adds an explicit patent grant (§3) and states that
  the license gives no right to the ComboDeck name (§6). It stays permissive, so nobody is put off.

## Choice

`LICENSE` holds the Apache License 2.0 text and `NOTICE` the attribution: the name, the copyright
holder (George Lyu) and the repository. Every `package.json` and `python/pyproject.toml` say
`Apache-2.0`.

The switch applies from the commit that makes it. Commits up to `0ba8787` were published under MIT,
and anyone who has them keeps those terms; the README says so. George Lyu is the only human author,
so no one else's permission was needed.

The About popup (the header's logo) gives the copyright from `NOTICE` and the license's name from
`LICENSE`, read at build time, and links to both files and the source on GitHub. It does not show the
license text itself: the user found a License tab intimidating, and as the licensor ComboDeck owes
its own users no copy in the app. Its Acknowledgements tab is built from `THIRD_PARTY_NOTICES.md`. The build also bundles the
full license text of every package the app ships (`packages/app/scripts/thirdPartyLicenses.mjs`),
which the MIT, BSD, Apache and OFL licenses require to travel with the app and which Vite's bundling
would otherwise drop.

## Before distributing the app: licence checklist

A prelaunch review (December 2026) checked every package the app ships against its license. Every
installer or other built copy of the app that leaves this machine must carry:

1. ComboDeck's `LICENSE` and `NOTICE`.
2. `third-party-licenses.txt` (the build writes it to `out/renderer/`). It holds every shipped
   package's license and notice files, the standard MIT and Apache texts for packages that ship
   none, Adobe's copyright notice for the Source fonts (Fontsource's license files name Google Inc.
   instead), and for citeproc-js the full CPAL text and the notice that its source is available and
   where (CPAL §3.6).
3. Electron's `LICENSE` and `LICENSES.chromium.html` (Chromium, Node.js and the libraries they
   bundle, including FFmpeg under the LGPL as a separate library). electron-builder includes both by
   default; keep them.
4. The packages the main process loads from `node_modules` at run time, copied whole with their
   own license files. Since the installers (decision 0052) that is only `node-pty`; `chokidar` and
   `pdf-lib` are bundled, and their licenses are in `third-party-licenses.txt`.
   `packages/app/scripts/checkPackage.mjs` checks this list on a packaged app.

And:

- Keep citeproc-js unmodified. A patch would have to be published under the CPAL with a dated
  description of the change.
- The repository's default branch (`main`) must hold the Apache `LICENSE` and `NOTICE` before any
  release, since the About popup links to them there.
- Re-run the review when a dependency is added or upgraded: `THIRD_PARTY_NOTICES.md` by hand, and
  the build regenerates `third-party-licenses.txt`.
- The Python package carries its own copies of `LICENSE` and `NOTICE` (a test checks they match),
  so a wheel built from `python/` includes them.
