import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

export type PdfDocumentProxy = pdfjsLib.PDFDocumentProxy;

export async function loadPdfFromUrl(
  url: string,
  password?: string,
): Promise<PdfDocumentProxy> {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Failed to fetch PDF (${res.status})`);
  }
  const buf = await res.arrayBuffer();
  const task = pdfjsLib.getDocument({
    data: new Uint8Array(buf),
    password: password || undefined,
  });
  return task.promise;
}
