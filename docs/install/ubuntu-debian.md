# Install ComboDeck on Ubuntu, Debian or Linux Mint

On Ubuntu, Debian and Linux Mint, install ComboDeck from its `.deb` package. On Ubuntu 24.04 and
later, use the `.deb` package rather than the AppImage. These versions of Ubuntu require an
AppArmor profile (a system setting) for the app's built-in browser engine, and only the `.deb`
package installs that profile. Linux Mint 22 and later are built on Ubuntu 24.04, so use the `.deb`
package there too.

The package is for 64-bit Intel and AMD processors.

## Install

1. Open the [Releases page](https://github.com/SeventhPrize/combodeck/releases). Under the newest
   release, open **Assets** and download the file that ends in `.deb`, such as
   `combodeck_1.0.0_amd64.deb`.
2. Open a terminal. On Ubuntu and Linux Mint, press Ctrl+Alt+T.
3. Type this command, with your file's name, and press Enter. It asks for your password.

   ```sh
   sudo apt install ~/Downloads/combodeck_1.0.0_amd64.deb
   ```

   The command may print a note that the download "is performed unsandboxed as root". This note is
   normal when you install a file from your own folders.

On Linux Mint, you can instead double-click the `.deb` file to open it in the package installer.

The package adds ComboDeck to the applications menu, makes `.cdh` files open in ComboDeck on a
double-click, and puts a `combodeck` command on the PATH that starts the app. It also installs
`poppler-utils`, which ComboDeck needs to show PDF figures. If PDF figures do not show, run
`sudo apt install poppler-utils`.

## Open ComboDeck

Choose **ComboDeck** in the applications menu (it is in the Office category), or double-click a
`.cdh` file.

## Update

Download the newer `.deb` file and run the same command with its name.

## Uninstall

Run this command. Your decks and settings stay.

```sh
sudo apt remove combodeck
```

## Optional: install LaTeX

ComboDeck draws equations by itself, so you need LaTeX only for the extras listed in
[Optional: LaTeX](../../README.md#optional-latex). For those extras, run this command:

```sh
sudo apt install texlive-latex-extra texlive-science
```

The first package holds the `standalone` class that ComboDeck compiles LaTeX boxes with, and TikZ.
The second holds the `algorithm` and `algpseudocode` packages. The extras also need `pdftocairo`,
from `poppler-utils`, which the `.deb` package has already installed.
