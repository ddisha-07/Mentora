import zlib from 'node:zlib';
import type { ParsedSections } from './types';

const SECTION_PATTERNS: Array<{ key: keyof ParsedSections; pattern: RegExp }> = [
  { key: 'summary', pattern: /^(?:about|summary|profile|objective|professional summary|overview)\b/i },
  { key: 'experience', pattern: /^(?:experience|work experience|employment|career history|professional experience)\b/i },
  { key: 'skills', pattern: /^(?:skills|technical skills|core competencies|tech stack|technologies|tools)\b/i },
  { key: 'projects', pattern: /^(?:projects|key projects|selected projects|personal projects)\b/i },
  { key: 'education', pattern: /^(?:education|academic background|degrees)\b/i },
  { key: 'certifications', pattern: /^(?:certifications|certificates|licenses|awards)\b/i },
];

const ZIP_LOCAL_SIG = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

/**
 * Fast O(N) DOCX text extractor using Buffer.indexOf and zlib.inflateRawSync.
 */
function extractTextFromDocxBuffer(buffer: Buffer): string {
  let offset = 0;

  while (offset + 30 < buffer.length) {
    const sigIdx = buffer.indexOf(ZIP_LOCAL_SIG, offset);
    if (sigIdx === -1 || sigIdx + 30 >= buffer.length) break;

    const compressionMethod = buffer.readUInt16LE(sigIdx + 8);
    const compressedSize = buffer.readUInt32LE(sigIdx + 18);
    const fileNameLength = buffer.readUInt16LE(sigIdx + 26);
    const extraFieldLength = buffer.readUInt16LE(sigIdx + 28);

    const fileNameStart = sigIdx + 30;
    const dataStart = fileNameStart + fileNameLength + extraFieldLength;
    if (fileNameStart + fileNameLength > buffer.length) break;

    const fileName = buffer.toString('utf8', fileNameStart, fileNameStart + fileNameLength);

    if (
      fileName === 'word/document.xml' &&
      compressedSize > 0 &&
      dataStart + compressedSize <= buffer.length
    ) {
      const compressedData = buffer.subarray(dataStart, dataStart + compressedSize);
      const xmlBuffer =
        compressionMethod === 8
          ? zlib.inflateRawSync(compressedData)
          : compressionMethod === 0
            ? compressedData
            : null;

      if (xmlBuffer) {
        return xmlBuffer
          .toString('utf8')
          .replace(/<\/w:p>/g, '\n')
          .replace(/<\/w:tr>/g, '\n')
          .replace(/<w:tab\/>/g, ' ')
          .replace(/<[^>]+>/g, '')
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'")
          .replace(/[ \t]{2,}/g, ' ')
          .replace(/\n{3,}/g, '\n\n')
          .trim();
      }
    }

    offset = dataStart + (compressedSize > 0 ? compressedSize : 1);
  }

  return '';
}

/**
 * Linear-time (no backtracking) PDF literal string extractor from `BT ... ET` blocks.
 */
function extractPdfOperatorsText(content: string): string {
  if (!content.includes('Tj') && !content.includes('TJ')) return '';

  const chunks: string[] = [];
  let i = 0;
  const len = content.length;

  while (i < len) {
    if (content[i] === '(') {
      let depth = 1;
      let j = i + 1;
      let current = '';

      while (j < len && depth > 0 && j - i < 2048) {
        const ch = content[j];
        if (ch === '\\' && j + 1 < len) {
          const next = content[j + 1];
          if (next === 'n') current += '\n';
          else if (next === 'r' || next === 't') current += ' ';
          else current += next;
          j += 2;
          continue;
        }
        if (ch === '(') depth += 1;
        else if (ch === ')') {
          depth -= 1;
          if (depth === 0) break;
        }
        current += ch;
        j += 1;
      }

      if (current.trim()) {
        chunks.push(current);
      }
      i = j + 1;
    } else {
      i += 1;
    }
  }

  return chunks.join(' ').replace(/\s{2,}/g, ' ').trim();
}

/**
 * Fast, bounded-time PDF text extractor using indexOf scanning (zero catastrophic regexes).
 */
function extractTextFromPdfBuffer(buffer: Buffer): string {
  const startTime = Date.now();
  const latin = buffer.toString('latin1');
  const extractedParts: string[] = [];

  let cursor = 0;
  let streamsProcessed = 0;

  while (cursor < latin.length && streamsProcessed < 120) {
    if (Date.now() - startTime > 300) break;

    const streamIdx = latin.indexOf('stream', cursor);
    if (streamIdx === -1) break;

    let dataStart = streamIdx + 6;
    if (latin[dataStart] === '\r' && latin[dataStart + 1] === '\n') dataStart += 2;
    else if (latin[dataStart] === '\n') dataStart += 1;
    else {
      cursor = streamIdx + 6;
      continue;
    }

    const endStreamIdx = latin.indexOf('endstream', dataStart);
    if (endStreamIdx === -1) break;

    const streamLen = endStreamIdx - dataStart;
    cursor = endStreamIdx + 9;
    streamsProcessed += 1;

    // Skip huge image/font binary streams
    if (streamLen <= 0 || streamLen > 256 * 1024) continue;

    const rawStream = buffer.subarray(dataStart, endStreamIdx);
    let decodedText = '';
    try {
      decodedText = zlib.inflateSync(rawStream).toString('latin1');
    } catch {
      decodedText = rawStream.toString('latin1');
    }

    const opText = extractPdfOperatorsText(decodedText);
    if (opText) {
      extractedParts.push(opText);
    }
  }

  const combined = extractedParts
    .join('\n')
    .replace(/[^\x20-\x7E\n\r\t]/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (combined.length >= 20) {
    return combined;
  }

  return extractPdfOperatorsText(latin.slice(0, 200_000))
    .replace(/[^\x20-\x7E\n\r\t]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Parses uploaded resume/CV bytes into clean UTF-8 text.
 */
export function parseDocumentBuffer(buffer: Buffer, fileName: string, mimeType = ''): string {
  const lowerName = (fileName || '').toLowerCase();
  const lowerMime = (mimeType || '').toLowerCase();

  if (lowerName.endsWith('.docx') || lowerMime.includes('wordprocessingml')) {
    const docxText = extractTextFromDocxBuffer(buffer);
    if (docxText) return docxText;
  }

  if (lowerName.endsWith('.pdf') || lowerMime.includes('pdf')) {
    const pdfText = extractTextFromPdfBuffer(buffer);
    if (pdfText) return pdfText;
  }

  return buffer
    .toString('utf8')
    .replace(/\u0000/g, '')
    .replace(/[^\x20-\x7E\n\r\t]/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Splits resume or LinkedIn text into structured sections for targeted skill extraction and attribution.
 */
export function detectSections(rawText: string): ParsedSections {
  const sections: ParsedSections = {
    summary: '',
    experience: '',
    skills: '',
    projects: '',
    education: '',
    certifications: '',
    other: '',
  };

  const lines = (rawText || '').split(/\r?\n/);
  let activeKey: keyof ParsedSections = 'other';

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const candidateHeading = line.replace(/^#+\s*/, '').replace(/[:\-]+$/, '').trim();
    const matched =
      candidateHeading.length <= 45
        ? SECTION_PATTERNS.find((entry) => entry.pattern.test(candidateHeading))
        : undefined;

    if (matched) {
      activeKey = matched.key;
      const inlineRemainder = line.includes(':') ? line.slice(line.indexOf(':') + 1).trim() : '';
      if (inlineRemainder) {
        sections[activeKey] = sections[activeKey]
          ? `${sections[activeKey]}\n${inlineRemainder}`
          : inlineRemainder;
      }
      continue;
    }

    sections[activeKey] = sections[activeKey] ? `${sections[activeKey]}\n${line}` : line;
  }

  return sections;
}
