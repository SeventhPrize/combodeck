# Install ComboDeck on Windows

The installer is for 64-bit Windows on Intel and AMD processors.

## Install

1. Open the [Releases page](https://github.com/SeventhPrize/combodeck/releases). Under the newest
   release, open **Assets** and download the file that ends in `.exe`, such as
   `ComboDeck-Setup-1.0.0.exe`. If your browser warns that the file is not commonly downloaded,
   choose to keep it.
2. Double-click the file in your Downloads folder.
3. Windows may show a blue window that says **Windows protected your PC**, because the installer
   is not signed with a paid certificate. Click **More info**, then **Run anyway**. If Smart App
   Control is turned on in Windows Security, Windows may block the installer with no **Run anyway**
   button, because the installer is not signed.
4. On **Choose Installation Options**, keep **Only for me**.
5. Read the license and click **I Agree**, then follow the remaining steps.

The installer needs no administrator rights. It installs ComboDeck for your user account only,
adds ComboDeck to the Start menu and the desktop, and makes `.cdh` files (ComboDeck decks) open in
ComboDeck when you double-click them.

## Open ComboDeck

Click **ComboDeck** in the Start menu or on the desktop, or double-click a `.cdh` file.

## Show PDF figures

ComboDeck shows PDF figures with the program `pdftocairo`, which Windows does not include. Install
[MiKTeX](https://miktex.org/download), which includes `pdftocairo`, then close and reopen
ComboDeck. Pictures in other formats, such as PNG, JPEG and SVG, need nothing extra.

## Update

ComboDeck does not update itself. To update, download the newer installer from the Releases page
and run it.

## Uninstall

Open **Settings › Apps › Installed apps**, find **ComboDeck**, and choose **Uninstall**. Your decks
and settings stay.

## Optional: install LaTeX

ComboDeck draws equations by itself, so you need LaTeX only for the extras listed in
[Optional: LaTeX](../../README.md#optional-latex). For those extras, install
[MiKTeX](https://miktex.org/download), then close and reopen ComboDeck. MiKTeX also includes
`pdftocairo`, the program ComboDeck uses to turn compiled LaTeX into pictures.
