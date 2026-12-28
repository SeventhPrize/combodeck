/**
 * The About popup, opened by clicking the ComboDeck logo in the header (or `help.about`): what
 * ComboDeck is, its copyright and license with links to them and to the source on GitHub, and
 * credits for the work it is built on (decision 0048). The copyright comes from the repository's
 * NOTICE file, the license's name from LICENSE and the credits from THIRD_PARTY_NOTICES.md, all
 * bundled as text, so there is one copy of each to keep current. The full license texts of the
 * shipped packages are collected at build time (`virtual:third-party-licenses`) and loaded only when
 * asked for.
 */
import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import LICENSE_TEXT from '../../../../../../LICENSE?raw';
import NOTICE_TEXT from '../../../../../../NOTICE?raw';
import NOTICES_TEXT from '../../../../../../THIRD_PARTY_NOTICES.md?raw';
import appPackage from '../../../../package.json';
import { useEditor } from '../editor/store.ts';
import { useEscape } from './useEscape.ts';

export const REPOSITORY_URL = 'https://github.com/SeventhPrize/combodeck';
/** The license and notice on the repository's default branch (`HEAD`). */
const LICENSE_URL = `${REPOSITORY_URL}/blob/HEAD/LICENSE`;
const NOTICE_URL = `${REPOSITORY_URL}/blob/HEAD/NOTICE`;

/** The ComboDeck mark (decision 0042), drawn in the current text colour. */
export function BrandMark({ className }: { className?: string }): ReactElement {
  return (
    <svg className={className} viewBox="-100 -100 200 200" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeLinecap="round">
        <path d="M 23.682 88.382 A 91.5 91.5 0 1 1 23.682 -88.382" strokeWidth={17} />
        <path d="M 57.88 -64.282 A 86.5 86.5 0 0 1 57.88 64.282" strokeWidth={27} />
        <path d="M 44 -15 V 15" strokeWidth={16} />
      </g>
    </svg>
  );
}

/** One table of THIRD_PARTY_NOTICES.md, under the heading of its section. */
export interface NoticeTable {
  title: string;
  header: string[];
  rows: string[][];
}

/** The tables of a notices file in Markdown, each with its section heading; prose is left out. */
export function noticeTables(markdown: string): NoticeTable[] {
  const tables: NoticeTable[] = [];
  let title = '';
  let current: NoticeTable | null = null;
  for (const line of markdown.split(/\r?\n/)) {
    if (line.startsWith('## ')) {
      title = line.slice(3).trim();
      current = null;
      continue;
    }
    if (!line.trimStart().startsWith('|')) {
      current = null;
      continue;
    }
    const cells = line
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((c) => c.trim());
    if (cells.every((c) => /^:?-+:?$/.test(c))) continue;
    if (!current) {
      current = { title, header: cells, rows: [] };
      tables.push(current);
    } else current.rows.push(cells);
  }
  return tables;
}

/**
 * The license's name from its first lines ("Apache License" and "Version 2.0, …" make "Apache License
 * 2.0"; "MIT License" stays as it is).
 */
export function licenseName(text: string): string {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== '');
  const name = lines[0] ?? 'License';
  const version = /^Version\s+(\d+(\.\d+)*)/i.exec(lines[1] ?? '');
  // A no-break space keeps the version with the name when the sentence wraps.
  return version ? `${name}\u00a0${version[1]}` : name;
}

/** The copyright lines of a NOTICE or LICENSE file, written with ©. */
export function copyrightLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^copyright\s+(\(c\)\s*|©\s*)?\d/i.test(l))
    .map((l) => l.replace(/^copyright\s*(\(c\)|©)?\s*/i, '© '));
}

/**
 * A table cell's Markdown as React nodes: links become links (or plain text, with `links` off), and
 * code spans plain text, so every cell reads alike.
 */
function inline(text: string, links = true): ReactNode[] {
  const out: ReactNode[] = [];
  const pattern = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|`([^`]+)`/g;
  let last = 0;
  for (const m of text.matchAll(pattern)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1] !== undefined && links) out.push(<ExternalLink key={m.index} href={m[2] ?? ''}>{m[1]}</ExternalLink>);
    else out.push(m[1] ?? m[3]);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** A link that opens in the user's browser (the main process sends https links there). */
function ExternalLink({ href, children }: { href: string; children: ReactNode }): ReactElement {
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}


type Pane = 'about' | 'credits';

export function AboutDialog(): ReactElement | null {
  const open = useEditor((s) => s.aboutDialog);
  if (!open) return null;
  return <About />;
}

function About(): ReactElement {
  const [pane, setPane] = useState<Pane>('about');
  const close = () => useEditor.setState({ aboutDialog: false });
  useEscape(close);
  const tab = (id: Pane, label: string) => (
    <button type="button" role="tab" aria-selected={pane === id} onClick={() => setPane(id)}>
      {label}
    </button>
  );
  return (
    <div className="dialog-backdrop" onPointerDown={close}>
      <div className="dialog about-dialog" role="dialog" aria-label="About ComboDeck" onPointerDown={(e) => e.stopPropagation()}>
        <div className="about-head">
          <BrandMark className="about-mark" />
          <div>
            <h2 className="about-name">ComboDeck</h2>
            <div className="muted">Version {appPackage.version}</div>
          </div>
        </div>
        <div className="pane-tabs" role="tablist">
          {tab('about', 'About')}
          {tab('credits', 'Acknowledgements')}
        </div>
        <div className="about-body" role="tabpanel">
          {pane === 'about' && <AboutPane />}
          {pane === 'credits' && <Credits />}
        </div>
        <div className="dialog-buttons">
          <button type="button" autoFocus onClick={close}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

function AboutPane(): ReactElement {
  return (
    <>
      <p>ComboDeck is a slide editor that brings together:</p>
      <ul>
        <li>Slide editing with familiar presentation tools</li>
        <li>Precise vector drawing</li>
        <li>Native TeX math</li>
        <li>Live figures and tables that update when their source files change</li>
        <li>Citations in standard styles</li>
        <li>AI collaboration: a plain-text file format, a command line, a Python library and an MCP server</li>
      </ul>
      {copyrightLines(NOTICE_TEXT).map((line) => (
        <p key={line} className="about-copyright">
          {line}
        </p>
      ))}
      <p>
        ComboDeck is open-source software released under the {licenseName(LICENSE_TEXT)}. It is free to use, change
        and share, including for commercial work. See the <ExternalLink href={REPOSITORY_URL}>source code</ExternalLink>,{' '}
        <ExternalLink href={LICENSE_URL}>license</ExternalLink> and <ExternalLink href={NOTICE_URL}>notice</ExternalLink>.
      </p>
    </>
  );
}

/**
 * The columns the Acknowledgements tab shows: the first (what the work is, linked to it) and its
 * license (plain text).
 */
function shownColumns(header: string[]): number[] {
  const license = header.findIndex((h) => /^licen[cs]e$/i.test(h));
  return license > 0 ? [0, license] : header.map((_, i) => i);
}

function Credits(): ReactElement {
  const [texts, setTexts] = useState<string | null | 'loading'>(null);
  useEffect(() => {
    if (texts !== 'loading') return;
    let live = true;
    void import('virtual:third-party-licenses').then((m) => live && setTexts(m.default));
    return () => {
      live = false;
    };
  }, [texts]);
  if (texts !== null) {
    return (
      <>
        <p>
          <button type="button" className="link" onClick={() => setTexts(null)}>
            Back to the acknowledgements
          </button>
        </p>
        {texts === 'loading' ? <p className="muted">Loading the license texts.</p> : <pre className="about-license about-texts">{texts}</pre>}
      </>
    );
  }
  const tables = noticeTables(NOTICES_TEXT);
  return (
    <>
      <p>
        ComboDeck is built on others' work. See their{' '}
        <button type="button" className="link" onClick={() => setTexts('loading')}>
          full license texts
        </button>
        .
      </p>
      {tables.map((t) => {
        const cols = shownColumns(t.header);
        const pick = (cells: string[]) => cols.map((i) => cells[i] ?? '');
        return (
          <section key={t.title} className="about-credits">
            <h3>{t.title}</h3>
            <table>
              <thead>
                <tr>
                  {pick(t.header).map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {t.rows.map((row, r) => (
                  <tr key={r}>
                    {pick(row).map((cell, c) => (
                      <td key={c}>{inline(cell, c === 0)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })}
    </>
  );
}
