# 0052 — Installers for Windows and Linux

## Context

Until v1, ComboDeck ran from a copy of the repository: `pnpm build` and `pnpm start`, or the
Windows launcher of decision 0036, which runs Electron on the built sources and rebuilds them when
they are stale. v1 needs installers a user can download and run, without Node, pnpm or a build.
The user's choices: no auto-update, no paid code signing, the README explains both the installers
and running from a clone; the details are left to the implementer.

## Options

- **electron-builder (chosen)** makes an NSIS installer for Windows and an AppImage and a `.deb` for
  Linux from one configuration file, sets Electron's fuses, and registers file types. It is the
  most used packager for Electron apps.
- **Electron Forge** with its makers (Squirrel.Windows, deb, rpm). Squirrel installs without
  asking where and is built around auto-update, which v1 does not have.
- **Hand-made packages** (a zip, a `.desktop` file): less to depend on, but every file association,
  uninstaller and Linux package detail would be ours to get right.

## Choice

**Packages.** `packages/app/electron-builder.yml`:

- **Windows:** an NSIS installer, `ComboDeck-Setup-<version>.exe`, per user (no administrator
  rights, always under `%LOCALAPPDATA%\Programs`), with Start-menu and
  desktop shortcuts, the Apache license page, and `.cdh` files opening in ComboDeck with their own
  icon (`resources/file.ico`). Unsigned: SmartScreen warns on first run, and the README says how to
  get past it. No block map, since there is no auto-update.
- **Linux:** an AppImage (any distribution) and a `.deb` (Debian, Ubuntu). Both carry the desktop
  entry (category Office) and the `.cdh` MIME type `application/vnd.combodeck+zip`. The `.deb`
  recommends `poppler-utils` (`pdftocairo`, for LaTeX boxes and PDF figures) and suggests
  `texlive-latex-extra` and `texlive-science`, which are large. (`texlive-latex-recommended`, suggested
  at first, lacks the `standalone` class that LaTeX boxes compile with.) It installs electron-builder's AppArmor profile, which
  Ubuntu 24.04 and later need for Chromium's sandbox; an AppImage gets none, so the README points
  Ubuntu users to the `.deb`. The `.deb` needs a project URL, so the app's `package.json` gives
  `homepage` (the first release build failed without it). `desktopName` (`combodeck.desktop`) with
  `syncDesktopName` names the desktop entry after the window class Electron gives the app, so Linux
  desktops show its icon for the running window.
- **Versions:** the app is 1.0.0, and so are the MCP server and the Python SDK. A release tag
  `v<version>` must match `packages/app/package.json` (the workflow checks).

**What the app holds.** Everything the main process uses is bundled into `out/main` (now also
chokidar and pdf-lib; pdf-lib loads on the first PDF export). The only package left in
`node_modules` is `node-pty`, whose native part is unpacked beside the archive (`app.asar.unpacked`).
Its Windows binaries are prebuilt for Node-API, so they need no rebuild for Electron
(`npmRebuild: false`); on Linux, `pnpm install` compiles it, also for Node-API.

**The CLI travels with the app.** The AI features start the MCP server by running the `combodeck`
CLI with the app's own executable as Node (`ELECTRON_RUN_AS_NODE`). An installed app has no
workspace to run it from, so the build bundles the CLI into one file (`cli.vite.config.mts` →
`out/cli/combodeck.mjs`), unpacked beside the archive; `ai.ts` runs that copy when the app is
packaged and the sources otherwise. Its packages' licenses join `third-party-licenses.txt`.

**Electron's fuses**, switches compiled into the executable:

| Fuse | Setting | Why |
|---|---|---|
| `runAsNode` | on | The MCP server runs as above. Turning it off would need a second program. |
| `enableNodeOptionsEnvironmentVariable` | off | `NODE_OPTIONS` cannot inject code into the app. |
| `enableNodeCliInspectArguments` | off | `--inspect` cannot attach a debugger to the installed app. |
| `onlyLoadAppFromAsar` | on | The app loads only from its archive, not from a planted `app` folder. |
| `enableEmbeddedAsarIntegrityValidation` | on | The archive must match the hash in the executable (Windows). |
| `enableCookieEncryption` | on | Cookies, if any, are encrypted with the system's key store. |
| `grantFileProtocolExtraPrivileges` | on | The page is served from `file://` and loads module scripts. |

Developer tools stay closed in the installed app (Ctrl+Shift+I works only from the sources).

**License files** (decision 0048's checklist) sit beside the program: `LICENSE.ComboDeck.txt`,
`NOTICE.ComboDeck.txt`, `third-party-licenses.txt`, and Electron's `LICENSE.electron.txt` and
`LICENSES.chromium.html`. `scripts/checkPackage.mjs` checks them, and that the archive holds the
built app and no `node_modules` but `node-pty`.

**The data folder** is named for the product: `%APPDATA%\ComboDeck` on Windows, `~/.config/ComboDeck`
on Linux (`productName` in `package.json`). Earlier builds used the package name,
`@combodeck/app`; the first start moves that folder over, so settings, recent decks, AI consents
and Trusted Folders carry on. Uninstalling leaves the data folder.

**Storage housekeeping** (`src/main/housekeeping.ts`), five seconds after start: `.cdh` working
copies that no running window owns (an `owner` file names the process) and nobody touched for a
week; Chromium's web and code caches once past 50 MB (`--disk-cache-size` caps the web cache as it
fills); and `combodeck-*` folders in the temp folder with nothing changed for a day (a week for the
AI features' MCP configuration folders, which a running assistant may still read).

**Releases.** `.github/workflows/release.yml` runs on a `v*` tag: Ubuntu builds the AppImage and
`.deb`, Windows builds the installer, each checks its packaged app (`checkPackage.mjs`) and
smoke-runs it (`smokePackage.mjs`: the demo deck renders with its equations, and the bundled CLI
answers). The installers and `SHA256SUMS.txt` go on a **draft** release; the user publishes it.
`pnpm --filter @combodeck/app dist` builds this platform's installers locally.

**From source.** The README's "Build and run from source" stays, for computers where an installer
cannot run. The launcher scripts of decision 0036 stay for that case too: the installers replace
them for everyone else, and uninstalling the launcher (`uninstall-launcher.ps1`) before installing
avoids two Start-menu entries.

## Later

- New and Open still start a second copy of the app, one deck per process (decision 0034). One
  process with a window per deck would open the second deck faster.
- On Linux the `.deb` puts the app on the PATH as `combodeck`, the same name the CLI has in the
  documentation (`pnpm combodeck`). The installed app could answer CLI commands itself.
- Code signing, auto-update, an `.rpm`, and arm64 builds, when someone asks.

## Second review (December 2026)

- Housekeeping never removes a working copy holding unsaved changes: opening its deck offers to
  recover them, however old. The `owner` file is written before the Recover question, so a second
  window's housekeeping cannot remove the copy while the question waits.
- On Linux, where `/tmp` is shared, housekeeping removes only `combodeck-*` folders this user owns
  and no one else may open (as `mkdtemp` makes them). Another user's planted folder is skipped, so
  it cannot swap in a link while the folder is deleted.
- New and Open start the AppImage only when this process runs from it (`APPDIR` holds the
  executable); an error starting the new window is reported instead of ending the app.
- If the old data folder cannot be moved (another copy of the app holds it), the app uses it for
  that run and tries again next time.
- The Windows installer no longer offers to change the folder: a folder chosen outside the user's
  profile (`C:\ComboDeck`) may be writable by every user of the computer.
- The release workflow pins its actions to commits and leaves no token in the checkout.
