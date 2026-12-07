import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  Image,
  Modal,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
  StyleProp,
  ViewStyle,
  TextStyle,
  Dimensions,
} from 'react-native';
import { X } from 'lucide-react-native';
import { FONTS } from '../../constants/theme';
import { API_BASE_URL, getAuthToken } from '../../services/api';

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

export function resolveMediaUrl(rawSrc: string): string {
  const cleaned = decodeHtmlEntities(rawSrc).trim();
  if (!cleaned) return '';
  if (/^(https?:\/\/|data:|file:)/i.test(cleaned)) {
    return cleaned;
  }
  if (cleaned.startsWith('//')) {
    return `https:${cleaned}`;
  }
  const base = API_BASE_URL.replace(/\/+$/, '');
  const path = cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
  return `${base}${path}`;
}

export interface HtmlImageProps {
  src: string;
  alt?: string;
  style?: StyleProp<ViewStyle>;
}

export const HtmlImage: React.FC<HtmlImageProps> = ({ src, alt, style }) => {
  const uri = resolveMediaUrl(src);
  const [aspectRatio, setAspectRatio] = useState<number>(16 / 10);
  const [loading, setLoading] = useState<boolean>(true);
  const [failed, setFailed] = useState<boolean>(false);
  const [previewOpen, setPreviewOpen] = useState<boolean>(false);

  useEffect(() => {
    if (!uri) return;
    setFailed(false);
    setLoading(true);
    let mounted = true;
    if (!uri.startsWith('data:')) {
      Image.getSize(
        uri,
        (w, h) => {
          if (mounted && w > 0 && h > 0) {
            setAspectRatio(w / h);
          }
        },
        () => {
          // fallback handled by onLoad
        }
      );
    }
    return () => {
      mounted = false;
    };
  }, [uri]);

  if (!uri) return null;

  const token = getAuthToken();
  const isBackendUrl = uri.startsWith(API_BASE_URL);
  const source =
    isBackendUrl && token
      ? { uri, headers: { Authorization: `Bearer ${token}` } }
      : { uri };

  const screenWidth = Dimensions.get('window').width;
  const previewWidth = Math.max(screenWidth - 24, 280);

  return (
    <>
      <TouchableOpacity
        style={[styles.imageCard, style]}
        onPress={() => setPreviewOpen(true)}
        activeOpacity={0.9}
        accessibilityLabel={alt || 'View image'}
      >
        {loading && !failed && (
          <View style={styles.imageLoaderOverlay}>
            <ActivityIndicator size="small" color="#2563EB" />
          </View>
        )}
        {failed ? (
          <View style={styles.imageErrorBox}>
            <Text style={styles.imageErrorText}>{alt || 'Image failed to load'}</Text>
          </View>
        ) : (
          <Image
            source={source}
            style={[styles.imageFill, { aspectRatio }]}
            resizeMode="contain"
            onLoad={(e) => {
              const srcSize = e.nativeEvent?.source;
              if (srcSize?.width > 0 && srcSize?.height > 0) {
                setAspectRatio(srcSize.width / srcSize.height);
              }
              setLoading(false);
            }}
            onError={() => {
              setLoading(false);
              setFailed(true);
            }}
          />
        )}
      </TouchableOpacity>

      <Modal
        visible={previewOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewOpen(false)}
      >
        <View style={styles.previewBackdrop}>
          <TouchableOpacity
            style={styles.previewCloseBtn}
            onPress={() => setPreviewOpen(false)}
            activeOpacity={0.8}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <X size={22} color="#FFFFFF" />
          </TouchableOpacity>

          <ScrollView
            style={styles.previewScroll}
            contentContainerStyle={styles.previewScrollContent}
            maximumZoomScale={3}
            minimumZoomScale={1}
            showsVerticalScrollIndicator={false}
          >
            <Image
              source={source}
              style={{
                width: previewWidth,
                aspectRatio,
                borderRadius: 8,
                backgroundColor: '#FFFFFF',
              }}
              resizeMode="contain"
            />
          </ScrollView>
        </View>
      </Modal>
    </>
  );
};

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
    const isSelfClosing = match[3] === '/' || tag === 'br' || tag === 'img';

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
  kind: 'paragraph' | 'heading' | 'listItem' | 'blockquote' | 'codeBlock' | 'image';
  html: string;
  bullet?: string;
  headingLevel?: number;
  src?: string;
  alt?: string;
}

function extractAttr(tagHtml: string, attrName: string): string | undefined {
  const regex = new RegExp(`${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = tagHtml.match(regex);
  return m ? (m[1] ?? m[2] ?? m[3]) : undefined;
}

function splitImagesInBlock(node: BlockNode): BlockNode[] {
  if (node.kind === 'image' || !/<img\b/i.test(node.html)) {
    return [node];
  }
  const imgRegex = /<img\b[^>]*>/gi;
  const result: BlockNode[] = [];
  let lastIndex = 0;
  let m: RegExpExecArray | null;

  while ((m = imgRegex.exec(node.html)) !== null) {
    const before = node.html.slice(lastIndex, m.index).trim();
    if (before && stripHtmlToText(before)) {
      result.push({ ...node, html: before });
    }
    const src = extractAttr(m[0], 'src');
    const alt = extractAttr(m[0], 'alt');
    if (src) {
      result.push({ kind: 'image', html: '', src, alt });
    }
    lastIndex = imgRegex.lastIndex;
  }

  const after = node.html.slice(lastIndex).trim();
  if (after && stripHtmlToText(after)) {
    result.push({ ...node, html: after });
  }

  return result;
}

function splitBlocks(rawHtml: string): BlockNode[] {
  const cleaned = rawHtml
    .replace(/\r\n/g, '\n')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .trim();

  if (!cleaned) return [];

  const hasBlockTags = /<(p|div|h[1-6]|ul|ol|li|blockquote|pre)\b/i.test(cleaned);
  if (!hasBlockTags) {
    return splitImagesInBlock({ kind: 'paragraph', html: cleaned });
  }

  const rawBlocks: BlockNode[] = [];
  let work = cleaned;

  work = work.replace(/<ol\b[^>]*>([\s\S]*?)<\/ol>/gi, (_, inner) => {
    let idx = 1;
    return inner.replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (__: string, liHtml: string) => {
      return `<__li_item__ data-bullet="${idx++}.">${liHtml}</__li_item__>`;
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
      rawBlocks.push({ kind: 'paragraph', html: between });
    }

    const tag = m[1].toLowerCase();
    const bullet = m[2];
    const innerHtml = m[3].trim();

    if (innerHtml) {
      if (tag === '__li_item__') {
        rawBlocks.push({ kind: 'listItem', html: innerHtml, bullet: bullet || '•' });
      } else if (tag.startsWith('h')) {
        rawBlocks.push({
          kind: 'heading',
          html: innerHtml,
          headingLevel: Number(tag.slice(1)) || 2,
        });
      } else if (tag === 'blockquote') {
        rawBlocks.push({ kind: 'blockquote', html: innerHtml });
      } else if (tag === 'pre') {
        rawBlocks.push({ kind: 'codeBlock', html: innerHtml });
      } else {
        rawBlocks.push({ kind: 'paragraph', html: innerHtml });
      }
    }

    lastIndex = blockRegex.lastIndex;
  }

  const tail = work.slice(lastIndex).trim();
  if (tail) {
    rawBlocks.push({ kind: 'paragraph', html: tail });
  }

  const finalBlocks = rawBlocks.flatMap(splitImagesInBlock);
  return finalBlocks.length > 0 ? finalBlocks : splitImagesInBlock({ kind: 'paragraph', html: cleaned });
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
              textDecorationLine: decs.length > 0 ? (decs.join(' ') as any) : 'none',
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

        if (block.kind === 'image' && block.src) {
          return (
            <HtmlImage
              key={idx}
              src={block.src}
              alt={block.alt}
              style={{ marginTop: idx > 0 ? 4 : 0, marginBottom: isLast ? 0 : paragraphGap + 4 }}
            />
          );
        }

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
    .replace(/<(p|div|h[1-6]|ul|ol|li|img)\b[^>]*>/gi, '')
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
  imageCard: {
    width: '100%',
    borderRadius: 6,
    overflow: 'hidden',
  },
  imageFill: {
    width: '100%',
  },
  imageLoaderOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  imageErrorBox: {
    paddingVertical: 16,
    paddingHorizontal: 12,
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
  },
  imageErrorText: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#64748B',
  },
  previewBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.92)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  previewCloseBtn: {
    position: 'absolute',
    top: 48,
    right: 20,
    zIndex: 10,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewScroll: {
    width: '100%',
  },
  previewScrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 80,
    paddingHorizontal: 12,
  },
});

export default HtmlRenderer;
