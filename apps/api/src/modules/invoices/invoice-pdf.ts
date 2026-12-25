import PDFDocument from 'pdfkit';
import { amountInWords } from './amount-in-words.js';
import { pdfDate, pdfMoney, pdfToBuffer } from './pdf-response.js';

export interface InvoicePdfLine {
  description: string;
  sku: string;
  hsn: string;
  qty: number;
  unitPricePaise: number;
  discountPaise: number;
  taxablePaise: number;
  gstRateBps: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalPaise: number;
}

export interface InvoicePdfData {
  invoiceNumber: string;
  issuedAt: Date;
  orderNumber: string;
  orderDate: Date;
  placeOfSupply: string;
  intraState: boolean;
  seller: { legalName: string; storeName: string; gstin: string | null; addressLines: string[] };
  marketplace: { name: string; gstin: string | null };
  buyer: { name: string; addressLines: string[] };
  lines: InvoicePdfLine[];
  totals: { taxablePaise: number; cgstPaise: number; sgstPaise: number; igstPaise: number; totalPaise: number };
}

const M = 40;
const W = 515; // A4 width (595) − margins
const pct = (bps: number) => `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 2)}%`;

interface Col {
  key: string;
  label: string;
  width: number;
  align: 'left' | 'right' | 'center';
}

/** GST tax invoice (CGST Rules, rule 46) rendered with the built-in Helvetica fonts. */
export async function renderInvoicePdf(d: InvoicePdfData): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: M, info: { Title: `Tax Invoice ${d.invoiceNumber}`, Author: d.seller.legalName, Subject: `Order ${d.orderNumber}` } });

  // ── header ──
  doc.font('Helvetica-Bold').fontSize(18).fillColor('#111').text('TAX INVOICE', M, M, { width: W, align: 'center' });
  doc.font('Helvetica').fontSize(8).fillColor('#555').text('Original for Recipient', M, doc.y, { width: W, align: 'center' });
  doc.moveDown(0.8);

  const topY = doc.y;
  const half = W / 2 - 10;
  doc.fillColor('#111').font('Helvetica-Bold').fontSize(9).text('Sold by', M, topY);
  doc.font('Helvetica-Bold').fontSize(10).text(d.seller.legalName, M, doc.y, { width: half });
  doc.font('Helvetica').fontSize(8.5);
  if (d.seller.storeName && d.seller.storeName !== d.seller.legalName) doc.text(`(${d.seller.storeName})`, { width: half });
  for (const l of d.seller.addressLines) doc.text(l, { width: half });
  doc.font('Helvetica-Bold').text(`GSTIN: ${d.seller.gstin ?? 'Unregistered'}`, { width: half });
  const leftBottom = doc.y;

  const rx = M + W / 2 + 10;
  const meta: [string, string][] = [
    ['Invoice No', d.invoiceNumber],
    ['Invoice Date', pdfDate(d.issuedAt)],
    ['Order No', d.orderNumber],
    ['Order Date', pdfDate(d.orderDate)],
    ['Place of Supply', d.placeOfSupply],
    ['Reverse Charge', 'No'],
  ];
  let my = topY;
  for (const [k, v] of meta) {
    doc.font('Helvetica-Bold').fontSize(8.5).text(`${k}:`, rx, my, { width: 80 });
    doc.font('Helvetica').text(v, rx + 82, my, { width: half - 82 });
    my = Math.max(doc.y, my + 12);
  }
  doc.y = Math.max(leftBottom, my) + 8;

  doc.font('Helvetica-Oblique').fontSize(8.5).fillColor('#333');
  const mp = d.marketplace.gstin ? ` — marketplace operator ${d.marketplace.name} (GSTIN ${d.marketplace.gstin})` : '';
  doc.text(`Sold via RSHUB marketplace${mp}`, M, doc.y, { width: W });
  doc.moveDown(0.6);

  // ── buyer ──
  const by = doc.y;
  doc.fillColor('#111').font('Helvetica-Bold').fontSize(9).text('Bill to / Ship to', M, by);
  doc.font('Helvetica-Bold').fontSize(9.5).text(d.buyer.name, M, doc.y, { width: W });
  doc.font('Helvetica').fontSize(8.5);
  for (const l of d.buyer.addressLines) doc.text(l, { width: W });
  doc.moveDown(0.8);

  // ── items table ──
  const taxCols: Col[] = d.intraState
    ? [
        { key: 'cgst', label: 'CGST', width: 54, align: 'right' },
        { key: 'sgst', label: 'SGST', width: 54, align: 'right' },
      ]
    : [{ key: 'igst', label: 'IGST', width: 108, align: 'right' }];
  const cols: Col[] = [
    { key: 'n', label: '#', width: 18, align: 'left' },
    { key: 'desc', label: 'Item', width: 147, align: 'left' },
    { key: 'hsn', label: 'HSN', width: 42, align: 'left' },
    { key: 'qty', label: 'Qty', width: 26, align: 'right' },
    { key: 'unit', label: 'Unit Price', width: 56, align: 'right' },
    { key: 'taxable', label: 'Taxable Value', width: 60, align: 'right' },
    ...taxCols,
    { key: 'total', label: 'Total', width: 58, align: 'right' },
  ];

  const drawHeader = () => {
    const y = doc.y;
    doc.rect(M, y - 3, W, 26).fill('#f1f1f1');
    doc.fillColor('#111').font('Helvetica-Bold').fontSize(8);
    let x = M;
    for (const c of cols) {
      doc.text(c.label, x + 2, y, { width: c.width - 4, align: c.align });
      x += c.width;
    }
    doc.font('Helvetica').fontSize(7).fillColor('#555').text('Amounts in Rs. Unit price is inclusive of GST.', M, y + 13, { width: W, align: 'right' });
    doc.y = y + 27;
    doc.fillColor('#111');
  };
  drawHeader();

  d.lines.forEach((l, idx) => {
    const desc = `${l.description}\nSKU: ${l.sku}${l.discountPaise > 0 ? `\nDiscount: ${pdfMoney(l.discountPaise)}` : ''}`;
    doc.font('Helvetica').fontSize(8);
    const descH = doc.heightOfString(desc, { width: cols[1]!.width - 4 });
    const rowH = Math.max(descH, 20) + 6;
    if (doc.y + rowH > doc.page.height - 190) {
      doc.addPage();
      drawHeader();
    }
    const y = doc.y;
    const cells: Record<string, string> = {
      n: String(idx + 1),
      desc,
      hsn: l.hsn,
      qty: String(l.qty),
      unit: pdfMoney(l.unitPricePaise),
      taxable: pdfMoney(l.taxablePaise),
      cgst: `${pct(l.gstRateBps / 2)}\n${pdfMoney(l.cgstPaise)}`,
      sgst: `${pct(l.gstRateBps / 2)}\n${pdfMoney(l.sgstPaise)}`,
      igst: `${pct(l.gstRateBps)}\n${pdfMoney(l.igstPaise)}`,
      total: pdfMoney(l.totalPaise),
    };
    let x = M;
    for (const c of cols) {
      doc.text(cells[c.key] ?? '', x + 2, y, { width: c.width - 4, align: c.align });
      x += c.width;
    }
    doc.moveTo(M, y + rowH - 3).lineTo(M + W, y + rowH - 3).lineWidth(0.5).strokeColor('#dddddd').stroke();
    doc.y = y + rowH;
  });

  // ── totals ──
  if (doc.y > doc.page.height - 200) doc.addPage();
  doc.moveDown(0.5);
  const tx = M + W - 220;
  const rows: [string, string][] = [
    ['Total Taxable Value', pdfMoney(d.totals.taxablePaise)],
    ...(d.intraState
      ? ([
          ['CGST', pdfMoney(d.totals.cgstPaise)],
          ['SGST', pdfMoney(d.totals.sgstPaise)],
        ] as [string, string][])
      : ([['IGST', pdfMoney(d.totals.igstPaise)]] as [string, string][])),
  ];
  doc.font('Helvetica').fontSize(9).fillColor('#111');
  for (const [k, v] of rows) {
    const y = doc.y;
    doc.text(k, tx, y, { width: 120 });
    doc.text(v, tx + 120, y, { width: 100, align: 'right' });
    doc.y = y + 14;
  }
  const gy = doc.y + 2;
  doc.rect(tx - 6, gy - 4, 226, 20).fill('#f1f1f1');
  doc.fillColor('#111').font('Helvetica-Bold').fontSize(10);
  doc.text('Grand Total (Rs.)', tx, gy, { width: 120 });
  doc.text(pdfMoney(d.totals.totalPaise), tx + 120, gy, { width: 100, align: 'right' });
  doc.y = gy + 24;

  doc.font('Helvetica-Bold').fontSize(8.5).text('Amount in words: ', M, doc.y, { continued: true });
  doc.font('Helvetica').text(amountInWords(d.totals.totalPaise), { width: W });
  doc.moveDown(2);

  doc.font('Helvetica-Bold').fontSize(9).text(`For ${d.seller.legalName}`, M, doc.y, { width: W, align: 'right' });
  doc.moveDown(1.6);
  doc.font('Helvetica').fontSize(8).text('Authorised Signatory', M, doc.y, { width: W, align: 'right' });
  doc.moveDown(2);
  doc.font('Helvetica-Oblique').fontSize(8).fillColor('#555').text('This is a computer generated invoice and does not require a physical signature.', M, doc.y, { width: W, align: 'center' });

  return pdfToBuffer(doc);
}
