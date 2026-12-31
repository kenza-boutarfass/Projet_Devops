const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('zlib');
require('dotenv').config();
const {
  ensurePdfDomPolyfills,
  extractPdfTextFallback,
  extractTextFromUpload,
  chunkText,
  saveUserDocument,
  listUserDocuments,
  retrieveRelevantChunks,
  deleteUserDocument,
} = require('../src/services/documentService');
const { evaluateToolPolicy } = require('../src/services/policyEngine');
const { DECISIONS } = require('../src/services/policyEngine');
const { query } = require('../src/db');

test('chunkText splits long text into bounded overlapping chunks', () => {
  const sample = Array.from({ length: 40 }, (_, i) => `Sentence number ${i} about DevOps Docker Compose and Kubernetes.`).join(' ');
  const chunks = chunkText(sample, { chunkSize: 300, overlap: 50, maxChunks: 20 });

  assert.ok(chunks.length >= 3);
  assert.ok(chunks.length <= 20);
  for (const chunk of chunks) {
    assert.ok(chunk.length > 0 && chunk.length <= 300);
  }
});

test('extractTextFromUpload accepts markdown/txt and rejects unsupported or empty files', async () => {
  const txt = await extractTextFromUpload({
    buffer: Buffer.from('# DevOps TP\nBuild a Dockerfile and docker-compose.yml.'),
    originalname: 'tp1.md',
    mimetype: 'text/markdown',
  });
  assert.match(txt, /Dockerfile/);

  await assert.rejects(
    () => extractTextFromUpload({ buffer: Buffer.from(''), originalname: 'empty.txt', mimetype: 'text/plain' }),
    /empty/i
  );

  await assert.rejects(
    () => extractTextFromUpload({ buffer: Buffer.from('binary'), originalname: 'image.png', mimetype: 'image/png' }),
    /Unsupported file type/i
  );
});

test('ensurePdfDomPolyfills installs DOMMatrix, ImageData, and Path2D when missing in serverless runtimes', () => {
  const prevDOMMatrix = globalThis.DOMMatrix;
  const prevImageData = globalThis.ImageData;
  const prevPath2D = globalThis.Path2D;
  try {
    delete globalThis.DOMMatrix;
    delete globalThis.ImageData;
    delete globalThis.Path2D;

    ensurePdfDomPolyfills();
    assert.equal(typeof globalThis.DOMMatrix, 'function');
    assert.equal(typeof globalThis.ImageData, 'function');
    assert.equal(typeof globalThis.Path2D, 'function');

    const m1 = new globalThis.DOMMatrix();
    assert.equal(m1.is2D, true);
    assert.equal(m1.translateSelf(2, 3).e, 2);
    assert.equal(m1.scaleSelf(2).a, 2);
    assert.equal(m1.multiplySelf().invertSelf(), m1);
    assert.equal(m1.preMultiplySelf(), m1);

    const m2 = new globalThis.DOMMatrix([2, 0, 0, 3, 4, 5]);
    assert.equal(m2.f, 5);
    assert.equal(m2.translateSelf().f, 5);
    assert.equal(m2.scaleSelf().a, 2);

    const img = new globalThis.ImageData(2, 2);
    assert.equal(img.data.length, 16);
    assert.ok(new globalThis.Path2D());
  } finally {
    globalThis.DOMMatrix = prevDOMMatrix;
    globalThis.ImageData = prevImageData;
    globalThis.Path2D = prevPath2D;
  }
});

test('extractPdfTextFallback extracts text from plain and FlateDecode PDF streams', () => {
  const plainPdf = Buffer.from(
    'stream\nBT /F1 12 Tf (Hello\\(World\\)) Tj [(Dev) -10 (Ops)] TJ ET\nendstream',
    'latin1'
  );
  assert.equal(extractPdfTextFallback(plainPdf), 'Hello(World) Dev Ops');

  const compressed = zlib.deflateSync(Buffer.from('BT (Compressed\\nText) Tj ET', 'latin1'));
  const flatePdf = Buffer.concat([
    Buffer.from('stream\n', 'latin1'),
    compressed,
    Buffer.from('\nendstream', 'latin1'),
  ]);
  assert.match(extractPdfTextFallback(flatePdf), /Compressed Text/);
});

test('extractTextFromUpload parses valid PDF buffers without "is not a function" error', async () => {
  // Minimal valid 1-page PDF containing "Hello DevOps PDF"
  const minimalPdf = Buffer.from(
    '%PDF-1.4\n' +
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n' +
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n' +
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n' +
    '4 0 obj << /Length 44 >> stream\nBT /F1 12 Tf 10 100 Td (Hello DevOps PDF) Tj ET\nendstream endobj\n' +
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n' +
    'xref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000241 00000 n \n0000000335 00000 n \n' +
    'trailer << /Size 6 /Root 1 0 R >>\nstartxref\n405\n%%EOF\n'
  );

  const extracted = await extractTextFromUpload({
    buffer: minimalPdf,
    originalname: 'sample.pdf',
    mimetype: 'application/pdf',
  });
  assert.match(extracted, /Hello DevOps PDF/);
});

test('policyEngine allows search_documents without approval', () => {
  const res = evaluateToolPolicy({ role: 'STUDENT', toolName: 'search_documents' });
  assert.equal(res.decision, DECISIONS.ALLOW);
  assert.equal(res.requiresApproval, false);
});

test('RAG lifecycle: upload, list, retrieve relevant chunks, and isolate by user', async () => {
  const usersRes = await query("SELECT id, role FROM users WHERE email = 'student@example.com' LIMIT 1");
  const otherRes = await query("SELECT id FROM users WHERE email = 'pro@example.com' LIMIT 1");
  assert.ok(usersRes.rows[0], 'Seeded student user is required');
  assert.ok(otherRes.rows[0], 'Seeded pro user is required');

  const student = usersRes.rows[0];
  const otherUser = otherRes.rows[0];

  const doc = await saveUserDocument({
    userId: student.id,
    role: student.role,
    title: 'DevOps TP1 Requirements',
    filename: 'devops_tp1.md',
    mimeType: 'text/markdown',
    sizeBytes: 120,
    buffer: Buffer.from('Objective: Containerize the Express API with Dockerfile and configure Prometheus healthcheck metrics.'),
  });

  try {
    const docs = await listUserDocuments(student.id);
    assert.ok(docs.some((d) => d.id === doc.id));

    const retrieved = await retrieveRelevantChunks({
      userId: student.id,
      queryText: 'Prometheus Dockerfile',
      limit: 3,
    });
    assert.ok(retrieved.length >= 1);
    assert.match(retrieved[0].content, /Prometheus/i);

    // Multi-tenancy: other user must NOT see student's document chunks
    const isolated = await retrieveRelevantChunks({
      userId: otherUser.id,
      queryText: 'Prometheus Dockerfile',
      limit: 3,
    });
    assert.equal(isolated.some((c) => c.document_id === doc.id), false);
  } finally {
    await deleteUserDocument(student.id, doc.id);
  }
});
