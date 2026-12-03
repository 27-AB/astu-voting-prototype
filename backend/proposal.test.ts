import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeProposalPdf, MAX_CANDIDATE_PROPOSAL_BYTES } from './proposal.js';

const minimalPdf = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n',
  'ascii'
).toString('base64');

test('decodes a PDF proposal and preserves its bytes', () => {
  const decoded = decodeProposalPdf(minimalPdf);
  assert.equal(Buffer.from(decoded).toString('ascii'), Buffer.from(minimalPdf, 'base64').toString('ascii'));
});

test('rejects invalid base64 and non-PDF file contents', () => {
  assert.throws(() => decodeProposalPdf('not base64!'), /base64/);
  assert.throws(
    () => decodeProposalPdf(Buffer.from('not a pdf').toString('base64')),
    /valid PDF/
  );
  assert.throws(
    () => decodeProposalPdf(Buffer.from('%PDF-1.4 but truncated').toString('base64')),
    /valid PDF/
  );
});

test('accepts a PDF at the 4 MB limit and rejects one byte over', () => {
  const maxSize = Buffer.alloc(MAX_CANDIDATE_PROPOSAL_BYTES, 0x20);
  Buffer.from('%PDF-', 'ascii').copy(maxSize);
  Buffer.from('%%EOF', 'ascii').copy(maxSize, maxSize.length - 5);
  assert.equal(decodeProposalPdf(maxSize.toString('base64')).length, MAX_CANDIDATE_PROPOSAL_BYTES);

  const tooLarge = Buffer.alloc(MAX_CANDIDATE_PROPOSAL_BYTES + 1, 0x20);
  Buffer.from('%PDF-', 'ascii').copy(tooLarge);
  Buffer.from('%%EOF', 'ascii').copy(tooLarge, tooLarge.length - 5);
  assert.throws(() => decodeProposalPdf(tooLarge.toString('base64')), /4 MB/);
});
