# Security

ComboDeck is a desktop slide editor for one person on their own computer. It has no server, no
accounts and no telemetry. This page says what it protects you from, what it leaves to you, and how
to report a problem.

## Reporting a vulnerability

Please report a vulnerability privately, through GitHub's **Report a vulnerability** button on the
repository's Security tab (private vulnerability reporting), not in a public issue. Say what an
attacker needs (a deck you open, a web page, a program on your computer) and what they get. You
will get an answer within two weeks. ComboDeck is maintained by one person, so fixes come as new
releases, without a fixed schedule.

## What ComboDeck protects you from

**A slide deck from someone else.** Opening a deck, `.cdh` file or `.combodeck` folder is safe:

- No program runs because a deck says so. TeX always runs without shell escape, so a deck's LaTeX
  cannot start programs; with TeX Live it also cannot open files above its folder or by an
  absolute path (`openin_any=p`, `openout_any=p`). LuaLaTeX, whose Lua can read any file, runs
  only for decks in a trusted folder. Live objects only read files: the live scripts of earlier
  versions were removed, and a `script` in an old deck is ignored.
- A deck reads files outside its own folder (a live picture, table or value, a theme, a project
  file and what it names) only from folders you trusted on this computer, or files you chose in
  ComboDeck yourself for that deck. Otherwise it shows the copy saved inside it, and a bar offers
  to trust the folder (never with one click a hidden folder such as `.ssh`, your home folder or a
  folder directly in it, a system folder or a network folder). So a deck cannot copy your files
  into itself to travel back with it. The list is in File › Trusted Folders, kept in the app's
  data folder, never in a deck. A path outside the deck's reach is not even looked at, so a deck
  naming a network folder (`\\server\share`) cannot make Windows send your sign-in to that server.
- A `.cdh` file is unzipped only into its own working folder: entries that climb out, name a drive
  or stream, or hold control characters are refused, as is a file that would unpack to more than
  10,000 files or 2 GB, or to a deck file (JSON) larger than 64 MB. Deck files nested more than
  256 levels deep are refused.
- The app writes only a deck's own files (`deck.json` and `slides/*.json`, plus its media and
  snapshots) and theme files you chose or opened.
- Math and pictures in a deck cannot load anything from the web, and links in them do not work.

**A web page.** ComboDeck's window shows only its own page. It cannot be sent to another address;
links open in your browser. New windows, embedded pages, plug-ins and permission requests
(camera, location, notifications) are refused. The app's internal messages answer only its own
page. The local API listens only on `127.0.0.1`, needs a random token kept in a file in your own
profile (readable only by you on Linux), and is off unless AI features are on (or you start it on purpose).

**Losing work.** Files are written to a temporary file, flushed and renamed into place, so a crash
leaves the old file or the new one, never half of each. A `.cdh` is edited in a working copy that
survives a crash and is offered back the next time. If a `.cdh` cannot be saved (a full disk, a
locked file), ComboDeck says so, keeps your changes and tries again.

## What is left to you

- **AI assistants.** When you turn on AI features for a deck, an AI assistant can read and change
  the deck and the files in its folder, and its provider receives what it reads. An assistant is a
  separate program with its own permissions: ComboDeck limits what it does through ComboDeck, not
  what it can do on your computer. Text from a deck typed into the assistant's prompt (Ask AI) is
  one line, without control characters, and an `@` that would attach a file is made harmless.
  See the [user guide](docs/guide/review.md#ai-features).
- **The command line and the MCP server** run as you, on the deck you name, and read the files
  that deck names (there is no Trusted Folders list outside the app). Run `combodeck refresh` or
  `export` on a deck from someone else only after looking at what its live objects point to: the
  `live.path` of its pictures and tables, its `{{file#pointer}}` values, its theme and project file
  (a project that sets `engine = "lualatex"` lets its LaTeX read any file).
- **Pictures from the web.** Dropping a picture from a web page on a slide downloads it. ComboDeck
  fetches only `http` and `https` addresses, and only pictures, but it will fetch an address on
  your own network if the page names one.
- **Trusting too much.** Trusting your home folder lets every deck read every file in it. Trust
  the smallest folder that holds what your decks use.
- **MiKTeX** does not apply `openin_any`, so on Windows with MiKTeX a deck's LaTeX can read (but not
  run or send) any file you can, and show it on a slide. Prefer TeX Live, or do not open full-LaTeX
  boxes from decks you do not trust.
- **Unsigned installers.** ComboDeck's installers are not code-signed. Check the SHA-256 checksum
  published with each release, or build from source.

## Supported versions

Only the latest release gets security fixes.
