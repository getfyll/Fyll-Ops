import { Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { invoiceCollected, invoiceStage } from '@/lib/invoices';
import { formatQuoteDate, type Quote } from '@/lib/quotes';
import { printHtmlOnWeb } from '@/lib/print-html-web';

// The invoice as a printable page: an A4 PDF on the phone app, the browser's "Save as PDF" on the web.

export interface InvoicePdfBusiness {
  name: string;
  logo?: string | null;
  payUrl: string;
}

const escape = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

export const invoicePdfName = (invoice: Pick<Quote, 'quoteNumber' | 'customerName'>) => (
  `${invoice.quoteNumber} ${invoice.customerName}`.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'Invoice'
);

const FYLL_LOGO_URL = `${(process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').replace(/\/+$/, '')}/functions/v1/fyll-email-assets/fyll-ink.png`;

/** A clean A4 invoice. No bank details: the Pay button opens the Fyll Pay page, which has them and takes the receipt. */
export const buildInvoiceHtml = (invoice: Quote, business: InvoicePdfBusiness, money: (value: number) => string) => {
  const stage = invoiceStage(invoice);
  const paid = invoiceCollected(invoice);
  const left = stage === 'closed' ? 0 : invoice.total - paid;
  const dueNow = stage === 'waiting' || stage === 'check' ? invoice.depositAmount : stage === 'deposit_paid' ? invoice.balance : 0;
  const isDeposit = invoice.depositAmount < invoice.total;
  const status = stage === 'paid' ? 'Paid in full' : stage === 'deposit_paid' ? 'Deposit paid' : stage === 'closed' ? 'Cancelled' : stage === 'check' ? 'Payment being checked' : 'Not paid yet';
  const statusClass = stage === 'paid' || stage === 'deposit_paid' ? 'good' : stage === 'closed' ? 'off' : 'wait';
  const dueLabel = stage === 'paid' ? 'Paid in full' : stage === 'closed' ? 'Cancelled' : stage === 'deposit_paid' ? 'Balance due' : isDeposit ? `Deposit due (${invoice.depositPercent}%)` : 'Amount due';
  const heroAmount = stage === 'paid' ? invoice.total : stage === 'closed' ? 0 : dueNow;
  const logo = business.logo && /^https?:\/\//.test(business.logo)
    ? `<img class="mark" src="${escape(business.logo)}" alt="" />`
    : `<div class="mark letter">${escape(business.name.trim().charAt(0).toUpperCase() || 'F')}</div>`;
  const rows = invoice.items.map((item) => `
        <tr>
          <td><div class="item">${escape(item.name)}</div>${item.quantity > 1 ? `<div class="sub">${item.quantity} × ${escape(money(item.unitPrice))}</div>` : ''}</td>
          <td class="num">${escape(money(item.unitPrice * item.quantity))}</td>
        </tr>`).join('');
  const line = (label: string, value: string, cls = '') => `<div class="line ${cls}"><span>${label}</span><span>${value}</span></div>`;
  const summary = [
    line('Total', escape(money(invoice.total)), 'total'),
    isDeposit ? line(`Deposit, ${invoice.depositPercent}%`, escape(money(invoice.depositAmount))) : '',
    isDeposit ? line('Balance', escape(money(invoice.balance))) : '',
    paid > 0 ? line('Paid', `− ${escape(money(paid))}`) : '',
    line('Left to pay', escape(money(left)), 'left'),
  ].join('');
  const payBlock = dueNow > 0 ? `
    <div class="pay">
      <div>
        <div class="pay-title">Pay ${escape(money(dueNow))} with Fyll Pay</div>
        <div class="pay-text">Tap the button, transfer, then upload your receipt. ${escape(business.name)} is told straight away.</div>
      </div>
      <a class="btn" href="${escape(business.payUrl)}" target="_blank" rel="noopener">Pay now &rarr;</a>
    </div>
    <div class="link"><a href="${escape(business.payUrl)}" target="_blank" rel="noopener">${escape(business.payUrl.replace(/^https?:\/\//, ''))}</a></div>` : '';

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escape(invoicePdfName(invoice))}</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link href="https://fonts.googleapis.com/css2?family=Public+Sans:wght@400;500;600&display=swap" rel="stylesheet" />
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #FFFFFF; }
  body { font-family: 'Public Sans', -apple-system, 'Helvetica Neue', Arial, sans-serif; color: #151515; font-size: 13px; line-height: 1.5; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .page { max-width: 760px; margin: 0 auto; padding: 44px 40px 36px; min-height: 100vh; display: flex; flex-direction: column; }
  .head { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
  .brand { display: flex; align-items: center; gap: 12px; min-width: 0; }
  .mark { width: 40px; height: 40px; border-radius: 11px; object-fit: cover; flex-shrink: 0; }
  .letter { background: #D5E057; color: #151515; display: flex; align-items: center; justify-content: center; font-weight: 600; font-size: 16px; }
  .name { font-size: 15px; font-weight: 600; }
  .chip { flex-shrink: 0; font-size: 11.5px; font-weight: 500; padding: 4px 11px; border-radius: 999px; }
  .chip.wait { background: #FFF4E0; color: #8A5300; }
  .chip.good { background: #EEF5D0; color: #4A5A00; }
  .chip.off { background: #F0F0EC; color: #6B6B66; }
  .hero { margin-top: 44px; }
  .eyebrow { font-size: 11px; letter-spacing: 0.7px; text-transform: uppercase; color: #8C8C86; font-weight: 500; }
  .amount { margin-top: 6px; font-size: 40px; line-height: 1.1; font-weight: 600; letter-spacing: -1.2px; font-variant-numeric: tabular-nums; }
  .of { margin-top: 6px; color: #6B6B66; }
  .meta { margin-top: 32px; display: grid; grid-template-columns: 1.4fr 1fr 1fr; gap: 20px; padding: 18px 0; border-top: 1px solid #ECECE7; border-bottom: 1px solid #ECECE7; }
  .meta b { display: block; margin-top: 4px; font-weight: 500; font-size: 13.5px; }
  .meta .sub { color: #6B6B66; }
  table { width: 100%; border-collapse: collapse; margin-top: 28px; }
  th { text-align: left; font-size: 11px; letter-spacing: 0.7px; text-transform: uppercase; color: #8C8C86; font-weight: 500; padding: 0 0 10px; }
  td { padding: 13px 0; border-top: 1px solid #F1F1EC; vertical-align: top; }
  .item { font-weight: 500; }
  .sub { color: #8C8C86; font-size: 12px; margin-top: 2px; }
  .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; padding-left: 24px; }
  .sum { margin: 14px 0 0 auto; width: 300px; }
  .line { display: flex; justify-content: space-between; gap: 16px; padding: 6px 0; color: #6B6B66; font-variant-numeric: tabular-nums; }
  .line span:last-child { color: #151515; }
  .line.total { border-top: 1px solid #ECECE7; padding-top: 12px; color: #151515; font-weight: 600; }
  .line.left { margin-top: 6px; padding: 10px 14px; border-radius: 12px; background: #F6F6F1; color: #151515; font-weight: 600; }
  .pay { margin-top: 36px; display: flex; align-items: center; justify-content: space-between; gap: 20px; padding: 20px 22px; border-radius: 18px; background: #151515; color: #FFFFFF; }
  .pay-title { font-size: 15px; font-weight: 600; }
  .pay-text { margin-top: 3px; font-size: 12.5px; color: #C9CAC1; max-width: 360px; }
  .btn { flex-shrink: 0; display: inline-block; padding: 12px 20px; border-radius: 999px; background: #D5E057; color: #151515; font-weight: 600; font-size: 14px; text-decoration: none; }
  .link { margin-top: 8px; font-size: 11px; color: #8C8C86; word-break: break-all; text-align: center; }
  .link a { color: inherit; }
  .note { margin-top: 28px; color: #6B6B66; }
  .spacer { flex: 1; min-height: 40px; }
  .foot { display: flex; align-items: center; justify-content: center; gap: 7px; padding-top: 18px; border-top: 1px solid #F1F1EC; color: #8C8C86; font-size: 11.5px; }
  .foot img { height: 12px; width: auto; display: block; }
  .foot .bar { width: 1px; height: 11px; background: #CFCFC9; }
  @media (max-width: 560px) {
    .page { padding: 28px 22px 24px; }
    .amount { font-size: 34px; }
    .meta { grid-template-columns: 1fr 1fr; }
    .meta > div:first-child { grid-column: 1 / -1; }
    .sum { width: 100%; }
    .pay { flex-direction: column; align-items: stretch; text-align: left; }
    .btn { text-align: center; }
  }
</style>
</head>
<body>
  <div class="page">
    <div class="head">
      <div class="brand">${logo}<div class="name">${escape(business.name)}</div></div>
      <span class="chip ${statusClass}">${status}</span>
    </div>

    <div class="hero">
      <div class="eyebrow">${dueLabel}</div>
      <div class="amount">${escape(money(heroAmount))}</div>
      ${isDeposit && stage !== 'paid' && stage !== 'closed' ? `<div class="of">of ${escape(money(invoice.total))} in total</div>` : ''}
    </div>

    <div class="meta">
      <div><div class="eyebrow">Billed to</div><b>${escape(invoice.customerName)}</b>${invoice.customerPhone ? `<div class="sub">${escape(invoice.customerPhone)}</div>` : ''}${invoice.customerEmail ? `<div class="sub">${escape(invoice.customerEmail)}</div>` : ''}</div>
      <div><div class="eyebrow">Invoice</div><b>${escape(invoice.quoteNumber)}</b></div>
      <div><div class="eyebrow">Date</div><b>${escape(formatQuoteDate(invoice.createdAt))}</b></div>
    </div>

    <table>
      <thead><tr><th>Item</th><th class="num">Amount</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>

    <div class="sum">${summary}</div>
    ${payBlock}
    ${invoice.note ? `<div class="note">${escape(invoice.note)}</div>` : ''}

    <div class="spacer"></div>
    <div class="foot"><span>Powered by</span><img src="${FYLL_LOGO_URL}" alt="fyll" /><span class="bar"></span><span>Pay</span></div>
  </div>
</body>
</html>`;
};

/** Phone app: a real PDF in the share sheet (WhatsApp, Files, Mail). Web: the print screen, where Save as PDF lives. */
export const shareInvoicePdf = async (html: string, name: string) => {
  if (Platform.OS === 'web') {
    await printHtmlOnWeb(html, name);
    return;
  }
  const { uri } = await Print.printToFileAsync({ html, base64: false });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: name });
  } else {
    await Print.printAsync({ uri });
  }
};
