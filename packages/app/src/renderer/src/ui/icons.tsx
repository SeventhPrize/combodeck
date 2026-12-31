import type { ReactElement } from 'react';

/** A letter drawn as an icon (B, I, U, S). */
function glyph(ch: string, style: { fontWeight?: number; fontStyle?: string; fontFamily?: string; x?: number }): ReactElement {
  return (
    <text
      x={style.x ?? 10}
      y="15"
      fontSize="13"
      textAnchor="middle"
      fill="currentColor"
      stroke="none"
      fontWeight={style.fontWeight ?? 500}
      fontStyle={style.fontStyle}
      fontFamily={style.fontFamily ?? 'Source Sans 3, sans-serif'}
    >
      {ch}
    </text>
  );
}

/** Small line icons for the ribbon, 20×20, drawn in currentColor. */
const PATHS: Record<string, ReactElement> = {

  // Review tab (decision 0050)
  'review.newComment': (
    <>
      <path d="M3.5 4.5h13a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H9l-3.5 3v-3h-2a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1z" />
      <path d="M10 6.8v4.4M7.8 9h4.4" />
    </>
  ),
  'review.previousComment': (
    <>
      <path d="M3.5 4.5h13a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H9l-3.5 3v-3h-2a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1z" />
      <path d="M11.5 6.8 9.3 9l2.2 2.2" />
    </>
  ),
  'review.nextComment': (
    <>
      <path d="M3.5 4.5h13a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H9l-3.5 3v-3h-2a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1z" />
      <path d="M8.5 6.8 10.7 9l-2.2 2.2" />
    </>
  ),
  'review.showComments': (
    <>
      <path d="M3.5 4.5h13a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H9l-3.5 3v-3h-2a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1z" />
      <path d="M6.5 7.5h7M6.5 10.5h4.5" />
    </>
  ),
  'review.commentsPanel': (
    <>
      <rect x="2.5" y="3.5" width="15" height="13" rx="1" />
      <path d="M10.5 3.5v13M12.5 7h3M12.5 9.5h3M12.5 12h2" />
    </>
  ),
  'review.askSlide': (
    <>
      <rect x="2.5" y="5.5" width="13" height="10" rx="1" />
      <path d="M15.5 1.8l.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6 1.6-.6z" />
    </>
  ),
  'review.askSelection': (
    <>
      <rect x="3.5" y="7.5" width="9" height="7" strokeDasharray="2 1.6" />
      <path d="M15.5 1.8l.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6 1.6-.6z" />
    </>
  ),
  'review.askComment': (
    <>
      <path d="M2.5 6.5h10a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H8l-3 2.5v-2.5H2.5a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1z" />
      <path d="M15.5 1.8l.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6 1.6-.6z" />
    </>
  ),
  'review.trackChanges': (
    <>
      <path d="M4 16.5 4.6 13 13 4.6a1.4 1.4 0 0 1 2 2L6.6 15z" />
      <path d="M11.8 5.8l2 2M10 16.5h7" />
    </>
  ),
  'review.compare': (
    <>
      <rect x="2.5" y="5.5" width="6.5" height="9" rx="0.8" />
      <rect x="11" y="5.5" width="6.5" height="9" rx="0.8" />
      <path d="M10 3v14" strokeDasharray="1.5 1.5" />
    </>
  ),
  'review.keep': <path d="M4 10.5l4 4 8-9" />,
  'review.revert': <path d="M6.5 5 3.5 8l3 3M3.5 8h8a4.5 4.5 0 0 1 0 9H8" />,
  'review.previousChange': (
    <>
      <path d="M12 5 7 10l5 5" />
      <path d="M15 5v10" />
    </>
  ),
  'review.nextChange': (
    <>
      <path d="M8 5l5 5-5 5" />
      <path d="M5 5v10" />
    </>
  ),
  'review.keepAll': <path d="M2.5 10.5l3.5 3.5 7-8M8.5 13.5l.6.5 7-8" />,
  'review.revertAll': <path d="M6.5 4 3.5 7l3 3M3.5 7h8a4.5 4.5 0 0 1 0 9H8M9.5 4l-1.5 1.5" />,
  'review.history': (
    <>
      <circle cx="10.5" cy="10" r="6.5" />
      <path d="M10.5 6.5V10l2.5 1.8M2.5 7.5l1.5 2 2-1.5" />
    </>
  ),
  'review.toggleAi': (
    <>
      <path d="M9 3.5l1.6 4.4 4.4 1.6-4.4 1.6L9 15.5l-1.6-4.4L3 9.5l4.4-1.6z" />
      <path d="M15 13l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z" />
    </>
  ),
  'review.aiSettings': (
    <>
      <circle cx="10" cy="10" r="2.5" />
      <path d="M10 2.5v2.5M10 15v2.5M2.5 10H5M15 10h2.5M4.7 4.7l1.8 1.8M13.5 13.5l1.8 1.8M4.7 15.3l1.8-1.8M13.5 6.5l1.8-1.8" />
    </>
  ),
  'review.aiEdits': (
    <>
      <path d="M4 16.5 4.6 13 11 6.6l2 2L6.6 15z" />
      <path d="M14.5 2.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" />
    </>
  ),
  'slide.new': (
    <>
      <rect x="2.5" y="4.5" width="15" height="11" rx="1" />
      <path d="M10 7.5v5M7.5 10h5" />
    </>
  ),
  'slide.saveLayout': (
    <>
      <rect x="2.5" y="4.5" width="15" height="11" rx="1" />
      <path d="M5 7.5h10M5 10h4.5M5 12.5h4.5M11.5 10h3.5v2.5h-3.5z" />
    </>
  ),
  'slide.duplicate': (
    <>
      <rect x="2.5" y="6.5" width="11" height="8" rx="1" />
      <path d="M6.5 4.5h10a1 1 0 0 1 1 1v7" />
    </>
  ),
  'slide.delete': (
    <>
      <rect x="2.5" y="4.5" width="15" height="11" rx="1" />
      <path d="M7.5 7.5l5 5M12.5 7.5l-5 5" />
    </>
  ),
  'slide.newChild': (
    <>
      <rect x="2.5" y="2.5" width="11" height="8" rx="1" />
      <rect x="6.5" y="8.5" width="11" height="8" rx="1" fill="var(--rb-bg, #fff)" />
      <path d="M12 10.5v4M10 12.5h4" />
    </>
  ),
  'slide.promote': (
    <>
      <rect x="8.5" y="4.5" width="9" height="7" rx="1" />
      <path d="M14 14.5H4.5M7.5 11.5l-3 3 3 3" />
    </>
  ),
  'slide.demote': (
    <>
      <rect x="2.5" y="4.5" width="9" height="7" rx="1" />
      <path d="M6 14.5h9.5M12.5 11.5l3 3-3 3" />
    </>
  ),
  'slide.toggleHidden': (
    <>
      <rect x="2.5" y="4.5" width="15" height="11" rx="1" strokeDasharray="2 1.5" />
      <path d="M3.5 16.5l13-13" />
    </>
  ),
  'slide.detach': (
    <>
      <rect x="2.5" y="2.5" width="8" height="6" rx="1" />
      <rect x="9.5" y="11.5" width="8" height="6" rx="1" />
      <path d="M6.5 8.5v3M13.5 8.5v3M5 13l3-3" />
    </>
  ),
  'file.exportNotes': (
    <>
      <path d="M5.5 2.5h9v15h-9z" />
      <rect x="7" y="4" width="6" height="4" />
      <path d="M7 11h6M7 13.5h6M7 16h4" />
    </>
  ),
  'file.exportHandout': (
    <>
      <path d="M5.5 2.5h6l3 3v12h-9z" />
      <path d="M8 9h5M8 11.5h5M8 14h3" />
    </>
  ),
  'insert.slideNumber': (
    <>
      <rect x="2.5" y="4.5" width="15" height="11" rx="1" />
      <text x="13.5" y="14" fontSize="7" textAnchor="middle" fill="currentColor" stroke="none">#</text>
    </>
  ),
  'view.notes': (
    <>
      <rect x="3.5" y="2.5" width="13" height="8" rx="1" />
      <path d="M4 13.5h12M4 16h9" />
    </>
  ),
  'insert.agenda': (
    <>
      <path d="M7 5h10M7 10h10M7 15h10" />
      <text x="3.5" y="7" fontSize="5" textAnchor="middle" fill="currentColor" stroke="none">1</text>
      <text x="3.5" y="12" fontSize="5" textAnchor="middle" fill="currentColor" stroke="none">2</text>
      <text x="3.5" y="17" fontSize="5" textAnchor="middle" fill="currentColor" stroke="none">3</text>
    </>
  ),
  'insert.sectionField': (
    <>
      <rect x="2.5" y="4.5" width="15" height="11" rx="1" />
      <path d="M4.5 13h7" />
    </>
  ),
  'edit.undo': <path d="M7 5L3.5 8.5 7 12M4 8.5h8a4.5 4.5 0 0 1 0 9H9" />,
  'edit.redo': <path d="M13 5l3.5 3.5L13 12M16 8.5H8a4.5 4.5 0 0 0 0 9h3" />,
  'edit.delete': <path d="M4.5 6h11M8 6V4h4v2M6 6l.8 10.5h6.4L14 6" />,
  'insert.text': (
    <>
      <rect x="2.5" y="3.5" width="15" height="13" rx="0.5" strokeDasharray="2 1.5" />
      <path d="M6.5 7h7M10 7v6.5" />
    </>
  ),
  'insert.equation': <path d="M14.5 5H5.5l5 5-5 5h9" />,
  'insert.displayEquation': (
    <>
      <path d="M13 6.5H7l3.5 3.5L7 13.5h6" />
      <path d="M3 3.5v13M17 3.5v13" />
    </>
  ),
  'design.macros': (
    <>
      <path d="M5 4.5c-1.5 0-1.5 1-1.5 2.5S3 9.5 2 10c1 .5 1.5 1.5 1.5 3s0 2.5 1.5 2.5" />
      <path d="M15 4.5c1.5 0 1.5 1 1.5 2.5s.5 2.5 1.5 3c-1 .5-1.5 1.5-1.5 3s0 2.5-1.5 2.5" />
      <path d="M8 13l4-6M8 7l4 6" />
    </>
  ),
  'format.bold': glyph('B', { fontWeight: 700 }),
  'format.italic': glyph('I', { fontStyle: 'italic', fontFamily: 'Source Serif 4, serif' }),
  'format.underline': (
    <>
      {glyph('U', {})}
      <path d="M5.5 17.5h9" />
    </>
  ),
  'format.clear': (
    <>
      {glyph('A', {})}
      <path d="M11.5 17.5l3.5-3.5 2.5 2.5-1 1z" />
    </>
  ),
  'format.strike': (
    <>
      {glyph('S', {})}
      <path d="M4.5 10.5h11" />
    </>
  ),
  'format.subscript': (
    <>
      {glyph('x', { x: 8 })}
      <text x="15" y="18" fontSize="8" fill="currentColor" stroke="none" textAnchor="middle">
        2
      </text>
    </>
  ),
  'format.alert': (
    <>
      {glyph('A', { fontWeight: 700, x: 8 })}
      <path d="M16 4v7" strokeWidth="2" />
      <circle cx="16" cy="15" r="1.2" fill="currentColor" stroke="none" />
    </>
  ),
  'format.superscript': (
    <>
      {glyph('x', { x: 8 })}
      <text x="15" y="9" fontSize="8" fill="currentColor" stroke="none" textAnchor="middle">
        2
      </text>
    </>
  ),
  'format.bullets': (
    <>
      <circle cx="4" cy="5.5" r="0.9" fill="currentColor" />
      <circle cx="4" cy="10" r="0.9" fill="currentColor" />
      <circle cx="4" cy="14.5" r="0.9" fill="currentColor" />
      <path d="M7.5 5.5h9M7.5 10h9M7.5 14.5h9" />
    </>
  ),
  'format.numbering': (
    <>
      <text x="4" y="8" fontSize="6" fill="currentColor" stroke="none" textAnchor="middle">
        1
      </text>
      <text x="4" y="16" fontSize="6" fill="currentColor" stroke="none" textAnchor="middle">
        2
      </text>
      <path d="M7.5 6h9M7.5 14h9" />
    </>
  ),
  'format.indent': <path d="M3.5 4.5h13M9 8.5h7.5M9 12h7.5M3.5 15.5h13M3.5 8l2.5 2-2.5 2" />,
  'format.outdent': <path d="M3.5 4.5h13M9 8.5h7.5M9 12h7.5M3.5 15.5h13M6 8l-2.5 2L6 12" />,
  'format.alignLeft': <path d="M3.5 5h13M3.5 8.5h9M3.5 12h13M3.5 15.5h9" />,
  'format.alignCenter': <path d="M3.5 5h13M5.5 8.5h9M3.5 12h13M5.5 15.5h9" />,
  'format.alignRight': <path d="M3.5 5h13M7.5 8.5h9M3.5 12h13M7.5 15.5h9" />,
  'format.justify': <path d="M3.5 5h13M3.5 8.5h13M3.5 12h13M3.5 15.5h13" />,
  'show.fromStart': (
    <>
      <rect x="2.5" y="3.5" width="15" height="10" rx="1" />
      <path d="M8.5 6.5v4l3.5-2z" fill="currentColor" />
      <path d="M10 13.5v3M7 16.5h6" />
    </>
  ),
  'show.fromCurrent': (
    <>
      <rect x="2.5" y="3.5" width="15" height="10" rx="1" />
      <path d="M9 6.5v4l3.5-2z" fill="currentColor" />
      <path d="M5.5 6.5v4" />
      <path d="M10 13.5v3M7 16.5h6" />
    </>
  ),
  'show.presenterView': (
    <>
      <rect x="2" y="3.5" width="10" height="7" rx="1" />
      <rect x="13.5" y="3.5" width="4.5" height="3.5" rx="0.5" />
      <path d="M13.5 9h4.5M13.5 11h4.5M2 13.5h10M2 16h7" />
    </>
  ),
  'insert.picture': (
    <>
      <rect x="2.5" y="4" width="15" height="12" rx="1" />
      <circle cx="7" cy="8" r="1.4" />
      <path d="M3 14.5l4.5-4 3 2.5 2.5-2 4.5 4" />
    </>
  ),
  'insert.livePicture': (
    <>
      <rect x="2.5" y="4" width="15" height="12" rx="1" />
      <path d="M4.5 13.5l3-3.5 2.5 2 3-4.5 2.5 3" />
      <circle cx="15.5" cy="5.5" r="2.2" fill="currentColor" stroke="none" />
    </>
  ),
  'insert.video': (
    <>
      <rect x="2.5" y="4.5" width="11" height="11" rx="1" />
      <path d="M13.5 8.5l4-2.5v8l-4-2.5" />
      <path d="M6.5 7.5v5l4-2.5z" fill="currentColor" />
    </>
  ),
  'insert.rect': <rect x="3" y="5" width="14" height="10" rx="0.5" />,
  'insert.ellipse': <ellipse cx="10" cy="10" rx="7" ry="5.5" />,
  'insert.line': <path d="M4 16L16 4" />,
  'insert.arrow': (
    <>
      <path d="M4 16L15 5" />
      <path d="M9.5 4.5H15.5V10.5" />
    </>
  ),
  'insert.polygon': <path d="M10 3l6.7 4.8-2.6 7.9H5.9L3.3 7.8z" />,
  'insert.blockArrow': <path d="M3 7.5h8V4l6 6-6 6v-3.5H3z" />,
  'insert.star': <path d="M10 2.5l2.2 4.8 5.2.5-3.9 3.5 1.1 5.2L10 13.8l-4.6 2.7 1.1-5.2-3.9-3.5 5.2-.5z" />,
  'insert.pen': (
    <>
      <path d="M10 3l4.5 7.5L11 17H9L5.5 10.5z" />
      <path d="M10 3v7" />
      <circle cx="10" cy="11" r="1.2" />
    </>
  ),
  'insert.freeform': (
    <>
      <path d="M3 15l4-9 5 6 5-8" />
      <circle cx="3" cy="15" r="1.2" />
      <circle cx="7" cy="6" r="1.2" />
      <circle cx="12" cy="12" r="1.2" />
      <circle cx="17" cy="4" r="1.2" />
    </>
  ),
  'insert.scribble': <path d="M3 13c2-6 4-6 5-2s3 4 4 0 3-6 5-3" />,
  'insert.connector': (
    <>
      <rect x="2.5" y="3" width="5" height="4" />
      <rect x="12.5" y="13" width="5" height="4" />
      <path d="M7.5 5L12.5 15" />
    </>
  ),
  'insert.elbow': (
    <>
      <rect x="2.5" y="3" width="5" height="4" />
      <rect x="12.5" y="13" width="5" height="4" />
      <path d="M7.5 5H10V15h2.5" />
    </>
  ),
  'file.exportPdf': (
    <>
      <path d="M5 2.5h6.5l3.5 3.5v11.5H5z" />
      <path d="M7.5 12h5M10 9.5V14.5" transform="rotate(45 10 12)" />
    </>
  ),
  'insert.value': (
    <>
      <path d="M6 4c-2 0-2 1-2 3s-1 3-2 3c1 0 2 1 2 3s0 3 2 3M14 4c2 0 2 1 2 3s1 3 2 3c-1 0-2 1-2 3s0 3-2 3" />
      <path d="M8 13l1.5-6h1.5M8.5 10h3" />
    </>
  ),
  'file.exportSheet': (
    <>
      <rect x="3.5" y="2.5" width="13" height="15" />
      <rect x="5.5" y="4.5" width="4" height="5" />
      <rect x="10.5" y="4.5" width="4" height="5" />
      <rect x="5.5" y="10.5" width="4" height="5" />
      <rect x="10.5" y="10.5" width="4" height="5" />
    </>
  ),
  'file.exportPng': (
    <>
      <rect x="2.5" y="4" width="15" height="12" rx="1" />
      <circle cx="7" cy="8" r="1.5" />
      <path d="M3 15l4.5-4.5 3 3 2.5-2.5 4.5 4.5" />
    </>
  ),
  'file.exportImages': (
    <>
      <rect x="2.5" y="4" width="15" height="12" rx="1" />
      <circle cx="7" cy="8" r="1.5" />
      <path d="M3 15l4.5-4.5 3 3 2.5-2.5 4.5 4.5" />
    </>
  ),
  // All the way: an arrow that runs into a stop bar (one step is the plain arrow beside it).
  'arrange.front': <path d="M4 3.5h12M10 17V6.5M6 10.5l4-4 4 4" />,
  'arrange.back': <path d="M4 16.5h12M10 3v10.5M6 9.5l4 4 4-4" />,
  'arrange.forward': <path d="M10 15V5M6 9l4-4 4 4" />,
  'arrange.backward': <path d="M10 5v10M6 11l4 4 4-4" />,
  'arrange.group': (
    <>
      <rect x="2.5" y="2.5" width="15" height="15" strokeDasharray="2 2" />
      <rect x="5" y="5" width="5" height="5" />
      <circle cx="13" cy="13" r="2.5" />
    </>
  ),
  // A symbol: a shape with a link ring (one source, many instances).
  'symbol.make': (
    <>
      <rect x="2.5" y="4" width="9" height="7" rx="1" />
      <circle cx="14" cy="13" r="3.5" />
      <path d="M11.5 11l1 1" />
    </>
  ),
  'symbol.insert': (
    <>
      <circle cx="10" cy="10" r="6.5" />
      <rect x="7" y="7.5" width="6" height="5" rx="0.8" />
    </>
  ),
  'symbol.redefine': (
    <>
      <circle cx="10" cy="10" r="6.5" />
      <path d="M7 10a3 3 0 0 1 5.4-1.8M13 10a3 3 0 0 1-5.4 1.8M12.6 6.4v2h-2M7.4 13.6v-2h2" />
    </>
  ),
  'symbol.detach': (
    <>
      <circle cx="7" cy="10" r="4" />
      <circle cx="14" cy="10" r="4" strokeDasharray="2 1.5" />
    </>
  ),
  'arrange.ungroup': (
    <>
      <rect x="3" y="3" width="6" height="6" />
      <circle cx="14" cy="14" r="3" />
    </>
  ),
  'arrange.clip': (
    <>
      <rect x="2.5" y="5" width="11" height="10" fill="currentColor" fillOpacity="0.25" />
      <circle cx="12" cy="10" r="5.5" strokeDasharray="2 1.5" />
    </>
  ),
  'arrange.releaseClip': (
    <>
      <rect x="2.5" y="5" width="11" height="10" />
      <circle cx="12" cy="10" r="5.5" />
    </>
  ),
  'arrange.release': (
    <>
      <rect x="2.5" y="5" width="11" height="10" />
      <circle cx="12" cy="10" r="5.5" />
    </>
  ),
  'file.exportCut': (
    <>
      <path d="M3.5 16.5l4-9h5l4 9z" strokeDasharray="1.6 1.4" />
      <path d="M10 2.5v4M8.5 5l1.5 1.5L11.5 5" />
    </>
  ),
  'arrange.mask': (
    <>
      <defs>
        <linearGradient id="icon-mask-fade" x1="0" x2="1">
          <stop offset="0" stopColor="currentColor" stopOpacity="0.9" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect x="2.5" y="4.5" width="15" height="11" fill="url(#icon-mask-fade)" />
    </>
  ),
  'arrange.releaseMask': (
    <>
      <rect x="2.5" y="4.5" width="15" height="11" strokeDasharray="2 1.5" />
    </>
  ),
  'shape.unite': (
    <path d="M2.5 4.5h8v3h7v8h-8v-3h-7z" fill="currentColor" fillOpacity="0.35" />
  ),
  'shape.intersect': (
    <>
      <rect x="2.5" y="4.5" width="8" height="8" strokeDasharray="1.5 1.5" />
      <rect x="9.5" y="7.5" width="8" height="8" strokeDasharray="1.5 1.5" />
      <rect x="9.5" y="7.5" width="1" height="5" fill="currentColor" />
      <path d="M7.5 7.5h3v5h-3z" fill="currentColor" fillOpacity="0.6" />
    </>
  ),
  'shape.subtract': (
    <>
      <path d="M2.5 4.5h8v3h-3v5h-5z" fill="currentColor" fillOpacity="0.35" />
      <rect x="7.5" y="7.5" width="10" height="8" strokeDasharray="1.5 1.5" />
    </>
  ),
  'shape.exclude': (
    <>
      <path d="M2.5 4.5h8v3h-3v5h-5z" fill="currentColor" fillOpacity="0.35" />
      <path d="M10.5 7.5h7v8h-10v-3h3z" fill="currentColor" fillOpacity="0.35" />
      <rect x="7.5" y="7.5" width="3" height="5" />
    </>
  ),
  'shape.outlineStroke': (
    <>
      <path d="M3 15L15 3" strokeWidth="4" strokeOpacity="0.25" />
      <path d="M1.6 13.6L13.6 1.6l2.8 2.8L4.4 16.4z" />
    </>
  ),
  'shape.textToOutlines': (
    <path d="M3.5 16.5L9 3.5h2l5.5 13M6 11h8" strokeDasharray="0" fill="none" />
  ),
  'shape.recolor': (
    <>
      <circle cx="7" cy="7" r="3.5" fill="currentColor" fillOpacity="0.6" />
      <circle cx="13" cy="7" r="3.5" fill="currentColor" fillOpacity="0.3" />
      <circle cx="10" cy="12.5" r="3.5" />
    </>
  ),
  'arrange.repeat': (
    <>
      <rect x="2.5" y="3" width="4" height="4" />
      <rect x="8" y="3" width="4" height="4" />
      <rect x="13.5" y="3" width="4" height="4" />
      <rect x="2.5" y="9" width="4" height="4" />
      <rect x="8" y="9" width="4" height="4" />
      <rect x="13.5" y="9" width="4" height="4" />
    </>
  ),
  'arrange.repeatTransform': (
    <>
      <rect x="2.5" y="9" width="6" height="6" />
      <rect x="11.5" y="4" width="6" height="6" strokeDasharray="2 1.5" />
      <path d="M6 7c1-3 4-4 6.5-3.5M11 2l1.6 1.5L11 5" />
    </>
  ),
  'picture.crop': <path d="M6 2v12h12M2 6h12v12" />,
  'view.grid': <path d="M3 3h14v14H3zM3 7.7h14M3 12.3h14M7.7 3v14M12.3 3v14" strokeWidth="1" />,
  'view.snapGrid': (
    <>
      <path d="M3 7.7h14M3 12.3h14M7.7 3v14M12.3 3v14" strokeWidth="0.9" strokeOpacity="0.6" />
      <rect x="7.7" y="7.7" width="4.6" height="4.6" fill="currentColor" fillOpacity="0.5" />
    </>
  ),
  'view.measure': (
    <>
      <path d="M2 12L12 2l6 6L8 18z" />
      <path d="M5 9l2 2M8 6l2 2M11 3l2 2" />
    </>
  ),
  'view.guideV': <path d="M10 2v16" strokeDasharray="2.5 1.5" />,
  'view.guides': (
    <>
      <path d="M7 2v16M2 12h16" strokeDasharray="2.5 1.5" />
      <circle cx="13" cy="6" r="2" />
    </>
  ),
  // Help ▾ (decision 0054): a question mark in a circle.
  'help.menu': (
    <>
      <circle cx="10" cy="10" r="7.5" />
      <path d="M7.9 8.1a2.2 2.2 0 1 1 3.1 2c-.6.3-1 .8-1 1.4v.4" />
      <circle cx="10" cy="14.3" r="0.5" fill="currentColor" />
    </>
  ),
  'help.shortcuts': (
    <>
      <rect x="2" y="5" width="16" height="10" rx="1.5" />
      <path d="M5 8h1M8 8h1M11 8h1M14 8h1M5 11h1M14 11h1M8 11h4" />
    </>
  ),
  'app.palette': (
    <>
      <rect x="2.5" y="3.5" width="15" height="13" rx="1.5" />
      <path d="M5.5 7.5l2 1.5-2 1.5M9.5 12h4" />
    </>
  ),
  'view.guideH': <path d="M2 10h16" strokeDasharray="2.5 1.5" />,
  'view.clearGuides': <path d="M10 2v16M2 10h16M5 5l10 10" strokeDasharray="2.5 1.5" />,
  'align.left': <path d="M3 2.5v15M5 6h10M5 12h6" />,
  'align.center': <path d="M10 2.5v15M4 6h12M6.5 12h7" />,
  'align.right': <path d="M17 2.5v15M5 6h10M9 12h6" />,
  'align.top': <path d="M2.5 3h15M6 5v10M12 5v6" />,
  'align.middle': <path d="M2.5 10h15M6 4v12M12 6.5v7" />,
  'align.bottom': <path d="M2.5 17h15M6 5v10M12 9v6" />,
  'align.distributeH': <path d="M3 3v14M17 3v14M8 6v8M12 6v8" />,
  'align.distributeV': <path d="M3 3h14M3 17h14M6 8h8M6 12h8" />,
  'align.menu': (
    <>
      <path d="M3 2.5v15" />
      <rect x="5" y="4.5" width="11" height="4" rx="0.5" />
      <rect x="5" y="11.5" width="7" height="4" rx="0.5" />
    </>
  ),
  'design.slideSize': (
    <>
      <rect x="2.5" y="5" width="15" height="10" rx="0.5" />
      <path d="M5 8v-1h2M15 12v1h-2" />
    </>
  ),
  'view.zoomIn': <path d="M8.5 3.5a5 5 0 1 1 0 10a5 5 0 1 1 0-10zM12.2 12.2l4.3 4.3M6 8.5h5M8.5 6v5" />,
  'view.zoomOut': <path d="M8.5 3.5a5 5 0 1 1 0 10a5 5 0 1 1 0-10zM12.2 12.2l4.3 4.3M6 8.5h5" />,
  'view.zoomFit': <path d="M2.5 7V2.5H7M13 2.5h4.5V7M17.5 13v4.5H13M7 17.5H2.5V13M6 6h8v8H6z" />,
  'view.zoom100': (
    <>
      <rect x="2.5" y="4.5" width="15" height="11" rx="1" />
      <path d="M6.5 8l1.5-1v6.5M10 9v.1M10 12v.1M12.5 8l1.5-1v6.5" />
    </>
  ),
  'edit.find': <path d="M8.5 3.5a5 5 0 1 1 0 10a5 5 0 1 1 0-10zM12.2 12.2l4.3 4.3" />,
  'edit.replace': <path d="M7 2.5a4 4 0 1 1 0 8a4 4 0 1 1 0-8zM9.9 9.4l2.6 2.6M11.5 15.5h6M15.5 13.5l2 2-2 2M3.5 13v2.5h4" />,
  'design.footer': (
    <>
      <rect x="2.5" y="4.5" width="15" height="11" rx="1" />
      <path d="M4.5 13h5M13.5 13h2M12 6.5h3.5" />
    </>
  ),
  'format.spacing': <path d="M9 5h8.5M9 10h8.5M9 15h8.5M4.5 3.5v13M2.5 5.5l2-2 2 2M2.5 14.5l2 2 2-2" />,
  'format.fit': <path d="M3 3.5h14v13h-14zM6 7.5h8M6 10h8M6 12.5h5M15.5 6v-1.5M15.5 14v1.5" />,
  'format.valignTop': <path d="M3 3.5h14M6.5 7v9M10 7v6M13.5 7v8" />,
  'format.valignMiddle': <path d="M3 10h14M6.5 5.5v9M10 7v6M13.5 6v8" />,
  'format.valignBottom': <path d="M3 16.5h14M6.5 4v9M10 7v6M13.5 5v8" />,
  'format.painter': <path d="M4.5 3.5h10v4h-10zM14.5 5.5h2v4h-6.5v2.5M9 12h2v5h-2z" />,
  'file.showFolder': <path d="M2.5 5.5v10h15v-8h-8l-1.5-2zM10 13.5v-4M8 11.5l2-2 2 2" />,
  'design.customSize': (
    <>
      <rect x="3" y="5" width="14" height="10" rx="0.5" strokeDasharray="2 2" />
      <path d="M13 12l3 3M16 12v3h-3" />
    </>
  ),
  'file.new': <path d="M5 2.5h6.5l3.5 3.5v11.5H5zM11.5 2.5V6H15" />,
  'file.openRecent': (
    <>
      <path d="M2.5 5.5v10h6M2.5 5.5h5l1.5 1.5h6v1" />
      <circle cx="13.5" cy="12.5" r="4" />
      <path d="M13.5 10.5v2l1.5 1" />
    </>
  ),
  'file.open': <path d="M2.5 5.5v10h13l2-7h-13l-2 7M2.5 5.5h5l1.5 1.5h6v1.5" />,
  'file.exportPortable': <path d="M5 2.5h7l3 3v12h-10zM9 4.5h2M9 6.5h2M9 8.5h2M8.5 10.5h3v3h-3z" />,
  'file.saveAsFolder': <path d="M2.5 5.5v11h15v-9h-7.5l-1.5-2zM7 12.5h6M10 9.5v6" />,
  'file.saveAs': <path d="M4 3.5h10l2.5 2.5v10.5h-12.5zM7 3.5v4h6v-4M7 16.5v-5h6v5" />,
  'file.save': <path d="M4 3.5h10l2.5 2.5v10.5h-12.5zM7 3.5v4h6v-4M7 16.5v-5h6v5" />,
  'edit.copy': (
    <>
      <rect x="6.5" y="6.5" width="9" height="10" rx="1" />
      <path d="M13.5 4.5v-1h-9v10h1" />
    </>
  ),
  'edit.cut': (
    <>
      <circle cx="6" cy="14.5" r="2.2" />
      <circle cx="14" cy="14.5" r="2.2" />
      <path d="M7.5 12.8L14 3.5M12.5 12.8L6 3.5" />
    </>
  ),
  'edit.paste': (
    <>
      <rect x="4" y="4.5" width="12" height="12.5" rx="1" />
      <path d="M7.5 4.5v-1.5h5v1.5M7 9h6M7 12h4" />
    </>
  ),
  'edit.duplicate': (
    <>
      <rect x="3" y="3" width="9" height="9" rx="1" />
      <rect x="8" y="8" width="9" height="9" rx="1" />
    </>
  ),
  'format.growFont': (
    <>
      {glyph('A', { x: 8 })}
      <path d="M14 8l2.5-3 2.5 3" />
    </>
  ),
  'format.shrinkFont': (
    <>
      {glyph('A', { x: 8 })}
      <path d="M14 5l2.5 3 2.5-3" />
    </>
  ),
  'design.theme': (
    <>
      <circle cx="10" cy="10" r="7" />
      <circle cx="7.5" cy="8" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="11.5" cy="6.5" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="13.5" cy="10.5" r="1.3" fill="currentColor" stroke="none" />
      <path d="M8 13.5a1.5 1.5 0 1 0 0 0.1" />
    </>
  ),
  'insert.latex': (
    <>
      <rect x="2.5" y="3.5" width="15" height="13" rx="1" />
      <path d="M5 7.5v5h2.5M9.5 7.5h3M11 7.5v5M13.5 9.5l2 3M15.5 9.5l-2 3" />
    </>
  ),
  'insert.paperFloat': (
    <>
      <path d="M4 2.5h8.5l3.5 3.5v11.5H4z" />
      <rect x="6.5" y="7.5" width="7" height="5" />
      <path d="M6.5 14.5h7" />
    </>
  ),
  'insert.block': (
    <>
      <rect x="3" y="3.5" width="14" height="13" rx="1" />
      <path d="M3 3.5v13" strokeWidth="2.5" />
      <path d="M6.5 7h5M6.5 10h7.5M6.5 13h6" />
    </>
  ),
  'insert.code': (
    <>
      <path d="M7 6l-4 4 4 4M13 6l4 4-4 4M11.5 4.5l-3 11" />
    </>
  ),
  'insert.references': (
    <>
      <path d="M4 3.5h9l3 3v10H4z" />
      <path d="M6.5 8h1M9 8h4.5M6.5 11h1M9 11h4.5M6.5 14h1M9 14h4.5" />
    </>
  ),
  'insert.table': (
    <>
      <rect x="2.5" y="4" width="15" height="12" rx="0.5" />
      <path d="M2.5 8h15M2.5 12h15M7.5 4v12M12.5 4v12" />
    </>
  ),
  'insert.liveTable': (
    <>
      <rect x="2.5" y="4" width="15" height="12" rx="0.5" />
      <path d="M2.5 8h15M2.5 12h12M7.5 4v12M12.5 4v12" />
      <circle cx="15.5" cy="14.5" r="2.2" fill="currentColor" stroke="none" />
    </>
  ),
  'table.insertRowAbove': (
    <>
      <rect x="3" y="10" width="14" height="7" />
      <path d="M3 13.5h14M10 2.5v5M7.5 5h5" />
    </>
  ),
  'table.insertRowBelow': (
    <>
      <rect x="3" y="3" width="14" height="7" />
      <path d="M3 6.5h14M10 12.5v5M7.5 15h5" />
    </>
  ),
  'table.insertColumnLeft': (
    <>
      <rect x="10" y="3" width="7" height="14" />
      <path d="M13.5 3v14M2.5 10h5M5 7.5v5" />
    </>
  ),
  'table.insertColumnRight': (
    <>
      <rect x="3" y="3" width="7" height="14" />
      <path d="M6.5 3v14M12.5 10h5M15 7.5v5" />
    </>
  ),
  'table.deleteRows': (
    <>
      <rect x="3" y="3" width="14" height="8" />
      <path d="M3 7h14M7.5 13.5l5 4M12.5 13.5l-5 4" />
    </>
  ),
  'table.deleteColumns': (
    <>
      <rect x="3" y="3" width="8" height="14" />
      <path d="M7 3v14M13.5 7.5l4 5M17.5 7.5l-4 5" />
    </>
  ),
  'table.mergeCells': (
    <>
      <rect x="2.5" y="4" width="15" height="12" />
      <path d="M4.5 10h4M6.5 8l2 2-2 2M15.5 10h-4M13.5 8l-2 2 2 2" />
    </>
  ),
  'table.splitCell': (
    <>
      <rect x="2.5" y="4" width="15" height="12" />
      <path d="M10 4v12M8.5 10h-4M6.5 8l-2 2 2 2M11.5 10h4M13.5 8l2 2-2 2" />
    </>
  ),
  'table.lines': (
    <>
      <path d="M3 4.5h14M3 15.5h14" strokeWidth="2" />
      <path d="M3 8.5h14" />
      <path d="M10 10.5v3.5" strokeDasharray="1.2 1.2" />
    </>
  ),
  'table.headerRow': (
    <>
      <rect x="3" y="4" width="14" height="12" />
      <rect x="3" y="4" width="14" height="4" fill="currentColor" />
      <path d="M3 12h14" />
    </>
  ),
  'table.firstColumn': (
    <>
      <rect x="3" y="4" width="14" height="12" />
      <rect x="3" y="4" width="4.5" height="12" fill="currentColor" />
      <path d="M12 4v12" />
    </>
  ),
  'table.bandedRows': (
    <>
      <rect x="3" y="4" width="14" height="12" />
      <rect x="3" y="8" width="14" height="4" fill="currentColor" opacity="0.45" />
    </>
  ),
  'table.alignLeft': <path d="M3.5 5h13M3.5 8.5h9M3.5 12h13M3.5 15.5h9" />,
  'table.alignCenter': <path d="M3.5 5h13M5.5 8.5h9M3.5 12h13M5.5 15.5h9" />,
  'table.alignRight': <path d="M3.5 5h13M7.5 8.5h9M3.5 12h13M7.5 15.5h9" />,
  'table.alignJustify': <path d="M3.5 5h13M3.5 8.5h13M3.5 12h13M3.5 15.5h9" />,
  'table.alignDecimal': (
    <>
      <path d="M10 3v14" strokeDasharray="1.5 1.5" />
      <path d="M5 6h3.5M3 10h5.5M6 14h2.5M11.5 6h2M11.5 10h4M11.5 14h1" />
    </>
  ),
  'table.refresh': (
    <>
      <path d="M15.5 8A6 6 0 1 0 16 12" />
      <path d="M16 3.5V8h-4.5" />
    </>
  ),
  eyedropper: (
    <>
      <path d="M12.3 4.2a2 2 0 0 1 2.8 0l.7.7a2 2 0 0 1 0 2.8l-1.6 1.6-3.5-3.5z" />
      <path d="M9.6 5.7l4.7 4.7" />
      <path d="M11.3 7.4 5 13.7l-.8 2.1 2.1-.8 6.3-6.3" />
    </>
  ),
  'design.size16x9': <rect x="2" y="5.5" width="16" height="9" rx="0.5" />,
  'design.size4x3': <rect x="4" y="4" width="12" height="12" rx="0.5" transform="scale(1 0.75) translate(0 3.3)" />,
  // An angle with its arc, for rotation (a circular arrow would read as undo or refresh).
  'transform.angle': (
    <>
      <path d="M3.5 15.5h13M3.5 15.5L13 5" />
      <path d="M9.5 15.5a6 6 0 0 0-1.8-4.3" />
    </>
  ),
  // A line with an arrowhead at each end, pointing opposite ways: swap the line's start and end.
  'line.reverse': (
    <>
      <path d="M3 7h12.5M13 4.5l2.5 2.5-2.5 2.5" />
      <path d="M17 13H4.5M7 10.5 4.5 13 7 15.5" />
    </>
  ),
  'arrange.flipH': (
    <>
      <path d="M10 2.5v15" strokeDasharray="1.5 1.5" />
      <path d="M7.5 5.5v9l-5-4.5z" fill="currentColor" fillOpacity="0.45" />
      <path d="M12.5 5.5v9l5-4.5z" />
    </>
  ),
  'arrange.flipV': (
    <>
      <path d="M2.5 10h15" strokeDasharray="1.5 1.5" />
      <path d="M5.5 7.5h9l-4.5-5z" fill="currentColor" fillOpacity="0.45" />
      <path d="M5.5 12.5h9l-4.5 5z" />
    </>
  ),
  // The chain beside W and H: closed links when the aspect ratio is locked, apart when not.
  'aspect.locked': (
    <>
      <rect x="7" y="2.5" width="6" height="8" rx="3" />
      <rect x="7" y="9.5" width="6" height="8" rx="3" />
    </>
  ),
  'aspect.unlocked': (
    <>
      <path d="M7 7V5.5a3 3 0 0 1 6 0V7" />
      <path d="M7 13v1.5a3 3 0 0 0 6 0V13" />
      <path d="M10 8.6v2.8" strokeOpacity="0.5" />
    </>
  ),
  'shape.convertToPath': (
    <>
      <path d="M3.5 15.5C5 8 8 4.5 16.5 4.5" />
      <rect x="2" y="14" width="3" height="3" fill="var(--rb-bg, #fff)" />
      <rect x="15" y="3" width="3" height="3" fill="var(--rb-bg, #fff)" />
      <path d="M3.5 15.5L7 9.5" strokeOpacity="0.5" />
      <circle cx="7" cy="9.5" r="1" fill="currentColor" />
    </>
  ),
  // Style's row labels: a paint bucket (fill), a scribbled line (outline) and a letter (text).
  'style.fill': (
    <>
      <path d="M4 9.5l5.5-5.5 6 6-5.5 5.5a1 1 0 0 1-1.4 0L4 10.9a1 1 0 0 1 0-1.4z" />
      <path d="M4.5 10h11" />
      <path d="M17 12.5c.8 1.2 1.2 2 1.2 2.6a1.2 1.2 0 0 1-2.4 0c0-.6.4-1.4 1.2-2.6z" fill="currentColor" />
    </>
  ),
  'style.outline': <path d="M2.5 13.5c2-5 4-6 5-2.5s3 4.5 4.5 0 3.5-6 5.5-2.5" strokeWidth="1.6" />,
  'style.text': glyph('A', { fontWeight: 600 }),
};

export function Icon({ name }: { name: string }): ReactElement | null {
  const content = PATHS[name];
  if (!content) return null;
  return (
    <svg
      className="icon"
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {content}
    </svg>
  );
}
