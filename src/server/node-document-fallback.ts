import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

const MAX_CHARS = 120_000;
const MAX_UNCOMPRESSED_MEMBER = 16 * 1024 * 1024;

export interface NodeDocumentExtractResult {
  status: 'EXTRACTED' | 'VISION_REQUIRED' | 'MANUAL_REQUIRED';
  file_type: string;
  text: string;
  table_count: number;
  needs_vision: boolean;
  is_image: boolean;
  reason?: string;
}

const IMAGE_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.bmp',
  '.tif',
  '.tiff',
  '.gif',
  '.jfif',
  '.avif',
  '.heic',
  '.heif',
]);

function detectImageByMagic(raw: Buffer): boolean {
  if (raw.length < 12) return false;
  if (raw.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return true;
  }
  if (raw[0] === 0xff && raw[1] === 0xd8 && raw[2] === 0xff) return true;
  if (raw.subarray(0, 4).toString('ascii') === 'RIFF' && raw.subarray(8, 12).toString('ascii') === 'WEBP') {
    return true;
  }
  const head6 = raw.subarray(0, 6).toString('ascii');
  if (head6 === 'GIF87a' || head6 === 'GIF89a') return true;
  if (raw.subarray(0, 2).toString('ascii') === 'BM' && raw.length >= 26) return true;
  if (
    raw.subarray(0, 4).equals(Buffer.from([0x49, 0x49, 0x2a, 0x00])) ||
    raw.subarray(0, 4).equals(Buffer.from([0x4d, 0x4d, 0x00, 0x2a]))
  ) {
    return true;
  }
  return false;
}

/**
 * Minimal synchronous ZIP reader via End-of-Central-Directory (EOCD) + Central Directory,
 * supporting Stored (0) and Deflate (8) entries safely up to MAX_UNCOMPRESSED_MEMBER.
 */
function readZipEntriesSync(raw: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>();
  const minScanStart = Math.max(0, raw.length - 65558);
  let eocdOffset = -1;
  for (let pos = raw.length - 22; pos >= minScanStart; pos--) {
    if (
      raw[pos] === 0x50 &&
      raw[pos + 1] === 0x4b &&
      raw[pos + 2] === 0x05 &&
      raw[pos + 3] === 0x06
    ) {
      eocdOffset = pos;
      break;
    }
  }
  if (eocdOffset === -1) return entries;

  const totalEntries = raw.readUInt16LE(eocdOffset + 10);
  const cdOffset = raw.readUInt32LE(eocdOffset + 16);
  let cursor = cdOffset;

  for (let i = 0; i < totalEntries && cursor + 46 <= raw.length; i++) {
    if (raw.readUInt32LE(cursor) !== 0x02014b50) break;
    const compMethod = raw.readUInt16LE(cursor + 10);
    const compSize = raw.readUInt32LE(cursor + 20);
    const uncompSize = raw.readUInt32LE(cursor + 24);
    const nameLen = raw.readUInt16LE(cursor + 28);
    const extraLen = raw.readUInt16LE(cursor + 30);
    const commentLen = raw.readUInt16LE(cursor + 32);
    const localHeaderOffset = raw.readUInt32LE(cursor + 42);
    const name = raw.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8');
    cursor += 46 + nameLen + extraLen + commentLen;

    if (
      uncompSize > MAX_UNCOMPRESSED_MEMBER ||
      compSize > MAX_UNCOMPRESSED_MEMBER ||
      localHeaderOffset + 30 > raw.length ||
      raw.readUInt32LE(localHeaderOffset) !== 0x04034b50
    ) {
      continue;
    }

    const lfNameLen = raw.readUInt16LE(localHeaderOffset + 26);
    const lfExtraLen = raw.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lfNameLen + lfExtraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > raw.length) continue;

    const compSlice = raw.subarray(dataStart, dataEnd);
    try {
      if (compMethod === 0) {
        entries.set(name, Buffer.from(compSlice));
      } else if (compMethod === 8) {
        const inflated = zlib.inflateRawSync(compSlice, { maxOutputLength: MAX_UNCOMPRESSED_MEMBER });
        entries.set(name, inflated);
      }
    } catch {
      // Skip unreadable entry
    }
  }

  return entries;
}

function decodeTextWithArabicFallback(raw: Buffer): string {
  if (raw.length >= 3 && raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf) {
    return raw.subarray(3).toString('utf8');
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(raw);
  } catch {
    try {
      return new TextDecoder('windows-1256').decode(raw);
    } catch {
      return raw.toString('utf8');
    }
  }
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, h) => String.fromCodePoint(parseInt(h, 16)));
}

function formatMarkdownTable(rows: string[][]): string[] {
  const cleanRows = rows
    .map((row) => row.map((c) => c.replace(/\|/g, '/').replace(/\s+/g, ' ').trim()))
    .filter((row) => row.some((c) => c.length > 0));
  if (!cleanRows.length) return [];
  const colCount = Math.max(...cleanRows.map((r) => r.length));
  if (colCount < 2) {
    return cleanRows.map((r) => r.join(' ').trim()).filter(Boolean);
  }
  const padded = cleanRows.map((r) => [...r, ...Array(colCount - r.length).fill('')]);
  const lines = [`| ${padded[0].join(' | ')} |`];
  if (padded.length >= 2) {
    lines.push(`| ${Array(colCount).fill('---').join(' | ')} |`);
    for (const r of padded.slice(1)) {
      lines.push(`| ${r.join(' | ')} |`);
    }
  }
  return lines;
}

function parseCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur);
  return cells;
}

function extractDocxSync(raw: Buffer): { text: string; tables: number } {
  const zip = readZipEntriesSync(raw);
  const docBuf = zip.get('word/document.xml');
  if (!docBuf) return { text: '', tables: 0 };
  const xml = docBuf.toString('utf8');

  const pieces: string[] = [];
  let tableCount = 0;

  const tokenRe = /<w:tbl\b[\s\S]*?<\/w:tbl>|<w:p\b[\s\S]*?<\/w:p>/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(xml)) !== null) {
    const chunk = match[0];
    if (chunk.startsWith('<w:tbl')) {
      const rows: string[][] = [];
      for (const trMatch of chunk.matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/g)) {
        const cells: string[] = [];
        for (const tcMatch of trMatch[0].matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)) {
          const tMatches = [...tcMatch[0].matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)].map((m) =>
            decodeXmlEntities(m[1])
          );
          cells.push(tMatches.join('').replace(/\s+/g, ' ').trim());
        }
        if (cells.some(Boolean)) rows.push(cells);
      }
      if (rows.length > 0) {
        tableCount++;
        pieces.push(...formatMarkdownTable(rows));
      }
    } else {
      const tMatches = [...chunk.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)].map((m) =>
        decodeXmlEntities(m[1])
      );
      const line = tMatches.join('').trim();
      if (line) pieces.push(line);
    }
    if (pieces.join('\n').length >= MAX_CHARS) break;
  }

  return { text: pieces.join('\n').slice(0, MAX_CHARS), tables: tableCount };
}

function extractPptxSync(raw: Buffer): string {
  const zip = readZipEntriesSync(raw);
  const slideNames = [...zip.keys()]
    .filter((n) => n.startsWith('ppt/slides/slide') && n.endsWith('.xml'))
    .sort()
    .slice(0, 60);

  const pieces: string[] = [];
  for (let idx = 0; idx < slideNames.length; idx++) {
    const xml = zip.get(slideNames[idx])!.toString('utf8');
    const texts = [...xml.matchAll(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/g)]
      .map((m) => decodeXmlEntities(m[1]).trim())
      .filter(Boolean);
    if (texts.length > 0) {
      pieces.push(`[Slide ${idx + 1}]\n${texts.join('\n')}`);
    }
    if (pieces.join('\n').length >= MAX_CHARS) break;
  }
  return pieces.join('\n').slice(0, MAX_CHARS);
}

function extractXlsxSync(raw: Buffer): { text: string; tables: number } {
  const zip = readZipEntriesSync(raw);
  const shared: string[] = [];
  const sharedBuf = zip.get('xl/sharedStrings.xml');
  if (sharedBuf) {
    const sXml = sharedBuf.toString('utf8');
    for (const siMatch of sXml.matchAll(/<si\b[\s\S]*?<\/si>/g)) {
      const parts = [...siMatch[0].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) =>
        decodeXmlEntities(m[1])
      );
      shared.push(parts.join(''));
    }
  }

  const sheetNames = [...zip.keys()]
    .filter((n) => n.startsWith('xl/worksheets/sheet') && n.endsWith('.xml'))
    .sort()
    .slice(0, 8);

  const pieces: string[] = [];
  let tables = 0;

  for (const sName of sheetNames) {
    const xml = zip.get(sName)!.toString('utf8');
    pieces.push(`[${sName}]`);
    const headersByCol: Record<string, string> = {};
    const rows = [...xml.matchAll(/<row\b[\s\S]*?<\/row>/g)].slice(0, 2000);
    if (rows.length > 0) tables++;

    for (let rowIdx = 0; rowIdx < rows.length; rowIdx++) {
      const rowXml = rows[rowIdx][0];
      const vals: string[] = [];
      const cells = [...rowXml.matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)].slice(0, 45);
      for (const cMatch of cells) {
        const attrs = cMatch[1];
        const inner = cMatch[2];
        const ref = attrs.match(/\br="([^"]+)"/)?.[1] || '';
        const tAttr = attrs.match(/\bt="([^"]+)"/)?.[1] || '';
        const colLetters = ref.replace(/[0-9]+/g, '');
        let txt = '';
        if (tAttr === 'inlineStr') {
          txt = [...inner.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)]
            .map((m) => decodeXmlEntities(m[1]))
            .join('');
        } else {
          const vVal = inner.match(/<v\b[^>]*>([\s\S]*?)<\/v>/)?.[1];
          if (vVal !== undefined) {
            if (tAttr === 's') {
              const sIdx = Number(vVal);
              txt = Number.isInteger(sIdx) && sIdx < shared.length ? shared[sIdx] : '';
            } else {
              txt = decodeXmlEntities(vVal);
            }
          }
        }
        const clean = txt.trim();
        if (clean) {
          if (rowIdx === 0 && colLetters) headersByCol[colLetters] = clean;
          const hdr = headersByCol[colLetters];
          if (hdr && rowIdx > 0 && hdr !== clean) {
            vals.push(`${ref} (${hdr}): ${clean}`);
          } else {
            vals.push(`${ref}: ${clean}`);
          }
        }
      }
      if (vals.length > 0) pieces.push(vals.join(' | '));
      if (pieces.join('\n').length >= MAX_CHARS) {
        return { text: pieces.join('\n').slice(0, MAX_CHARS), tables };
      }
    }
  }
  return { text: pieces.join('\n').slice(0, MAX_CHARS), tables };
}

function extractPdfTextSync(raw: Buffer): { text: string; needsVision: boolean } {
  const latinStr = raw.toString('latin1');
  const streamChunks: string[] = [];

  const streamRe = /stream\r?\n([\s\S]*?)\r?\n?endstream/g;
  let sMatch: RegExpExecArray | null;
  while ((sMatch = streamRe.exec(latinStr)) !== null) {
    const startOffset = sMatch.index + sMatch[0].indexOf(sMatch[1]);
    const endOffset = startOffset + sMatch[1].length;
    const slice = raw.subarray(startOffset, endOffset);
    let decodedStream = '';
    try {
      decodedStream = zlib.inflateSync(slice).toString('latin1');
    } catch {
      decodedStream = slice.toString('latin1');
    }

    const tjRe = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g;
    let m: RegExpExecArray | null;
    while ((m = tjRe.exec(decodedStream)) !== null) {
      const cleaned = m[1].replace(/\\([()\\])/g, '$1').replace(/[^\x20-\x7E\u0600-\u06FF\s]/g, '');
      if (cleaned.trim()) streamChunks.push(cleaned.trim());
    }
  }

  const combined = streamChunks.join(' ').replace(/\s+/g, ' ').trim();
  const hasArabicOrAscii = /[A-Za-z0-9\u0600-\u06FF]{3,}/.test(combined);
  const text = hasArabicOrAscii ? combined.slice(0, MAX_CHARS) : '';
  return {
    text,
    needsVision: text.length < 40,
  };
}

/**
 * Pure synchronous Node.js fallback extractor used when Python runtime is absent (ENOENT).
 */
export function extractDocumentInNodeSync(absPath: string): NodeDocumentExtractResult {
  const ext = path.extname(absPath).toLowerCase();
  const raw = fs.readFileSync(absPath);

  if (IMAGE_EXTENSIONS.has(ext) || detectImageByMagic(raw)) {
    return {
      status: 'VISION_REQUIRED',
      file_type: ext.replace(/^\./, '').toUpperCase() || 'IMAGE',
      text: '',
      table_count: 0,
      needs_vision: true,
      is_image: true,
      reason: 'Image requires Vision extraction',
    };
  }

  if (ext === '.docx') {
    const { text, tables } = extractDocxSync(raw);
    return {
      status: text.trim() ? 'EXTRACTED' : 'MANUAL_REQUIRED',
      file_type: 'DOCX',
      text,
      table_count: tables,
      needs_vision: !text.trim(),
      is_image: false,
    };
  }

  if (ext === '.pptx') {
    const text = extractPptxSync(raw);
    return {
      status: text.trim() ? 'EXTRACTED' : 'MANUAL_REQUIRED',
      file_type: 'PPTX',
      text,
      table_count: 0,
      needs_vision: !text.trim(),
      is_image: false,
    };
  }

  if (ext === '.xlsx') {
    const { text, tables } = extractXlsxSync(raw);
    return {
      status: text.trim() ? 'EXTRACTED' : 'MANUAL_REQUIRED',
      file_type: 'XLSX',
      text,
      table_count: tables,
      needs_vision: !text.trim(),
      is_image: false,
    };
  }

  if (ext === '.pdf') {
    const { text, needsVision } = extractPdfTextSync(raw);
    return {
      status: text.trim() ? 'EXTRACTED' : 'VISION_REQUIRED',
      file_type: 'PDF',
      text,
      table_count: 0,
      needs_vision: needsVision,
      is_image: false,
      reason: needsVision ? 'PDF requires Vision extraction in Node runtime' : undefined,
    };
  }

  if (ext === '.csv' || ext === '.tsv') {
    const delimiter = ext === '.tsv' ? '\t' : ',';
    const rawStr = decodeTextWithArabicFallback(raw);
    const lines = rawStr
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 1500);
    const parsedRows = lines.map((l) => parseCsvLine(l, delimiter));
    const mdLines = formatMarkdownTable(parsedRows);
    const text = mdLines.join('\n').slice(0, MAX_CHARS);
    return {
      status: text.trim() ? 'EXTRACTED' : 'MANUAL_REQUIRED',
      file_type: ext.replace(/^\./, '').toUpperCase(),
      text,
      table_count: mdLines.length >= 2 ? 1 : 0,
      needs_vision: false,
      is_image: false,
    };
  }

  if (ext === '.html' || ext === '.htm' || ext === '.xml') {
    const rawStr = decodeTextWithArabicFallback(raw);
    const stripped = rawStr
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX_CHARS);
    return {
      status: stripped ? 'EXTRACTED' : 'MANUAL_REQUIRED',
      file_type: ext.replace(/^\./, '').toUpperCase(),
      text: stripped,
      table_count: 0,
      needs_vision: false,
      is_image: false,
    };
  }

  const text = decodeTextWithArabicFallback(raw).trim().slice(0, MAX_CHARS);
  return {
    status: text ? 'EXTRACTED' : 'MANUAL_REQUIRED',
    file_type: ext.replace(/^\./, '').toUpperCase() || 'TEXT',
    text,
    table_count: 0,
    needs_vision: false,
    is_image: false,
  };
}
