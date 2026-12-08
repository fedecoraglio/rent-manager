export const DOCUMENT_TYPES = [
  'RENT_CONTRACT',
  'GUARANTEE',
  'ANNEX',
  'INVENTORY',
  'HANDOVER',
  'OTHER',
] as const;

export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export interface RentContractDocument {
  id: string;
  type: DocumentType;
  filename: string;
  contentType: string;
  size: number;
  createdAt: string;
}

export const MAX_DOCUMENT_BYTES = 60 * 1024 * 1024;
export const PDF_MIME = 'application/pdf';
export const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const DOCUMENT_ACCEPT = `.pdf,.docx,${PDF_MIME},${DOCX_MIME}`;

export type FileError = 'emptyFile' | 'invalidFormat' | 'oversize' | 'invalidFilename';

export function validateDocumentFile(file: File): FileError | null {
  if (!file.size) return 'emptyFile';
  if (file.size > MAX_DOCUMENT_BYTES) return 'oversize';
  if (
    file.name.length > 255 ||
    [...file.name].some((char) => {
      const code = char.charCodeAt(0);
      return code < 32 || (code >= 127 && code <= 159) || char === '/' || char === '\\';
    })
  )
    return 'invalidFilename';

  const mime = documentMime(file.name);
  if (!mime || (file.type && file.type !== 'application/octet-stream' && file.type !== mime)) {
    return 'invalidFormat';
  }

  return null;
}

export function documentMime(filename: string): string | null {
  const name = filename.toLowerCase();
  if (name.endsWith('.pdf')) return PDF_MIME;
  if (name.endsWith('.docx')) return DOCX_MIME;
  return null;
}
