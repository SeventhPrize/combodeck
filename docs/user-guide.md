# ComboDeck user guide

This guide covers Trusted Folders and the Review tab: comments, tracked changes, History, and the
AI features. The deck format, the `combodeck` command and the local API are in
[format.md](format.md).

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
folder, since LuaLaTeX can read any file on the computer. Trust the smallest folder that
holds what your decks use: trusting your whole home folder lets any deck read any file in it.

## Comments

**New Comment** pins a comment to the selected objects. With nothing selected, click a point on the
slide or drag a rectangle around the area the comment is about. Type the comment in the Comments
tab and press **Comment** (or Ctrl+Enter). To cancel before placing the comment, press Escape or
**New Comment** again.

To move a comment, press **Edit** on it. Drag its box on the slide, or a corner of the box to resize
it; a point comment shows a dot to drag. **Redraw Area** picks a new point or rectangle. **Save**
keeps the new text and place together, as one step to undo.

**Reply** opens a box under the comment, so you can see what you are answering. **Resolve** marks
a comment as dealt with: it is grayed out, moves to **Resolved** at the bottom of the Comments tab,
and loses its marker on the slide, but stays as a record. **Reopen** brings it back. Previous and
Next step through the open comments only.

The **Comments** button in the Review tab opens the Comments tab, and turning **Show Comments** on
opens it too. The number on the tab counts the open comments and the changes waiting for review.

Comments are notes for the people (and AI assistants) working on the deck. They are never shown in
the slide show or in exports.

## Track Changes

With **Track Changes** on, your edits gather into one change card in the Comments tab. Turn it off
to close the card. Each card has **Keep**, **Revert** and **Compare**. Revert puts back what the
change did, even after later edits: anything you edited again since stays as it is, and ComboDeck
lists it.

## History

History keeps the changes you kept or reverted, yours and AI assistants', and the edits AI
assistants made directly (marked **Applied directly**), so you can compare them again or revert a
kept or applied one later. The History dialog says how much room it uses and where it is. It lives in a hidden folder named `.combodeck-history` beside the
deck (never inside a `.cdh` file); add it to `.gitignore` if the folder is in git.

History is kept small: an edited slide stores only the objects that changed, compressed, and a
record is written only when a change is kept or reverted, never while you edit. When the folder
grows past 100 MB, the oldest records are dropped. **Clear History** deletes it. The setting in the
History dialog applies to every deck.

## AI features

ComboDeck works with an AI assistant you have already installed and signed in to, such as Claude
Code, Codex CLI or Gemini CLI. ComboDeck does not install assistants, sign in to them, or read
their credentials.

The assistant must be a command-line program that ComboDeck can start: `claude` (Claude Code),
`codex` (Codex CLI), `gemini` (Gemini CLI) or a command you enter, found on the PATH. A desktop
chat app, such as the Claude desktop app, is not one. Without such a program, Ask AI says which
command it could not find, but an assistant that already runs elsewhere can still connect to the
open deck while AI features are on (see Connections).

### Turning AI features on

AI features are off for every deck until you turn them on for it, in the Review tab. The dialog
says what that means:

> AI features and connections are off for this slide deck. If you turn them on, AI assistants can
> read and edit the deck and the files in its folder, and their providers may receive that content.
> You can turn AI features off again in the Review tab. Use caution.
>
> Turning AI features off does not stop an AI assistant that already has access to your files: it
> can still read and edit this deck's files directly.

The choice is remembered on this computer, per deck. A co-author who opens the deck starts with AI
features off.

While AI features are on, ComboDeck runs a local connection that AI assistants on this computer can
use to read and edit the open deck: the one in the Terminal tab, and others, such as an assistant
in your editor. Edits through it can be undone and never touch objects you marked as yours (human-
owned). Its details are in a small file in `.combodeck` in your home folder, removed when AI
features are turned off or the window closes.

Whatever AI assistants read may be sent to their providers. Think about this before turning AI
features on for unpublished work or material from co-authors.

### Asking the AI assistant

- **Ask AI About Slide, Selection or Comment** writes a comment with your question, starts the
  assistant in the **Terminal** tab if it is not running, and pastes a prompt that names the
  comment. The assistant reads the comment and the slide, answers in the comment's thread, and
  changes the deck only if the question asks for a change.
- ComboDeck pastes the prompt but does not press Enter: check it in the Terminal tab and press Enter
  yourself. With **Auto-submit Prompts** on (in **AI Settings**), ComboDeck presses Enter for you,
  except in a session that has just started: then a notice says the prompt is waiting. If the assistant is showing a question at that moment,
  the Enter may answer it by accident; the first time you turn it on, a dialog asks you to confirm.
- **AI Settings** also picks the assistant (Claude Code, Codex CLI, Gemini CLI or a custom command)
  and the slide pictures it gets (the full slide with the area outlined, a crop, or both). Gemini
  CLI starts in the Terminal tab but is not yet connected to ComboDeck's tools.

### Seeing what the AI assistant did

The AI assistant's work shows in purple, the color of its replies:

- The **Terminal** tab turns purple while the assistant is working.
- When it replies, comments or makes a change card, a notice at the top of the slide names the
  slide, for example "AI assistant replied on slide 7. Open the Comments tab for details." The
  **Comments** tab and its count turn purple until you open it.
- When the assistant finishes, both tabs pulse.

### How AI assistants change your deck

**AI Edits** in the Review tab sets this for every AI assistant, and ComboDeck enforces it. The
button names the mode in use, for example **AI Edits: Change Cards**.

- **As Change Cards** (the default): an assistant's edits gather into a change card under
  Comments that you keep, revert or compare, like Track Changes. The card also lists the files in the deck's folder that
  changed during the assistant's turn, so a figure or script it rewrote can be put back. Good when
  you want to review everything.
- **Directly**: edits apply immediately, with no card. Ctrl+Z undoes edits to the deck, but not to
  files in its folder. Each burst of direct edits is recorded in History, where it can be compared or
  reverted later. Good for routine work such as fixing typos or restyling many slides.
- **Suggest Only**: assistants reply in Comments without editing the slides; ComboDeck refuses
  their edits. Good for advice on a deck you do not want changed.

Assistants can also resolve a comment, when you ask them to.

ComboDeck tells every assistant which mode is on. An assistant that edits files directly (not
through ComboDeck) is outside this setting; Change Cards still notices the files it changed during
an Ask.

### Editing the deck file from outside ComboDeck

An AI assistant, or any program, can also edit a deck's files directly, whether or not AI features
are on:

- A **`.combodeck` folder** that is open in ComboDeck picks up outside edits as they are saved and
  merges them with yours, file by file.
- A **`.cdh` file** that is open in ComboDeck is not watched: ComboDeck saves the deck over it
  automatically, so an outside edit to the `.cdh` file is lost at the next autosave. To let an
  assistant change an open `.cdh` deck, turn on AI features so it edits the open deck, or close the
  deck before it edits the file.

### No responsibility

ComboDeck's authors and contributors accept no responsibility and no liability for any loss or
damage arising from AI integration, including changes or deletions an AI assistant makes to decks,
slides or other files; content that an AI assistant reads and sends to its provider; costs or usage
charged by an AI provider; commands an AI assistant runs, and requests answered by Auto-submit
Prompts; and the accuracy of anything an AI assistant writes, draws or reports. You use AI
integration at your own risk. Keep backups, review every change, and do not turn on AI features for
material you may not share with an AI provider. This statement repeats, and does not replace or
narrow, the disclaimer of warranty and limitation of liability in sections 7 and 8 of the
[Apache License 2.0](../LICENSE).
