# Build and run ComboDeck from source

Skip this guide unless you want to change ComboDeck, or cannot use an installer. Running from
source needs a terminal, and works on Windows and Linux.

## Prerequisites

- [Git](https://git-scm.com/)
- [Node.js](https://nodejs.org/) 26 or later
- pnpm 12. With Node.js installed, run `npm install --global pnpm@12.30.1`. On Linux, if this
  command fails with a permission error, run it again with `sudo` in front.
- On Linux, a C++ compiler and Python, because `pnpm install` compiles one package (`node-pty`).
  On Ubuntu, Debian or Linux Mint, run `sudo apt install build-essential python3`.
- On Linux, Poppler's `pdftocairo`, which ComboDeck uses to show PDF figures. On Ubuntu, Debian or Linux
  Mint, run `sudo apt install poppler-utils`.

## Build and start

Run each command in a terminal, one at a time.

1. Download the source code:

   ```sh
   git clone https://github.com/SeventhPrize/combodeck.git
   ```

2. Go into its folder:

   ```sh
   cd combodeck
   ```

3. Install the packages ComboDeck uses:

   ```sh
   pnpm install
   ```

4. Build the app:

   ```sh
   pnpm build
   ```

5. Start the app. The first start downloads Electron, the framework ComboDeck runs in, so it needs
   an internet connection.

   ```sh
   pnpm start
   ```

On Ubuntu 24.04 and later, and possibly on Linux Mint 22 and later, the app may fail to start
with an error about its sandbox. These systems block the user namespaces that the app's built-in
browser engine needs, unless an AppArmor profile (a system setting) allows them, and only the
`.deb` package installs that profile. To allow them until the next restart, run
`sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0`. This setting applies to every
program on the computer, not only ComboDeck.

To open a deck, add its full path after `pnpm start`, such as
`pnpm start /home/me/talks/seminar.cdh`.

## Update

Run `git pull`, then `pnpm install` and `pnpm build` again.

## Windows shortcuts

To start a source copy from the Start menu and the desktop, and to open `.cdh` files on a
double-click, run this once in PowerShell from the `combodeck` folder:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\windows\install-launcher.ps1
```

The shortcuts rebuild the app first whenever the source code has changed. To remove them, run
`scripts\windows\uninstall-launcher.ps1` the same way. Remove them before you install ComboDeck
with the installer, so that the Start menu does not list ComboDeck twice.

## Build the installers

`pnpm dist` builds the installers for the computer you are on, into `packages/app/dist/`.

## Optional: install LaTeX

ComboDeck draws equations by itself, so you need LaTeX only for the extras listed in
[Optional: LaTeX](../../README.md#optional-latex). Install it as the guide for your system says:
[Windows](windows.md#optional-install-latex),
[Ubuntu, Debian and Linux Mint](ubuntu-debian.md#optional-install-latex), or
[other Linux](appimage.md#optional-install-latex).

## Scripts and AI assistants

A source copy also runs the `combodeck` command (`pnpm combodeck <command>`), which checks, changes,
refreshes and exports decks, and its MCP server for AI assistants. Both are described in
[The deck format](../format.md#the-combodeck-command).
