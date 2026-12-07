import type { AdvisorBlock, AdvisorFacts } from './blocks';
import { formatValue, isMasked, type AdvisorFormatContext } from './format';

/**
 * The assistant's text as a small, safe node tree. Only what the advisor
 * writes: paragraphs (separated by a blank line), `- ` bullet lists,
 * `**bold**`, figures `[[f3]]` (resolved from the turn's facts and
 * formatted here; unknown → "—") and block placements `[[block:b2]]`.
 * Anything else (links, HTML, headings) stays plain text: the apps render
 * text nodes as text, never as markup.
 *
 * While streaming, an unfinished placeholder at the end (`[[f`, `[`) is
 * hidden until it's complete, and an open `**` is bold to the end.
 */

export type RichInline =
  | { type: 'text'; text: string }
  | { type: 'bold'; children: RichLeaf[] }
  | RichFact;

export interface RichFact {
  type: 'fact';
  id: string;
  /** Formatted value ("—" when unknown). */
  text: string;
  /** Hidden by "Ocultar montos" or the privacy PIN. */
  masked: boolean;
  missing: boolean;
}

export type RichLeaf = { type: 'text'; text: string } | RichFact;

export type RichNode =
  | { type: 'paragraph'; children: RichInline[] }
  | { type: 'list'; items: RichInline[][] }
  | { type: 'block'; id: string; block: AdvisorBlock };

export interface RichTextOptions {
  facts: AdvisorFacts;
  /** The message's blocks: placed where the text says, the rest at the end. */
  blocks?: readonly AdvisorBlock[];
  format: AdvisorFormatContext;
  /** The text is still arriving. */
  streaming?: boolean;
  /** Put blocks the text never placed at the end (default true). */
  appendUnplaced?: boolean;
}

const BLOCK_RE = /\[\[block:([A-Za-z0-9_-]+)\]\]/g;
const INLINE_RE = /\*\*|\[\[([A-Za-z0-9_-]+)\]\]/g;

/** Hides an unfinished `[[…` (or a lone `[`) at the end of streaming text. */
export function trimPartial(text: string): string {
  const open = text.lastIndexOf('[[');
  if (open !== -1 && text.indexOf(']]', open) === -1) {
    return text.slice(0, open);
  }
  return text.endsWith('[') ? text.slice(0, -1) : text;
}

export function parseRichText(
  raw: string,
  options: RichTextOptions,
): RichNode[] {
  const { blocks = [], streaming = false, appendUnplaced = true } = options;
  const text = (streaming ? trimPartial(raw) : raw).replace(/\r\n?/g, '\n');
  const byId = new Map(blocks.map((b) => [b.id, b]));
  const placed = new Set<string>();
  const nodes: RichNode[] = [];

  let last = 0;
  for (const match of text.matchAll(BLOCK_RE)) {
    nodes.push(...parseFlow(text.slice(last, match.index), options, streaming));
    last = match.index + match[0].length;
    const block = byId.get(match[1]!);
    if (block && !placed.has(block.id)) {
      placed.add(block.id);
      nodes.push({ type: 'block', id: block.id, block });
    }
  }
  nodes.push(...parseFlow(text.slice(last), options, streaming));

  if (appendUnplaced) {
    for (const block of blocks) {
      if (!placed.has(block.id)) {
        nodes.push({ type: 'block', id: block.id, block });
      }
    }
  }
  return nodes;
}

/** Paragraphs and lists of a piece of text without block placements. */
function parseFlow(
  text: string,
  options: RichTextOptions,
  streaming: boolean,
): RichNode[] {
  const nodes: RichNode[] = [];
  for (const chunk of text.split(/\n[ \t]*\n/)) {
    let paragraph: string[] = [];
    let items: string[] = [];
    const flushParagraph = () => {
      const body = paragraph.join('\n').trim();
      if (body) {
        nodes.push({
          type: 'paragraph',
          children: parseInline(body, options, streaming),
        });
      }
      paragraph = [];
    };
    const flushList = () => {
      if (items.length) {
        nodes.push({
          type: 'list',
          items: items.map((item) => parseInline(item, options, streaming)),
        });
      }
      items = [];
    };
    for (const line of chunk.split('\n')) {
      const bullet = /^\s*-\s+(.*)$/.exec(line);
      if (bullet) {
        flushParagraph();
        if (bullet[1]!.trim()) items.push(bullet[1]!.trim());
      } else if (items.length && /^\s{2,}\S/.test(line)) {
        // An indented line continues the bullet above.
        items[items.length - 1] += ` ${line.trim()}`;
      } else {
        flushList();
        paragraph.push(line);
      }
    }
    flushParagraph();
    flushList();
  }
  return nodes;
}

function factNode(id: string, options: RichTextOptions): RichFact {
  const value = options.facts[id];
  if (!value)
    return { type: 'fact', id, text: '—', masked: false, missing: true };
  return {
    type: 'fact',
    id,
    text: formatValue(value, options.format),
    masked: isMasked(value, options.format),
    missing: false,
  };
}

function pushText(list: { type: string }[], text: string) {
  if (!text) return;
  const prev = list[list.length - 1] as
    | { type: string; text?: string }
    | undefined;
  if (prev?.type === 'text') prev.text += text;
  else list.push({ type: 'text', text } as RichLeaf);
}

/** `**bold**` and `[[f3]]` inside one paragraph or list item. */
function parseInline(
  text: string,
  options: RichTextOptions,
  streaming: boolean,
): RichInline[] {
  const tokens = [...text.matchAll(INLINE_RE)];
  const boldMarks = tokens.filter((t) => t[0] === '**').length;
  // An unmatched last `**`: bold to the end while streaming, else literal.
  const lastLiteral = boldMarks % 2 === 1 && !streaming;
  let marksSeen = 0;

  const out: RichInline[] = [];
  let bold: RichLeaf[] | null = null;
  let last = 0;
  const target = () => (bold ?? out) as { type: string }[];

  for (const token of tokens) {
    pushText(target(), text.slice(last, token.index));
    last = token.index + token[0].length;
    if (token[0] === '**') {
      marksSeen++;
      if (lastLiteral && marksSeen === boldMarks) {
        pushText(target(), '**');
      } else if (bold) {
        if (bold.length) out.push({ type: 'bold', children: bold });
        bold = null;
      } else {
        bold = [];
      }
    } else {
      target().push(factNode(token[1]!, options));
    }
  }
  pushText(target(), text.slice(last));
  if (bold && (bold as RichLeaf[]).length) {
    out.push({ type: 'bold', children: bold });
  }
  return out;
}

/** The text as plain words (accessibility labels, copy to clipboard, previews). */
export function richPlainText(nodes: readonly RichNode[]): string {
  const inline = (list: readonly RichInline[]): string =>
    list.map((n) => (n.type === 'bold' ? inline(n.children) : n.text)).join('');
  return nodes
    .map((n) =>
      n.type === 'paragraph'
        ? inline(n.children)
        : n.type === 'list'
          ? n.items.map((item) => `• ${inline(item)}`).join('\n')
          : '',
    )
    .filter(Boolean)
    .join('\n\n');
}
