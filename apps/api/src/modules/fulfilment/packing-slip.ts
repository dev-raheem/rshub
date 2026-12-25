import { stateName } from '@rshub/shared';
import PDFDocument from 'pdfkit';
import { pdfDate, pdfMoney, pdfToBuffer } from '../invoices/pdf-response.js';

export interface PackingSlipData {
  orderNumber: string;
  shipmentId: string;
  orderDate: Date;
  paymentMethod: 'COD' | 'RAZORPAY';
  collectablePaise: number;
  courierName: string | null;
  awbCode: string | null;
  weightGrams: number | null;
  from: { name: string; phone: string; lines: string[] };
  to: { name: string; phone: string; line1: string; line2: string | null; landmark: string | null; city: string; state: string; pincode: string };
  items: { sku: string; title: string; quantity: number }[];
}

const M = 40;
const W = 515;

/** Packing slip / shipping label for manually shipped packages (attach to the parcel). */
export async function renderPackingSlip(d: PackingSlipData): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: M, info: { Title: `Packing slip ${d.orderNumber}` } });
  doc.font('Helvetica-Bold').fontSize(18).text('PACKING SLIP', M, M, { width: W, align: 'center' });
  doc.font('Helvetica').fontSize(9).fillColor('#555').text('RSHUB — Har Zaroorat, Ek Hi Hub!', { width: W, align: 'center' });
  doc.moveDown(1).fillColor('#111');

  const isCod = d.paymentMethod === 'COD';
  const boxY = doc.y;
  doc.rect(M, boxY, W, 34).fill(isCod ? '#fff3cd' : '#e7f5ec');
  doc.fillColor('#111').font('Helvetica-Bold').fontSize(14);
  doc.text(isCod ? `COD — COLLECT Rs. ${pdfMoney(d.collectablePaise)}` : 'PREPAID — DO NOT COLLECT CASH', M, boxY + 10, { width: W, align: 'center' });
  doc.y = boxY + 46;

  const meta: [string, string][] = [
    ['Order No', d.orderNumber],
    ['Order Date', pdfDate(d.orderDate)],
    ['Package', d.shipmentId],
    ['Courier', d.courierName ?? '—'],
    ['AWB', d.awbCode ?? '—'],
    ['Weight', d.weightGrams ? `${(d.weightGrams / 1000).toFixed(2)} kg` : '—'],
  ];
  doc.fontSize(9);
  for (const [k, v] of meta) {
    const y = doc.y;
    doc.font('Helvetica-Bold').text(`${k}:`, M, y, { width: 80 });
    doc.font('Helvetica').text(v, M + 82, y, { width: W - 82 });
    doc.y = Math.max(doc.y, y + 13);
  }
  doc.moveDown(1);

  const colY = doc.y;
  const half = W / 2 - 10;
  doc.font('Helvetica-Bold').fontSize(11).text('SHIP TO', M, colY);
  doc.font('Helvetica-Bold').fontSize(12).text(d.to.name, M, doc.y, { width: half });
  doc.font('Helvetica').fontSize(10);
  for (const l of [d.to.line1, d.to.line2, d.to.landmark ? `Landmark: ${d.to.landmark}` : null, `${d.to.city}, ${stateName(d.to.state)}`]) if (l) doc.text(l, { width: half });
  doc.font('Helvetica-Bold').fontSize(14).text(`PIN ${d.to.pincode}`, { width: half });
  doc.font('Helvetica').fontSize(10).text(`Phone: ${d.to.phone}`, { width: half });
  const leftBottom = doc.y;

  const rx = M + W / 2 + 10;
  doc.font('Helvetica-Bold').fontSize(11).text('FROM (RETURN ADDRESS)', rx, colY, { width: half });
  doc.font('Helvetica-Bold').fontSize(10).text(d.from.name, rx, doc.y, { width: half });
  doc.font('Helvetica').fontSize(9);
  for (const l of d.from.lines) doc.text(l, rx, doc.y, { width: half });
  doc.text(`Phone: ${d.from.phone}`, rx, doc.y, { width: half });
  doc.y = Math.max(leftBottom, doc.y) + 16;

  const hy = doc.y;
  doc.rect(M, hy - 3, W, 16).fill('#f1f1f1');
  doc.fillColor('#111').font('Helvetica-Bold').fontSize(9);
  doc.text('SKU', M + 4, hy, { width: 120 });
  doc.text('Item', M + 130, hy, { width: 330 });
  doc.text('Qty', M + 465, hy, { width: 46, align: 'right' });
  doc.y = hy + 18;
  doc.font('Helvetica').fontSize(9);
  for (const i of d.items) {
    const y = doc.y;
    const h = Math.max(doc.heightOfString(i.title, { width: 330 }), 12);
    if (y + h > doc.page.height - 80) doc.addPage();
    const yy = doc.y;
    doc.text(i.sku, M + 4, yy, { width: 120 });
    doc.text(i.title, M + 130, yy, { width: 330 });
    doc.text(String(i.quantity), M + 465, yy, { width: 46, align: 'right' });
    doc.y = yy + h + 6;
  }
  doc.moveDown(2);
  doc.font('Helvetica-Oblique').fontSize(8).fillColor('#555').text('Please check the package seal before accepting delivery.', M, doc.y, { width: W, align: 'center' });
  return pdfToBuffer(doc);
}
