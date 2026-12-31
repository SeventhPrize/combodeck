# Files and Sharing

This page shows how ComboDeck saves a deck, how to open and share one, which files outside the deck
it may read, and how to work on a deck with other programs. This guide has no example slides.

## Save a deck

ComboDeck saves every change as you make it. **File**, in the top-left corner, shows where the deck
is saved. To save only when you press Ctrl+S, untick **AutoSave** in **File**.

A deck is saved in one of two forms:

| Form | What it is | Good for |
|---|---|---|
| A `.cdh` file | One file that holds the whole deck: its slides, pictures and settings. | Most decks: sending by email, keeping in a synced folder |
| A deck folder (`.combodeck`) | A folder of plain text files, one for each slide, beside the deck's pictures. | Keeping a deck in git, and editing it with scripts or AI assistants |

The two hold the same deck. A `.cdh` file is a deck folder packed into a zip file, so either form
can become the other.

| To do this | Do this |
|---|---|
| Save the deck under a new name, as a `.cdh` file | **File › Save As** (Ctrl+Shift+S) |
| Save the deck as a deck folder | **File › Save as Folder** |
| Save a `.cdh` copy and keep working on this deck | **File › Save a Copy** |
| Open the folder that holds the deck | **File › Show Deck Folder** |

While a `.cdh` deck is open, a small lock file named `.~lock.<name>.cdh#` sits beside it. Another
window, or another computer that shares the folder, asks before opening the same deck. If
ComboDeck stops before it saves, it offers to recover your changes when you next open the deck.

## Open a deck

**File › Open** (Ctrl+O) opens a `.cdh` file or a deck folder, and **File › Open Recent** lists the
decks you opened or saved last. A deck opens in a new window, unless the window holds nothing yet.
Ctrl+N starts a new deck in a new window, which is saved once you choose a place for it with
**Save As**. Installed with the Windows installer or the Linux `.deb` package, ComboDeck opens a
`.cdh` file on a double-click.

## Share a deck

A `.cdh` file holds everything the slides show, so you can send it as it is. Copies of live
pictures, live tables and compiled LaTeX are kept in the deck, so it looks the same on a computer
without your figure files or LaTeX.

To share a deck with someone who does not use ComboDeck, export it as a PDF (see
[Presenting](presenting.md#export-the-deck)).

A theme file or a `project.toml` that sits beside the deck is not inside it. Send it along when
the other person should edit with it, or keep the theme in the deck with **Keep the theme in this
deck** in **Home › Theme**.

## Trusted Folders

A slide deck reads the files in its own folder. A file elsewhere, such as a live picture in
`../figures/`, a shared theme or a paper's `project.toml`, is read only from a folder you trusted on
this computer. This keeps a deck someone sends you from copying your own files into itself.

When a deck uses a file from outside its folder, the slide shows the copy saved in the deck, and a
bar above the slide names the file. **Trust Folder** trusts the folder that holds the files the
deck uses, and ComboDeck reads them at once. **Choose Folder** lets you pick a different folder,
such as a project folder one level up. ComboDeck does not offer Trust Folder for a folder that is
hidden (such as `.ssh`), sits directly in your home folder (such as Documents), or belongs to the
system: choose a folder yourself there. A file you choose yourself in ComboDeck, in an Insert
dialog or by dropping it on a slide, is trusted on its own for that deck and never needs a folder.

**File › Trusted Folders** lists the folders you trusted and the files you chose for this deck, and
removes them. The folders apply to every deck on this computer, and the list is never saved in a
deck. A deck whose `project.toml` chooses LuaLaTeX runs it only when the deck is in a trusted
folder, since LuaLaTeX can read any file on the computer. Trust the smallest folder that holds what
your decks use: trusting your whole home folder lets any deck read any file in it.

## Edit a deck from outside ComboDeck

A deck folder is plain JSON, one file for each slide, so a script, a text editor or an AI assistant
can change it. Any program can edit a deck's files, whether or not AI features are on.

- A **deck folder** that is open in ComboDeck picks up outside edits as they are saved, and merges
  them with yours, slide by slide. If ComboDeck and another program change the same slide within a
  fraction of a second, the last change wins.
- A **`.cdh` file** that is open in ComboDeck takes in a new version that another program saves
  over it, such as a sync service or the `combodeck` command. Changing a `.cdh` file means
  rewriting the whole zip file, so for edits from outside, a deck folder is easier.
- With AI features on, an AI assistant edits the open deck through ComboDeck instead, under the
  **AI Edits** setting (see [Review and AI](review.md#ai-features)).

The deck format, with every object and setting, is described in [The deck format](../format.md).

## Use the command line

The `combodeck` command checks, changes and exports decks from a terminal, for example in a script
that rebuilds a PDF after your figures change. It runs from a copy of ComboDeck's source code, as
`pnpm combodeck <command>`.

| Command | What it does |
|---|---|
| `combodeck check <deck>` | Checks the deck's files for mistakes. |
| `combodeck apply <deck> <script.json>` | Runs a list of commands on the deck. |
| `combodeck refresh <deck>` | Reads live pictures, live tables and live values from their files again. |
| `combodeck export <deck>` | Exports a PDF, print sheets or vector files. |
| `combodeck render <deck> --png` | Saves each slide as a PNG picture. |
| `combodeck pack` and `unpack` | Turn a deck folder into a `.cdh` file, and back. |

Every command and its options are listed in [The combodeck command](../format.md#the-combodeck-command).
