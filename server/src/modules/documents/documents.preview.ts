import path from 'node:path';
import AdmZip from 'adm-zip';
import mammoth from 'mammoth';
import { assertSafeZipBounds } from '../../lib/fileSafety';
import type { DocumentPage } from './documents.schemas';

export interface PptxSlidePreview {
  index: number;
  label: string;
  title: string;
  paragraphs: string[];
  tables: string[][][];
  images: Array<{ alt: string; dataUrl: string }>;
  notes: string;
}

export interface DocumentPreviewPayload {
  kind: 'pdf' | 'docx' | 'pptx' | 'csv' | 'text' | 'image';
  pageCount: number;
  html?: string;
  slides?: PptxSlidePreview[];
  rows?: string[][];
  totalRows?: number;
  truncated?: boolean;
  pages?: Array<{ index: number; label: string; text: string }>;
}

const MAX_INLINE_IMAGE_BYTES = 500 * 1024; // 500 KB per inline preview image
const MAX_DOCX_IMAGES = 20;
const MAX_PPTX_IMAGES_PER_SLIDE = 4;
const MAX_PPTX_TOTAL_IMAGES = 30;
const MAX_CSV_PREVIEW_ROWS = 500;
const TEXT_PAGE_CHARS = 2800;

const ALLOWED_IMAGE_MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num: string) => String.fromCharCode(Number(num)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}

/**
 * Defense-in-depth sanitizer for HTML produced by mammoth from user-uploaded DOCX files.
 * Strips executable tags, inline event handlers, and unsafe URI schemes while preserving
 * semantic headings, paragraphs, lists, tables, formatting, and safe data-URI images.
 */
export function sanitizePreviewHtml(rawHtml: string): string {
  return rawHtml
    .replace(
      /<(script|style|iframe|object|embed|form|input|button|meta|link|base)\b[\s\S]*?<\/\1>/gi,
      '',
    )
    .replace(
      /<(script|style|iframe|object|embed|form|input|button|meta|link|base)\b[^>]*\/?>/gi,
      '',
    )
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(
      /\s(href|src)\s*=\s*(?:"\s*(?:javascript|vbscript|data:(?!image\/(?:png|jpeg|jpg|webp|gif);base64,))[^"]*"|'\s*(?:javascript|vbscript|data:(?!image\/(?:png|jpeg|jpg|webp|gif);base64,))[^']*')/gi,
      '',
    );
}

function extractParagraphsFromXml(xml: string): string[] {
  const paragraphs: string[] = [];
  for (const match of xml.matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g)) {
    const pXml = match[1] ?? '';
    const runs = Array.from(pXml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)).map((m) =>
      decodeXmlEntities(m[1] ?? ''),
    );
    const joined = runs.join('').replace(/\s+/g, ' ').trim();
    if (joined) paragraphs.push(joined);
  }
  return paragraphs;
}

function extractTablesFromSlideXml(xml: string): string[][][] {
  const tables: string[][][] = [];
  for (const tblMatch of xml.matchAll(/<a:tbl\b[^>]*>([\s\S]*?)<\/a:tbl>/g)) {
    const tblXml = tblMatch[1] ?? '';
    const rows: string[][] = [];
    for (const rowMatch of tblXml.matchAll(/<a:tr\b[^>]*>([\s\S]*?)<\/a:tr>/g)) {
      const rowXml = rowMatch[1] ?? '';
      const cells: string[] = [];
      for (const cellMatch of rowXml.matchAll(/<a:tc\b[^>]*>([\s\S]*?)<\/a:tc>/g)) {
        const cellText = extractParagraphsFromXml(cellMatch[1] ?? '').join(' ');
        cells.push(cellText);
      }
      if (cells.length > 0) rows.push(cells);
    }
    if (rows.length > 0) tables.push(rows);
  }
  return tables;
}

function extractSlideTitleAndBody(xml: string): { title: string; paragraphs: string[] } {
  // Remove tables before collecting body paragraphs so table cells aren't duplicated
  const withoutTables = xml.replace(/<a:tbl\b[^>]*>[\s\S]*?<\/a:tbl>/g, '');

  let title = '';
  const bodyParagraphs: string[] = [];

  const shapes = Array.from(withoutTables.matchAll(/<p:sp\b[^>]*>([\s\S]*?)<\/p:sp>/g));
  if (shapes.length > 0) {
    for (const spMatch of shapes) {
      const spXml = spMatch[1] ?? '';
      const isTitlePlaceholder = /<p:ph\b[^>]*type="(?:title|ctrTitle)"/i.test(spXml);
      const paras = extractParagraphsFromXml(spXml);
      if (paras.length === 0) continue;

      if (isTitlePlaceholder && !title) {
        title = paras.join(' ');
      } else {
        bodyParagraphs.push(...paras);
      }
    }
  } else {
    bodyParagraphs.push(...extractParagraphsFromXml(withoutTables));
  }

  if (!title && bodyParagraphs.length > 0 && (bodyParagraphs[0]?.length ?? 0) <= 120) {
    title = bodyParagraphs.shift() ?? '';
  }

  return { title, paragraphs: bodyParagraphs };
}

function parsePptxSlides(buffer: Buffer): PptxSlidePreview[] {
  const zip = new AdmZip(buffer);
  assertSafeZipBounds(zip);
  const entries = zip.getEntries();
  const slideEntries = entries
    .filter((e) => /^ppt\/slides\/slide\d+\.xml$/i.test(e.entryName))
    .sort((a, b) => a.entryName.localeCompare(b.entryName, undefined, { numeric: true }));

  let totalImages = 0;
  const slides: PptxSlidePreview[] = [];

  for (let i = 0; i < slideEntries.length; i += 1) {
    const entry = slideEntries[i]!;
    const match = entry.entryName.match(/slide(\d+)\.xml$/i);
    const slideNum = match ? Number(match[1]) : i + 1;
    const xml = entry.getData().toString('utf8');

    const { title, paragraphs } = extractSlideTitleAndBody(xml);
    const tables = extractTablesFromSlideXml(xml);

    // Resolve embedded images via slide relationships
    const images: Array<{ alt: string; dataUrl: string }> = [];
    const relsEntry = zip.getEntry(`ppt/slides/_rels/slide${slideNum}.xml.rels`);
    if (relsEntry && totalImages < MAX_PPTX_TOTAL_IMAGES) {
      const relsXml = relsEntry.getData().toString('utf8');
      for (const relMatch of relsXml.matchAll(/<Relationship\b[^>]*>/gi)) {
        if (images.length >= MAX_PPTX_IMAGES_PER_SLIDE || totalImages >= MAX_PPTX_TOTAL_IMAGES) {
          break;
        }
        const tag = relMatch[0] ?? '';
        if (!/relationships\/image/i.test(tag)) continue;
        const targetMatch = tag.match(/Target="([^"]+)"/i);
        const rawTarget = targetMatch?.[1];
        if (!rawTarget || rawTarget.startsWith('http://') || rawTarget.startsWith('https://')) {
          continue;
        }
        const resolved = path.posix
          .normalize(path.posix.join('ppt/slides', rawTarget))
          .replace(/^\/+/, '');
        if (!resolved.startsWith('ppt/media/')) continue;
        const ext = path.posix.extname(resolved).toLowerCase();
        const mime = ALLOWED_IMAGE_MIME_BY_EXT[ext];
        if (!mime) continue;
        const mediaEntry = zip.getEntry(resolved);
        if (!mediaEntry) continue;
        const imgBuf = mediaEntry.getData();
        if (imgBuf.length === 0 || imgBuf.length > MAX_INLINE_IMAGE_BYTES) continue;
        images.push({
          alt: `Slide ${slideNum} visual ${images.length + 1}`,
          dataUrl: `data:${mime};base64,${imgBuf.toString('base64')}`,
        });
        totalImages += 1;
      }
    }

    const notesEntry = zip.getEntry(`ppt/notesSlides/notesSlide${slideNum}.xml`);
    const notes = notesEntry
      ? extractParagraphsFromXml(notesEntry.getData().toString('utf8'))
          .filter((line) => !/^\d+$/.test(line.trim()))
          .join('\n')
      : '';

    slides.push({
      index: slideNum,
      label: `Slide ${slideNum}`,
      title,
      paragraphs,
      tables,
      images,
      notes,
    });
  }

  return slides;
}

export function parseCsvRows(raw: string): {
  rows: string[][];
  totalRows: number;
  truncated: boolean;
} {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (normalized[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((c) => c.length > 0)) {
      rows.push(row);
    }
  }

  const totalRows = rows.length;
  const truncated = totalRows > MAX_CSV_PREVIEW_ROWS;
  return {
    rows: truncated ? rows.slice(0, MAX_CSV_PREVIEW_ROWS) : rows,
    totalRows,
    truncated,
  };
}

function paginateText(raw: string): Array<{ index: number; label: string; text: string }> {
  const cleaned = raw.replace(/\r\n/g, '\n').trim();
  if (!cleaned) {
    return [{ index: 1, label: 'Page 1', text: '' }];
  }
  const paragraphs = cleaned.split(/\n{2,}/);
  const pages: Array<{ index: number; label: string; text: string }> = [];
  let buffer = '';

  for (const para of paragraphs) {
    if (buffer && buffer.length + para.length + 2 > TEXT_PAGE_CHARS) {
      pages.push({
        index: pages.length + 1,
        label: `Page ${pages.length + 1}`,
        text: buffer.trim(),
      });
      buffer = para;
    } else {
      buffer = buffer ? `${buffer}\n\n${para}` : para;
    }
  }
  if (buffer.trim()) {
    pages.push({
      index: pages.length + 1,
      label: `Page ${pages.length + 1}`,
      text: buffer.trim(),
    });
  }
  return pages;
}

function parseStoredPages(
  pagesJson: unknown,
): Array<{ index: number; label: string; text: string }> {
  if (!Array.isArray(pagesJson)) return [];
  const pages: Array<{ index: number; label: string; text: string }> = [];
  for (let i = 0; i < pagesJson.length; i += 1) {
    const item = pagesJson[i] as Partial<DocumentPage> | null;
    if (!item || typeof item !== 'object') continue;
    pages.push({
      index: typeof item.index === 'number' ? item.index : i + 1,
      label: typeof item.label === 'string' && item.label ? item.label : `Page ${i + 1}`,
      text: typeof item.text === 'string' ? item.text : '',
    });
  }
  return pages;
}

export async function buildDocumentPreview(params: {
  buffer?: Buffer | null;
  mimeType: string;
  filename: string;
  pageCount: number;
  pagesJson?: unknown;
  extractedText?: string;
}): Promise<DocumentPreviewPayload> {
  const lowerName = params.filename.toLowerCase();
  const lowerMime = params.mimeType.toLowerCase();
  const storedPages = parseStoredPages(params.pagesJson);

  if (lowerMime.startsWith('image/')) {
    return { kind: 'image', pageCount: 1 };
  }

  if (lowerMime === 'application/pdf' || lowerName.endsWith('.pdf')) {
    return {
      kind: 'pdf',
      pageCount: Math.max(params.pageCount || 0, storedPages.length, 1),
      pages: storedPages,
    };
  }

  if (lowerMime.includes('wordprocessingml') || lowerName.endsWith('.docx')) {
    if (params.buffer && params.buffer.length > 0) {
      let imageCount = 0;
      const result = await mammoth.convertToHtml(
        { buffer: params.buffer },
        {
          convertImage: mammoth.images.imgElement(async (image) => {
            const contentType = (image.contentType || '').toLowerCase();
            const isSafeMime = [
              'image/png',
              'image/jpeg',
              'image/jpg',
              'image/webp',
              'image/gif',
            ].includes(contentType);
            if (!isSafeMime || imageCount >= MAX_DOCX_IMAGES) {
              return { src: '' };
            }
            const imgBuffer = await image.readAsBuffer();
            if (imgBuffer.length > MAX_INLINE_IMAGE_BYTES) {
              return { src: '' };
            }
            imageCount += 1;
            return { src: `data:${contentType};base64,${imgBuffer.toString('base64')}` };
          }),
        },
      );
      const html = sanitizePreviewHtml(result.value ?? '');
      const sections =
        storedPages.length > 0 ? storedPages : paginateText(params.extractedText ?? '');
      return {
        kind: 'docx',
        pageCount: Math.max(sections.length, 1),
        html,
        pages: sections,
      };
    }
    const fallbackPages =
      storedPages.length > 0 ? storedPages : paginateText(params.extractedText ?? '');
    return {
      kind: 'text',
      pageCount: Math.max(fallbackPages.length, 1),
      pages: fallbackPages,
    };
  }

  if (lowerMime.includes('presentationml') || lowerName.endsWith('.pptx')) {
    if (params.buffer && params.buffer.length > 0) {
      const slides = parsePptxSlides(params.buffer);
      if (slides.length > 0) {
        return {
          kind: 'pptx',
          pageCount: slides.length,
          slides,
        };
      }
    }
    const fallbackSlides: PptxSlidePreview[] = storedPages.map((p) => {
      const lines = p.text
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      const [first, ...rest] = lines;
      return {
        index: p.index,
        label: p.label,
        title: first ?? '',
        paragraphs: rest,
        tables: [],
        images: [],
        notes: '',
      };
    });
    return {
      kind: 'pptx',
      pageCount: Math.max(fallbackSlides.length, 1),
      slides: fallbackSlides,
    };
  }

  if (lowerMime.includes('csv') || lowerName.endsWith('.csv')) {
    const rawCsv = params.buffer ? params.buffer.toString('utf8') : (params.extractedText ?? '');
    const parsed = parseCsvRows(rawCsv);
    return {
      kind: 'csv',
      pageCount: 1,
      rows: parsed.rows,
      totalRows: parsed.totalRows,
      truncated: parsed.truncated,
    };
  }

  const rawText = params.buffer ? params.buffer.toString('utf8') : (params.extractedText ?? '');
  const pages = paginateText(rawText);
  return {
    kind: 'text',
    pageCount: Math.max(pages.length, 1),
    pages,
  };
}
