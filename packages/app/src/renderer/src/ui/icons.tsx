import type { ReactElement } from 'react';

/** Small line icons for the ribbon, 20×20, drawn in currentColor. */
const PATHS: Record<string, ReactElement> = {
  'slide.new': (
    <>
      <rect x="2.5" y="4.5" width="15" height="11" rx="1" />
      <path d="M10 7.5v5M7.5 10h5" />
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
  'edit.undo': <path d="M7 5L3.5 8.5 7 12M4 8.5h8a4.5 4.5 0 0 1 0 9H9" />,
  'edit.redo': <path d="M13 5l3.5 3.5L13 12M16 8.5H8a4.5 4.5 0 0 0 0 9h3" />,
  'edit.delete': <path d="M4.5 6h11M8 6V4h4v2M6 6l.8 10.5h6.4L14 6" />,
  'insert.rectangle': <rect x="3" y="5" width="14" height="10" rx="0.5" />,
  'file.new': <path d="M5 2.5h6.5l3.5 3.5v11.5H5zM11.5 2.5V6H15" />,
  'file.open': <path d="M2.5 5.5v10h13l2-7h-13l-2 7M2.5 5.5h5l1.5 1.5h6v1.5" />,
  'file.saveAs': <path d="M4 3.5h10l2.5 2.5v10.5h-12.5zM7 3.5v4h6v-4M7 16.5v-5h6v5" />,
  'design.size16x9': <rect x="2" y="5.5" width="16" height="9" rx="0.5" />,
  'design.size4x3': <rect x="4" y="4" width="12" height="12" rx="0.5" transform="scale(1 0.75) translate(0 3.3)" />,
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
