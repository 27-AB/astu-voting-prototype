export const MAX_CANDIDATE_PROPOSAL_BYTES = 4 * 1024 * 1024;

export function decodeProposalPdf(value: unknown): Uint8Array {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.length > Math.ceil((MAX_CANDIDATE_PROPOSAL_BYTES * 4) / 3) + 4
  ) {
    throw new RangeError('Upload a PDF proposal no larger than 4 MB');
  }

  const base64 = value.replace(/\s/g, '');
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  const decodedSize = Math.floor((base64.length * 3) / 4) - padding;
  if (decodedSize > MAX_CANDIDATE_PROPOSAL_BYTES) {
    throw new RangeError('Upload a PDF proposal no larger than 4 MB');
  }
  if (
    base64.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(base64)
  ) {
    throw new RangeError('The proposal file is not valid base64 PDF data');
  }

  const pdf = Buffer.from(base64, 'base64');
  if (pdf.toString('base64') !== base64) {
    throw new RangeError('The proposal file is not valid base64 PDF data');
  }
  const header = pdf.subarray(0, 1024).toString('ascii');
  const trailer = pdf.subarray(Math.max(0, pdf.length - 1024)).toString('latin1');
  if (
    pdf.length === 0 ||
    pdf.length > MAX_CANDIDATE_PROPOSAL_BYTES ||
    !header.includes('%PDF-') ||
    !trailer.includes('%%EOF')
  ) {
    throw new RangeError('The uploaded file must be a valid PDF no larger than 4 MB');
  }
  return new Uint8Array(pdf);
}
