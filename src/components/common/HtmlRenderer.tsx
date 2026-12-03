import React from 'react';
import { View, Text, StyleSheet, StyleProp, ViewStyle, TextStyle } from 'react-native';
import { FONTS } from '../../constants/theme';

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  deg: '°',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  bull: '•',
  middot: '·',
  times: '×',
  divide: '÷',
  plusmn: '±',
  minus: '−',
  le: '≤',
  ge: '≥',
  ne: '≠',
  asymp: '≈',
  pi: 'π',
  theta: 'θ',
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  delta: 'δ',
  radic: '√',
  infin: '∞',
  sup2: '²',
  sup3: '³',
  frac12: '½',
  frac14: '¼',
  frac34: '¾',
};

export function decodeHtmlEntities(input: string): string {
  if (!input) return '';
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isNaN(code) ? _ : String.fromCodePoint(code);
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isNaN(code) ? _ : String.fromCodePoint(code);
    })
    .replace(/&([a-zA-Z0-9]+);/g, (full, name) => NAMED_ENTITIES[name] ?? full);
}

export function stripHtmlToText(raw: string | null | undefined): string {
  if (!raw) return '';
  return decodeHtmlEntities(
    raw
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h[1-6]|blockquote)>/gi, '\n')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

interface InlineState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  code: boolean;
  sup: boolean;
  sub: boolean;
}

const DEFAULT_INLINE: InlineState = {
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  code: false,
  sup: false,
  sub: false,
};

interface InlineToken {
  text: string;
  state: InlineState;
}

function parseInlineTokens(html: string, initialState: InlineState = DEFAULT_INLINE): InlineToken[] {
  const tokens: InlineToken[] = [];
  const stack: InlineState[] = [{ ...initialState }];
  const tagRegex = /<(\/?)([a-zA-Z0-9]+)(?:\s+[^>]*)?\s*(\/?)>/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  const current = () => stack[stack.length - 1];

  while ((match = tagRegex.exec(html)) !== null) {
    if (match.index > lastIndex) {
      const rawText = html.slice(lastIndex, match.index);
      const decoded = decodeHtmlEntities(rawText);
      if (decoded) {
        tokens.push({ text: decoded, state: { ...current() } });
      }
    }

    const isClosing = match[1] === '/';
    const tag = match[2].toLowerCase();
    const isSelfClosing = match[3] === '/' || tag === 'br';

    if (tag === 'br') {
      tokens.push({ text: '\n', state: { ...current() } });
    } else if (!isClosing && !isSelfClosing) {
      const prev = current();
      const next: InlineState = { ...prev };
      if (tag === 'strong' || tag === 'b') next.bold = true;
      else if (tag === 'em' || tag === 'i') next.italic = true;
      else if (tag === 'u') next.underline = true;
      else if (tag === 's' || tag === 'del' || tag === 'strike') next.strike = true;
      else if (tag === 'code') next.code = true;
      else if (tag === 'sup') next.sup = true;
      else if (tag === 'sub') next.sub = true;
      stack.push(next);
    } else if (isClosing && stack.length > 1) {
      stack.pop();
    }

    lastIndex = tagRegex.lastIndex;
  }

  if (lastIndex < html.length) {
    const rawTail = html.slice(lastIndex);
    const decodedTail = decodeHtmlEntities(rawTail);
    if (decodedTail) {
      tokens.push({ text: decodedTail, state: { ...current() } });
    }
  }

  return tokens;
}

interface BlockNode {
  kind: 'paragraph' | 'heading' | 'listItem' | 'blockquote' | 'codeBlock';
  html: string;
  bullet?: string;
  headingLevel?: number;
}

function splitBlocks(rawHtml: string): BlockNode[] {
  const cleaned = rawHtml
    .replace(/\r\n/g, '\n')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .trim();

  if (!cleaned) return [];

  // Check if there are block-level tags
  const hasBlockTags = /<(p|div|h[1-6]|ul|ol|li|blockquote|pre)\b/i.test(cleaned);
  if (!hasBlockTags) {
    return [{ kind: 'paragraph', html: cleaned }];
  }

  const blocks: BlockNode[] = [];
  let work = cleaned;

  // Replace lists with explicit listItem markers before splitting blocks
  work = work.replace(/<ol\b[^>]*>([\s\S]*?)<\/ol>/gi, (_, inner) => {
    let idx = 1;
    return inner.replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (__: string, liHtml: string) => {
      const marker = `<__li_item__ data-bullet="${idx++}.">${liHtml}</__li_item__>`;
      return marker;
    });
  });

  work = work.replace(/<ul\b[^>]*>([\s\S]*?)<\/ul>/gi, (_, inner) => {
    return inner.replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (__: string, liHtml: string) => {
      return `<__li_item__ data-bullet="•">${liHtml}</__li_item__>`;
    });
  });

  const blockRegex = /<(p|div|h[1-6]|blockquote|pre|__li_item__)(?:\s+data-bullet="([^"]*)")?[^>]*>([\s\S]*?)<\/\1>/gi;
  let lastIndex = 0;
  let m: RegExpExecArray | null;

  while ((m = blockRegex.exec(work)) !== null) {
    const between = work.slice(lastIndex, m.index).trim();
    if (between) {
      blocks.push({ kind: 'paragraph', html: between });
    }

    const tag = m[1].toLowerCase();
    const bullet = m[2];
    const innerHtml = m[3].trim();

    if (innerHtml) {
      if (tag === '__li_item__') {
        blocks.push({ kind: 'listItem', html: innerHtml, bullet: bullet || '•' });
      } else if (tag.startsWith('h')) {
        blocks.push({
          kind: 'heading',
          html: innerHtml,
          headingLevel: Number(tag.slice(1)) || 2,
        });
      } else if (tag === 'blockquote') {
        blocks.push({ kind: 'blockquote', html: innerHtml });
      } else if (tag === 'pre') {
        blocks.push({ kind: 'codeBlock', html: innerHtml });
      } else {
        blocks.push({ kind: 'paragraph', html: innerHtml });
      }
    }

    lastIndex = blockRegex.lastIndex;
  }

  const tail = work.slice(lastIndex).trim();
  if (tail) {
    blocks.push({ kind: 'paragraph', html: tail });
  }

  return blocks.length > 0 ? blocks : [{ kind: 'paragraph', html: cleaned }];
}

export interface HtmlRendererProps {
  content: string | null | undefined;
  fontSize?: number;
  lineHeight?: number;
  color?: string;
  baseFontFamily?: string;
  paragraphGap?: number;
  inline?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
}

export const HtmlRenderer: React.FC<HtmlRendererProps> = ({
  content,
  fontSize = 15.5,
  lineHeight = 23,
  color = '#0F172A',
  baseFontFamily = FONTS.regular,
  paragraphGap = 8,
  inline = false,
  style,
  textStyle,
}) => {
  if (!content) return null;

  const renderTokens = (
    tokens: InlineToken[],
    overrideSize?: number,
    overrideLineHeight?: number,
    overrideFont?: string
  ) => {
    const fs = overrideSize ?? fontSize;
    const lh = overrideLineHeight ?? lineHeight;
    const baseFont = overrideFont ?? baseFontFamily;

    return tokens.map((tok, i) => {
      const s = tok.state;
      let fontFamily = baseFont;
      if (s.code) fontFamily = FONTS.consolas;
      else if (s.bold) fontFamily = FONTS.bold;

      const decs: ('underline' | 'line-through')[] = [];
      if (s.underline) decs.push('underline');
      if (s.strike) decs.push('line-through');

      return (
        <Text
          key={i}
          style={[
            {
              fontFamily,
              fontSize: s.sup || s.sub ? Math.max(10, Math.round(fs * 0.72)) : fs,
              lineHeight: lh,
              color: s.bold ? '#0F172A' : color,
              fontStyle: s.italic ? 'italic' : 'normal',
              textDecorationLine: decs.length > 0 ? decs.join(' ') as any : 'none',
              backgroundColor: s.code ? '#F1F5F9' : undefined,
            },
            textStyle,
          ]}
        >
          {tok.text}
        </Text>
      );
    });
  };

  if (inline) {
    const tokens = parseInlineTokens(stripHtmlBlocksToInline(content));
    return (
      <Text style={[{ fontFamily: baseFontFamily, fontSize, lineHeight, color }, textStyle]}>
        {renderTokens(tokens)}
      </Text>
    );
  }

  const blocks = splitBlocks(content);

  return (
    <View style={style}>
      {blocks.map((block, idx) => {
        const isLast = idx === blocks.length - 1;
        const marginBottom = isLast ? 0 : paragraphGap;

        if (block.kind === 'heading') {
          const hSize = block.headingLevel === 1 ? 20 : block.headingLevel === 2 ? 18 : 16;
          const hLine = hSize + 6;
          const tokens = parseInlineTokens(block.html, { ...DEFAULT_INLINE, bold: true });
          return (
            <Text key={idx} style={{ marginBottom }}>
              {renderTokens(tokens, hSize, hLine, FONTS.title)}
            </Text>
          );
        }

        if (block.kind === 'listItem') {
          const tokens = parseInlineTokens(block.html);
          return (
            <View key={idx} style={[styles.listRow, { marginBottom: isLast ? 0 : 4 }]}>
              <Text
                style={{
                  fontFamily: baseFontFamily,
                  fontSize,
                  lineHeight,
                  color,
                  width: 18,
                }}
              >
                {block.bullet}
              </Text>
              <Text style={styles.listContent}>{renderTokens(tokens)}</Text>
            </View>
          );
        }

        if (block.kind === 'blockquote') {
          const tokens = parseInlineTokens(block.html, { ...DEFAULT_INLINE, italic: true });
          return (
            <View key={idx} style={[styles.blockquote, { marginBottom }]}>
              <Text>{renderTokens(tokens)}</Text>
            </View>
          );
        }

        if (block.kind === 'codeBlock') {
          const tokens = parseInlineTokens(block.html, { ...DEFAULT_INLINE, code: true });
          return (
            <View key={idx} style={[styles.codeBlock, { marginBottom }]}>
              <Text>{renderTokens(tokens, 13, 19, FONTS.consolas)}</Text>
            </View>
          );
        }

        const tokens = parseInlineTokens(block.html);
        return (
          <Text key={idx} style={{ marginBottom }}>
            {renderTokens(tokens)}
          </Text>
        );
      })}
    </View>
  );
};

function stripHtmlBlocksToInline(html: string): string {
  return html
    .replace(/<\/(p|div|h[1-6]|li)>/gi, ' ')
    .replace(/<(p|div|h[1-6]|ul|ol|li)\b[^>]*>/gi, '')
    .trim();
}

const styles = StyleSheet.create({
  listRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingLeft: 4,
  },
  listContent: {
    flex: 1,
  },
  blockquote: {
    borderLeftWidth: 3,
    borderLeftColor: '#CBD5E1',
    paddingLeft: 12,
  },
  codeBlock: {
    backgroundColor: '#F1F5F9',
    borderRadius: 8,
    padding: 10,
  },
});

export default HtmlRenderer;
