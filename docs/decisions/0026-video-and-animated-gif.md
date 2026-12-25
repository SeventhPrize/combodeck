# 0026 · Video and animated GIF

**Context.** M21 (SCOPE Phase 2, P2): videos and animated GIFs on slides. They should play in the
slide show, and a still medium (the editor, thumbnails, PDF and PNG export, print sheets) should
show one frame that the author picks. The academic case is an animation saved by matplotlib or
manim next to the paper, often remade as the experiment changes.

## A picture with a media source, not a new object type

A video is a picture whose source is a video file: `src: "assets/clip.mp4"` (copied into the deck)
or `live: { path: "../anim/flow.mp4" }` (followed, with a snapshot copy in `snapshots/`, as any
live picture). The kind comes from the file extension (`mediaKind`): `.mp4`, `.m4v`, `.mov`,
`.webm` and `.ogv` are videos, `.gif` is an animated GIF. Everything a picture has (box, fit,
focus, crop, rotation, opacity, live following, inheritance, merge placeholders in `src`) works
unchanged. A new `video` object type would have duplicated all of it.

Playback settings live in an optional `media` object: `frame` (seconds; the still frame),
`autoplay` (default on), `loop`, `muted`, `controls` (the play bar), and `start` / `end` to play
a part of a video. `image.setMedia` merges changes into it and refuses a picture that is not
media. A GIF only uses `frame`: it loops as its file says.

## The still frame is taken, not stored

Options for what export prints:

1. **A poster file** in `snapshots/` made by the app when the frame changes. A deck written by an
   agent or edited by hand would export without it (or with a stale one) until the app opened it.
2. **Print the `<video>` element.** Chromium does not reliably paint a video into a PDF.
3. **Take the frame when it is needed (chosen).** The page that draws the slide loads the file,
   seeks to `frame` and draws it into a canvas: a `<video>` element for videos, `ImageDecoder` for
   GIFs (frame start times from the GIF's delays; frames under 20 ms play at 100 ms, as browsers
   do). The editor keeps frames in memory by source URL and time, and keeps a picture's previous
   frame up while a new one is taken (rule 6). The print window takes every frame before it
   prints, so `combodeck export` and `render --png` print the chosen frame of any deck.

The media file itself is the last good version (it is in `assets/` or `snapshots/`), so nothing
derived is written to the deck.

## Playing

`PlayMediaContext` (in `render`) is true only in the slide show. There a video is a `<video>`
element with the frame as its poster; a GIF is an `<img>` of the file, which animates. Elsewhere
both are the frame, and the editor marks them "▶ Video" or "▶ GIF". A video that does not start
by itself starts on a click, and a video with a play bar keeps its clicks; any other click still
moves to the next slide.

The `combodeck://` protocol answers range requests (reading only the part asked for), so a video
can seek without loading the whole file, and sends `Access-Control-Allow-Origin: *`, so frames
can be drawn into a canvas.

## Live media

The live-file watcher takes a video once its structure is complete (MP4: the top-level boxes tile
the file and the movie header is there; WebM: the segment is whole and indexed; Ogg: the last
page ends the stream). Some recorders write WebM with no index, so after the retries a video that
stopped changing is taken anyway. `combodeck refresh` keeps the strict check. A GIF is complete
once it ends with its trailer byte.

## Not done

No audio-only objects, no timeline of builds triggered by video time, and no transcoding: a
format Chromium cannot play (for example some `.mov` codecs) shows its file name, as an
unreadable picture does.
