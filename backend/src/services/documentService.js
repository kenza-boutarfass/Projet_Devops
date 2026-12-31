const path = require('path');
const zlib = require('zlib');
const { pool, query } = require('../db');

const TEXT_EXTENSIONS = new Set(['.txt', '.md', '.csv', '.json']);
const MAX_CHUNKS_PER_DOC = 60;

function ensurePdfDomPolyfills() {
  if (typeof globalThis.DOMMatrix === 'undefined') {
    globalThis.DOMMatrix = class DOMMatrix {
      constructor(init) {
        const vals = Array.isArray(init) && init.length >= 6 ? init : [1, 0, 0, 1, 0, 0];
        [this.a, this.b, this.c, this.d, this.e, this.f] = vals;
        this.m11 = this.a;
        this.m12 = this.b;
        this.m21 = this.c;
        this.m22 = this.d;
        this.m41 = this.e;
        this.m42 = this.f;
        this.is2D = true;
      }
      multiplySelf() { return this; }
      preMultiplySelf() { return this; }
      translateSelf(tx = 0, ty = 0) { this.e += tx; this.f += ty; this.m41 = this.e; this.m42 = this.f; return this; }
      scaleSelf(sx = 1, sy = sx) { this.a *= sx; this.d *= sy; this.m11 = this.a; this.m22 = this.d; return this; }
      invertSelf() { return this; }
    };
  }
  if (typeof globalThis.ImageData === 'undefined') {
    globalThis.ImageData = class ImageData {
      constructor(width, height) {
        this.width = width;
        this.height = height;
        this.data = new Uint8ClampedArray(width * height * 4);
      }
    };
  }
  if (typeof globalThis.Path2D === 'undefined') {
    globalThis.Path2D = class Path2D {};
  }
}

function extractPdfTextFallback(buffer) {
  const raw = buffer.toString('latin1');
  const chunks = [];
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\n?endstream/g;
  let match = streamRegex.exec(raw);
  while (match) {
    const rawStream = Buffer.from(match[1], 'latin1');
    let decoded;
    try {
      decoded = zlib.inflateSync(rawStream).toString('latin1');
    } catch {
      decoded = match[1];
    }
    const textRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*(?:Tj|'|")|\[([\s\S]*?)\]\s*TJ/g;
    let tMatch = textRegex.exec(decoded);
    while (tMatch) {
      if (tMatch[1]) {
        chunks.push(tMatch[1]);
      } else if (tMatch[2]) {
        const innerRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
        let iMatch = innerRegex.exec(tMatch[2]);
        while (iMatch) {
          chunks.push(iMatch[1]);
          iMatch = innerRegex.exec(tMatch[2]);
        }
      }
      tMatch = textRegex.exec(decoded);
    }
    match = streamRegex.exec(raw);
  }
  return chunks
    .join(' ')
    .replace(/\\([nrt()\\])/g, (_, ch) => ({ n: '\n', r: '\r', t: '\t' }[ch] || ch))
    .replace(/\s+/g, ' ')
    .trim();
}

async function extractTextFromUpload({ buffer, originalname = '', mimetype = '' }) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Uploaded file is empty');
  }

  const ext = path.extname(originalname).toLowerCase();
  const isPdf = ext === '.pdf' || mimetype === 'application/pdf';

  if (isPdf) {
    ensurePdfDomPolyfills();
    let text = '';
    try {
      if (!globalThis.pdfjsWorker) {
        const workerMod = await import('pdfjs-dist/legacy/build/pdf.worker.mjs').catch(() => null);
        if (workerMod) globalThis.pdfjsWorker = workerMod;
      }
      const pdfParseLoaded = await import('pdf-parse');
      const pdfParseModule = pdfParseLoaded.default || pdfParseLoaded;
      if (typeof pdfParseModule === 'function') {
        const parsed = await pdfParseModule(buffer);
        text = (parsed?.text || '').trim();
      } else if (typeof pdfParseModule?.PDFParse === 'function') {
        const parser = new pdfParseModule.PDFParse({ data: new Uint8Array(buffer) });
        try {
          const parsed = await parser.getText();
          text = (parsed?.text || '').trim();
        } finally {
          await parser.destroy().catch(() => {});
        }
      }
    } catch {
      text = '';
    }
    if (!text) {
      text = extractPdfTextFallback(buffer);
    }
    if (!text) {
      throw new Error('No readable text could be extracted from this PDF');
    }
    return text;
  }

  if (TEXT_EXTENSIONS.has(ext) || mimetype.startsWith('text/')) {
    const text = buffer.toString('utf8').replace(/\0/g, '').trim();
    if (!text) {
      throw new Error('Uploaded text file contains no readable content');
    }
    return text;
  }

  throw new Error('Unsupported file type. Allowed formats: .pdf, .txt, .md, .csv, .json');
}

function chunkText(rawText, { chunkSize = 800, overlap = 120, maxChunks = MAX_CHUNKS_PER_DOC } = {}) {
  const normalized = String(rawText || '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!normalized) return [];

  const chunks = [];
  let start = 0;
  const safeOverlap = Math.min(overlap, Math.floor(chunkSize / 2));

  while (start < normalized.length && chunks.length < maxChunks) {
    let end = Math.min(start + chunkSize, normalized.length);
    if (end < normalized.length) {
      const lastBreak = Math.max(
        normalized.lastIndexOf('\n', end),
        normalized.lastIndexOf('. ', end),
        normalized.lastIndexOf(' ', end)
      );
      if (lastBreak > start + Math.floor(chunkSize * 0.5)) {
        end = lastBreak + 1;
      }
    }

    const slice = normalized.slice(start, end).trim();
    if (slice) chunks.push(slice);
    if (end >= normalized.length) break;
    start = Math.max(end - safeOverlap, start + 1);
  }

  return chunks;
}

async function saveUserDocument({ userId, role, title, filename, mimeType, sizeBytes, buffer }) {
  const text = await extractTextFromUpload({ buffer, originalname: filename, mimetype: mimeType });
  const chunks = chunkText(text);
  if (chunks.length === 0) {
    throw new Error('Document produced no indexable text chunks');
  }

  const safeTitle = (title || filename || 'Untitled Document').trim().slice(0, 255);
  const safeFilename = (filename || 'document.txt').trim().slice(0, 255);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const docRes = await client.query(
      `INSERT INTO user_documents (user_id, role, title, filename, mime_type, size_bytes, chunk_count)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, title, filename, mime_type, size_bytes, chunk_count, created_at`,
      [userId, role, safeTitle, safeFilename, mimeType || 'text/plain', sizeBytes || buffer.length, chunks.length]
    );
    const document = docRes.rows[0];

    for (let i = 0; i < chunks.length; i += 1) {
      await client.query(
        `INSERT INTO document_chunks (document_id, user_id, chunk_index, content)
         VALUES ($1, $2, $3, $4)`,
        [document.id, userId, i, chunks[i]]
      );
    }

    await client.query(
      `INSERT INTO audit_events (user_id, event_type, summary, metadata)
       VALUES ($1, 'DOCUMENT_UPLOADED', $2, $3)`,
      [
        userId,
        `Uploaded private document "${safeTitle}" (${chunks.length} chunks)`,
        JSON.stringify({ documentId: document.id, filename: safeFilename, chunkCount: chunks.length }),
      ]
    );

    await client.query('COMMIT');
    return document;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function listUserDocuments(userId) {
  const result = await query(
    `SELECT id, title, filename, mime_type, size_bytes, chunk_count, created_at
     FROM user_documents
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT 30`,
    [userId]
  );
  return result.rows;
}

async function deleteUserDocument(userId, documentId) {
  const result = await query(
    `DELETE FROM user_documents
     WHERE id::text = $1 AND user_id = $2
     RETURNING id, title`,
    [String(documentId), userId]
  );
  return result.rows[0] || null;
}

async function retrieveRelevantChunks({ userId, queryText = '', limit = 4 }) {
  const safeLimit = Math.min(Math.max(Number(limit) || 4, 1), 10);
  const cleanedQuery = String(queryText || '').trim();

  if (cleanedQuery) {
    const ftsRes = await query(
      `SELECT dc.document_id, ud.title AS document_title, dc.chunk_index, dc.content,
              ts_rank(dc.tsv, plainto_tsquery('simple', $2)) AS rank
       FROM document_chunks dc
       JOIN user_documents ud ON ud.id = dc.document_id
       WHERE dc.user_id = $1
         AND dc.tsv @@ plainto_tsquery('simple', $2)
       ORDER BY rank DESC, dc.chunk_index ASC
       LIMIT $3`,
      [userId, cleanedQuery, safeLimit]
    );
    if (ftsRes.rows.length > 0) {
      return ftsRes.rows;
    }

    // Fallback keyword match for short/partial tokens
    const tokens = cleanedQuery
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 3)
      .slice(0, 3);
    if (tokens.length > 0) {
      const likeRes = await query(
        `SELECT dc.document_id, ud.title AS document_title, dc.chunk_index, dc.content
         FROM document_chunks dc
         JOIN user_documents ud ON ud.id = dc.document_id
         WHERE dc.user_id = $1
           AND dc.content ILIKE $2
         ORDER BY ud.created_at DESC, dc.chunk_index ASC
         LIMIT $3`,
        [userId, `%${tokens[0]}%`, safeLimit]
      );
      if (likeRes.rows.length > 0) {
        return likeRes.rows;
      }
    }
  }

  // Fallback to most recent document excerpts so the agent always sees uploaded context
  const recentRes = await query(
    `SELECT dc.document_id, ud.title AS document_title, dc.chunk_index, dc.content
     FROM document_chunks dc
     JOIN user_documents ud ON ud.id = dc.document_id
     WHERE dc.user_id = $1
     ORDER BY ud.created_at DESC, dc.chunk_index ASC
     LIMIT $2`,
    [userId, safeLimit]
  );
  return recentRes.rows;
}

module.exports = {
  ensurePdfDomPolyfills,
  extractPdfTextFallback,
  extractTextFromUpload,
  chunkText,
  saveUserDocument,
  listUserDocuments,
  deleteUserDocument,
  retrieveRelevantChunks,
};
