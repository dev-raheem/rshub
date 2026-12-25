import type {} from 'pdfkit';
import type { Response } from 'express';

/** Send a generated PDF as a download (attachment) with safe caching headers. */
export function sendPdf(res: Response, buffer: Buffer, fileName: string, disposition: 'attachment' | 'inline' = 'attachment'): void {
  const safe = fileName.replace(/[^A-Za-z0-9._-]/g, '_');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Length', String(buffer.length));
  res.setHeader('Content-Disposition', `${disposition}; filename="${safe}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(buffer);
}

/** Render a pdfkit document to a Buffer. */
export function pdfToBuffer(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.end();
  });
}

const inr = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** 1234567 paise → "12,345.67" (Indian digit grouping; the standard PDF fonts have no ₹ glyph). */
export function pdfMoney(paise: number): string {
  return inr.format(paise / 100);
}

/** "24 Dec 2026" in IST. */
export function pdfDate(d: Date): string {
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
}
