import { BRAND } from '@rshub/shared';

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export interface EmailContent {
  subject: string;
  html: string;
  text: string;
}

/**
 * Branded transactional email layout. `paragraphs` are plain text (escaped); `cta` renders a button.
 * Keep templates simple and table-based for broad email-client support.
 */
export function renderEmail(opts: {
  subject: string;
  preheader?: string;
  heading: string;
  paragraphs: string[];
  cta?: { label: string; url: string };
  footerNote?: string;
}): EmailContent {
  const c = BRAND.colors;
  const body = opts.paragraphs.map((p) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${c.gray[700]}">${esc(p)}</p>`).join('');
  const cta = opts.cta
    ? `<p style="margin:24px 0"><a href="${esc(opts.cta.url)}" style="display:inline-block;background:${c.orange};color:#fff;text-decoration:none;font-weight:600;padding:12px 24px;border-radius:10px;font-size:15px">${esc(opts.cta.label)}</a></p>
       <p style="margin:0 0 14px;font-size:12px;color:${c.gray[500]}">If the button doesn't work, copy this link: ${esc(opts.cta.url)}</p>`
    : '';
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(opts.subject)}</title></head>
<body style="margin:0;background:${c.gray[50]};font-family:Inter,Segoe UI,Arial,sans-serif">
<span style="display:none;max-height:0;overflow:hidden">${esc(opts.preheader ?? '')}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${c.gray[50]};padding:24px 0"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#fff;border-radius:16px;overflow:hidden;border:1px solid ${c.gray[200]}">
<tr><td style="background:${c.navy};padding:20px 28px">
<span style="font-size:22px;font-weight:800;letter-spacing:.5px;color:#fff">RS<span style="color:${c.orange}">HUB</span></span>
<div style="font-size:12px;color:${c.gray[300]};margin-top:2px">${esc(BRAND.tagline)}</div></td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 16px;font-size:20px;color:${c.navy}">${esc(opts.heading)}</h1>${body}${cta}
${opts.footerNote ? `<p style="margin:16px 0 0;font-size:12px;color:${c.gray[500]}">${esc(opts.footerNote)}</p>` : ''}
</td></tr>
<tr><td style="padding:16px 28px;background:${c.gray[50]};font-size:11px;color:${c.gray[500]}">This is an automated message from ${BRAND.name}. Please do not reply to this email.</td></tr>
</table></td></tr></table></body></html>`;
  const text = [opts.heading, '', ...opts.paragraphs, opts.cta ? `\n${opts.cta.label}: ${opts.cta.url}` : '', opts.footerNote ?? '']
    .join('\n')
    .trim();
  return { subject: opts.subject, html, text };
}
