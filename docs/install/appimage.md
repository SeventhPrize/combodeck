# Run ComboDeck as an AppImage on Linux

An AppImage is a single file that runs without installing. Use it on Linux distributions other than
Ubuntu, Debian and Linux Mint. On Ubuntu 24.04 and later, install the `.deb` package instead (see
[Install ComboDeck on Ubuntu, Debian or Linux Mint](ubuntu-debian.md)), because the AppImage
cannot install the AppArmor profile (a system setting) that these versions of Ubuntu require for
the app's built-in browser engine.

The AppImage is for 64-bit Intel and AMD processors.

## Run

1. Open the [Releases page](https://github.com/SeventhPrize/combodeck/releases). Under the newest
   release, open **Assets** and download the file that ends in `.AppImage`, such as
   `ComboDeck-1.0.0-x86_64.AppImage`.
2. Allow the file to run as a program. In most file managers, right-click the file, choose
   **Properties**, and turn on the option to run it as a program. In a terminal, run:

   ```sh
   chmod +x ~/Downloads/ComboDeck-1.0.0-x86_64.AppImage
   ```

3. Double-click the file to open ComboDeck.

If the file does not open, your distribution may need the FUSE 2 library, often packaged as
`libfuse2`, which AppImages use.

The AppImage does not add ComboDeck to the applications menu, and does not make `.cdh` files open
on a double-click.

## Show PDF figures

ComboDeck shows PDF figures with the program `pdftocairo`, from Poppler. Install your
distribution's Poppler tools, often packaged as `poppler-utils`.

## Update and uninstall

To update, download the newer AppImage, allow it to run as a program as in step 2 of
[Run](#run), and delete the old one. To uninstall, delete the file. Your
decks and settings stay.

## Optional: install LaTeX

ComboDeck draws equations by itself, so you need LaTeX only for the extras listed in
[Optional: LaTeX](../../README.md#optional-latex). For those extras, install TeX Live from your
distribution's packages, including its extra LaTeX packages (for the `standalone` class and TikZ)
and its science packages (for `algorithm` and `algpseudocode`). The extras also need Poppler (see
[Show PDF figures](#show-pdf-figures)).
