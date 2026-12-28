/**
 * The canvas's right-click menu (decision 0041): for the selection, for an object inherited from the
 * parent slide, or for the empty slide. It shows only what applies to what was clicked, greys out
 * what cannot run now, and groups the rest in submenus (Copy as, Order, Align, Flip, Combine). Shift+F10 and the Menu key open it at the selection.
 */
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactElement, type ReactNode } from 'react';
import { walkObjects, type SlideObject } from '@combodeck/core';
import { appCommand, isEnabled } from '../editor/appCommands.ts';
import { dispatch, select, setCurrentSlide, useEditor } from '../editor/store.ts';
import { CmdItem } from './Ribbon.tsx';
import { closeObjectMenu, useObjectMenu, type ObjectMenuAt } from '../editor/objectMenuState.ts';

/** A command item shown only when it can run (type-specific items: hide what does not apply). */
function IfCmd({ id, label, close }: { id: string; label?: string; close: () => void }): ReactElement | null {
  const enabled = useEditor((s) => isEnabled(appCommand(id), s));
  return enabled ? <CmdItem id={id} {...(label ? { label } : {})} close={close} /> : null;
}

/** The items of `menu` itself (not of its submenus) that can be pressed. */
const items = (menu: Element) => [...menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')].filter((b) => b.parentElement?.closest('[role="menu"]') === menu);

/** A menu item that opens a submenu beside it, on hover, click or the Right arrow key. */
function Sub({ label, open, setOpen, children }: { label: string; open: boolean; setOpen: (open: boolean) => void; children: ReactNode }): ReactElement {
  const pop = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [flip, setFlip] = useState({ left: false, up: 0 });
  useEffect(() => {
    if (!open) return;
    const r = pop.current?.getBoundingClientRect();
    if (!r) return;
    setFlip({ left: r.right > window.innerWidth - 4, up: Math.max(0, r.bottom - (window.innerHeight - 4)) });
  }, [open]);
  const onKey = (e: ReactKeyboardEvent) => {
    if (e.key === 'ArrowRight' && e.target === trigger.current) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(true);
      requestAnimationFrame(() => pop.current && items(pop.current)[0]?.focus());
    } else if (e.key === 'ArrowLeft' && e.target !== trigger.current) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    }
  };
  return (
    <div className="menu-sub" onMouseEnter={() => setOpen(true)} onKeyDown={onKey}>
      <button
        ref={trigger}
        type="button"
        role="menuitem"
        aria-haspopup="menu"
        aria-expanded={open}
        className="menu-item"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen(!open)}
      >
        <span className="menu-label">{label}</span>
        <span className="menu-keys" aria-hidden="true">
          ›
        </span>
      </button>
      {open && (
        <div
          ref={pop}
          className="block-menu-pop object-submenu"
          role="menu"
          aria-label={label}
          style={flip.left ? { right: '100%', left: 'auto', top: -5 - flip.up } : { top: -5 - flip.up }}
        >
          {children}
        </div>
      )}
    </div>
  );
}

function selectedOf(objects: readonly SlideObject[], selection: readonly string[]): SlideObject[] {
  return [...walkObjects(objects)].filter((o) => selection.includes(o.id));
}

export function ObjectMenu(): ReactElement | null {
  const at = useObjectMenu((s) => s.at);
  return at ? <MenuAt key={`${at.x},${at.y},${at.kind}`} at={at} /> : null;
}

function MenuAt({ at }: { at: ObjectMenuAt }): ReactElement {
  const close = closeObjectMenu;
  const slide = useEditor((s) => s.deck.slides.find((x) => x.id === s.currentSlideId));
  const selection = useEditor((s) => s.selection);
  const root = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState({ left: at.x, top: at.y });
  const [sub, setSub] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);

  useEffect(() => {
    const away = (e: PointerEvent) => {
      if (!(e.target instanceof Node) || !root.current?.contains(e.target)) close();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      close();
    };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', esc, true);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('keydown', esc, true);
      window.removeEventListener('blur', close);
    };
  }, [close]);
  // Keep the menu inside the window.
  useEffect(() => {
    const r = root.current?.getBoundingClientRect();
    if (!r) return;
    setPlace({ left: Math.max(4, Math.min(at.x, window.innerWidth - r.width - 4)), top: Math.max(4, Math.min(at.y, window.innerHeight - r.height - 4)) });
    if (at.keyboard && root.current) items(root.current)[0]?.focus();
  }, [at]);

  // Up and Down move between the items of the menu that has the focus. No key reaches the slide
  // while the menu is open (Enter must press the item, not edit the object).
  const onKey = (e: ReactKeyboardEvent) => {
    e.stopPropagation();
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const active = document.activeElement;
    const menu = active?.closest('[role="menu"]') ?? root.current;
    if (!menu) return;
    e.preventDefault();
    const list = items(menu);
    const i = list.indexOf(active as HTMLButtonElement);
    const next = e.key === 'ArrowDown' ? (i + 1) % list.length : (i - 1 + list.length) % list.length;
    list[i < 0 ? 0 : next]?.focus();
  };

  const objects = slide?.objects ?? [];
  const sel = selectedOf(objects, selection);
  const one = sel.length === 1 ? sel[0] : undefined;
  const subProps = (name: string) => ({ open: sub === name, setOpen: (o: boolean) => setSub(o ? name : sub === name ? null : sub) });
  /** Hover on a plain item closes an open submenu. */
  const leaveSub = () => setSub(null);

  const setFlag = (flag: 'locked' | 'hidden', on: boolean) => {
    if (!slide) return;
    const key = `flag-${Date.now()}`;
    const label = flag === 'locked' ? (on ? 'Lock' : 'Unlock') : on ? 'Hide' : 'Show';
    for (const o of sel) dispatch('object.update', { slide: slide.id, id: o.id, props: { [flag]: on || undefined } }, { label, coalesceKey: key });
    if (on) select([]);
    close();
  };
  const rename = (name: string) => {
    if (slide && one && name.trim() !== (one.name ?? '')) dispatch('object.update', { slide: slide.id, id: one.id, props: { name: name.trim() || undefined } }, { label: 'Rename' });
    close();
  };
  const plainItem = (label: string, run: () => void) => (
    <button type="button" role="menuitem" className="menu-item" onMouseEnter={leaveSub} onMouseDown={(e) => e.preventDefault()} onClick={run}>
      <span className="menu-label">{label}</span>
    </button>
  );

  let body: ReactNode;
  if (at.kind === 'inherited' && slide) {
    const id = at.inheritedId!;
    body = (
      <>
        {plainItem('Hide on This Slide', () => {
          dispatch('slide.hideInherited', { slide: slide.id, ids: [id], hidden: true }, { label: 'Hide Inherited Object' });
          close();
        })}
        {slide.parent &&
          plainItem('Go to Parent Slide', () => {
            setCurrentSlide(slide.parent!);
            close();
          })}
        <p className="menu-note muted">This object comes from the parent slide. Change it there, or change how it looks here in the Layers panel.</p>
      </>
    );
  } else if (at.kind === 'slide' || sel.length === 0) {
    body = (
      <div onMouseEnter={leaveSub} style={{ display: 'contents' }}>
        <CmdItem id="edit.paste" close={close} />
        <CmdItem id="edit.selectAll" label="Select All" close={close} />
        <hr />
        <CmdItem id="view.grid" close={close} />
        <CmdItem id="view.snapGrid" close={close} />
        <CmdItem id="view.guideV" close={close} />
        <CmdItem id="view.guideH" close={close} />
        <hr />
        <CmdItem id="design.slideSize" close={close} />
        <CmdItem id="design.theme" close={close} />
      </div>
    );
  } else {
    const many = sel.length > 1;
    const toSlide = !many;
    body = (
      <>
        {renaming && one ? (
          <input
            className="slide-rename"
            aria-label="Object name"
            autoFocus
            defaultValue={one.name ?? ''}
            placeholder="Name this object"
            onBlur={(e) => rename(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') rename((e.target as HTMLInputElement).value);
              if (e.key === 'Escape') close();
            }}
          />
        ) : null}
        <div onMouseEnter={leaveSub} style={{ display: 'contents' }}>
          <CmdItem id="edit.cut" close={close} />
          <CmdItem id="edit.copy" label={many ? 'Copy as Objects' : 'Copy as Object'} close={close} />
          {/* A picture is what other apps most often want, so it sits beside Copy (decision 0041). */}
          <CmdItem id="edit.copyAsPng" close={close} />
        </div>
        <Sub label="Copy as" {...subProps('copy')}>
          <CmdItem id="edit.copyAsSvg" label="Copy as SVG" close={close} />
          <CmdItem id="edit.copyAsText" close={close} />
          <CmdItem id="edit.copyAsJson" label="Copy as JSON" close={close} />
        </Sub>
        {/* No Paste here: it would add new objects, not put anything into this one; the slide's menu has it. */}
        <div onMouseEnter={leaveSub} style={{ display: 'contents' }}>
          <CmdItem id="edit.duplicate" close={close} />
          <CmdItem id="edit.delete" close={close} />
          <hr />
          <CmdItem id="edit.copyLook" close={close} />
          <CmdItem id="edit.pasteLook" close={close} />
          <hr />
        </div>
        <Sub label="Order" {...subProps('order')}>
          <CmdItem id="arrange.front" close={close} />
          <CmdItem id="arrange.forward" close={close} />
          <CmdItem id="arrange.backward" close={close} />
          <CmdItem id="arrange.back" close={close} />
        </Sub>
        <Sub label={toSlide ? 'Align to Slide' : 'Align'} {...subProps('align')}>
          <CmdItem id="align.left" close={close} />
          <CmdItem id="align.center" close={close} />
          <CmdItem id="align.right" close={close} />
          <hr />
          <CmdItem id="align.top" close={close} />
          <CmdItem id="align.middle" close={close} />
          <CmdItem id="align.bottom" close={close} />
          {sel.length >= 3 && (
            <>
              <hr />
              <CmdItem id="align.distributeH" close={close} />
              <CmdItem id="align.distributeV" close={close} />
            </>
          )}
        </Sub>
        {/* No rotation here: turning is a matter of degrees, done with the handle or the panel. */}
        <Sub label="Flip" {...subProps('flip')}>
          <CmdItem id="arrange.flipH" close={close} />
          <CmdItem id="arrange.flipV" close={close} />
        </Sub>
        <div onMouseEnter={leaveSub} style={{ display: 'contents' }}>
          <IfCmd id="arrange.group" close={close} />
          <IfCmd id="arrange.ungroup" close={close} />
          <IfCmd id="arrange.release" close={close} />
        </div>
        <CombineSub close={close} subProps={subProps('combine')} />
        <div onMouseEnter={leaveSub} style={{ display: 'contents' }}>
          <TypeItems close={close} />
          <hr />
          {one && !renaming && plainItem('Rename', () => setRenaming(true))}
          {plainItem(sel.every((o) => o.locked) ? 'Unlock' : 'Lock', () => setFlag('locked', !sel.every((o) => o.locked)))}
          {plainItem('Hide', () => setFlag('hidden', true))}
        </div>
      </>
    );
  }

  return (
    <div
      ref={root}
      className="block-menu-pop slide-menu object-menu"
      role="menu"
      aria-label={at.kind === 'slide' ? 'Slide' : 'Object'}
      style={{ position: 'fixed', ...place }}
      onKeyDown={onKey}
      // The menu sits inside the canvas: its clicks must not start a gesture on the slide.
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {body}
    </div>
  );
}

/** Combine (two or more shapes): the four pathfinder commands, when they can run. */
function CombineSub({ close, subProps }: { close: () => void; subProps: { open: boolean; setOpen: (o: boolean) => void } }): ReactElement | null {
  const can = useEditor((s) => isEnabled(appCommand('shape.unite'), s));
  if (!can) return null;
  return (
    <Sub label="Combine Shapes" {...subProps}>
      <CmdItem id="shape.unite" close={close} />
      <CmdItem id="shape.intersect" close={close} />
      <CmdItem id="shape.subtract" close={close} />
      <CmdItem id="shape.exclude" close={close} />
    </Sub>
  );
}

/** Items for the kind of object selected (pictures, tables, shapes, text, symbols), with their labels. */
const TYPE_ITEMS: [id: string, label?: string][] = [
  ['picture.crop'],
  ['picture.changeSource', 'Change Picture'],
  ['picture.refresh', 'Refresh Picture'],
  ['picture.freeze', 'Freeze Picture'],
  ['table.insertRowAbove'],
  ['table.insertRowBelow'],
  ['table.insertColumnLeft'],
  ['table.insertColumnRight'],
  ['table.deleteRows'],
  ['table.deleteColumns'],
  ['table.mergeCells'],
  ['table.splitCell'],
  ['table.refresh', 'Refresh Table'],
  ['shape.convertToPath'],
  ['shape.outlineStroke'],
  ['shape.textToOutlines'],
  ['symbol.detach'],
];

/** The items that apply to the selection, after a rule; nothing when none applies. */
function TypeItems({ close }: { close: () => void }): ReactElement | null {
  const shown = useEditor((s) => TYPE_ITEMS.filter(([id]) => isEnabled(appCommand(id), s)).map(([id]) => id).join(' '));
  if (!shown) return null;
  const ids = shown.split(' ');
  return (
    <>
      <hr />
      {TYPE_ITEMS.filter(([id]) => ids.includes(id)).map(([id, label]) => (
        <CmdItem key={id} id={id} {...(label ? { label } : {})} close={close} />
      ))}
    </>
  );
}
