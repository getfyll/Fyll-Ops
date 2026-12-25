// The one layout every payment email uses (proof received, confirmed, not verified, order created).
// Light only, built from tables and inline styles so Gmail, Outlook and Apple Mail draw it the same.
// Only the pill, headline, buttons and steps change between emails. Design: the "Fyll payment emails"
// artifact (light design with the seller's logo and "fyll | Pay" top right).

export type PaymentEmailTone = 'review' | 'paid' | 'missing'
export type PaymentEmailStep = { label: string; state: 'done' | 'now' | 'todo' }
export type PaymentEmailLine = { name: string; detail?: string; quantity?: number | null; amount: number }

export type PaymentEmail = {
  title: string
  preheader: string
  brandName: string
  brandLogoUrl?: string
  /** The fyll artwork from the Fyll product logo guide (assets/fyll-ink.png, served as /fyll-ink-email.png). */
  fyllLogoUrl: string
  /** A sharp white tick for finished steps (public/email-check.png); a font tick looks curved in most inboxes. */
  checkIconUrl: string
  pill: { tone: PaymentEmailTone; label: string }
  headline: string
  intro: string
  amountLabel: string
  amountValue: string
  amountMeta: string
  primary: { label: string; url: string }
  secondary?: { label: string; url: string }
  linesHeading?: string
  lines?: PaymentEmailLine[]
  totals?: Array<{ label: string; value: string; strong?: boolean }>
  meta?: Array<{ label: string; value: string }>
  note?: string
  stepsHeading: string
  /** Empty for Fyll Pay payments: nothing follows a paid counter sale, so the section is left out. */
  steps: PaymentEmailStep[]
  footerNote: string
  helpUrl: string
  privacyUrl: string
  formatMoney: (amount: number) => string
}

const INK = '#141414'
const MUTED = '#6F706A'
const FAINT = '#9A9B94'
const LINE = '#ECECE6'
const LIME = '#DCEC3F'
const LIME_INK = '#252900'
const BODY_FONT = "'Public Sans',-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"
const BRAND_FONT = "'Bricolage Grotesque','Public Sans',-apple-system,'Segoe UI',Helvetica,Arial,sans-serif"

const TONES: Record<PaymentEmailTone, { bg: string; text: string; dot: string }> = {
  review: { bg: '#F3F8CF', text: '#4A5300', dot: '#9AAE00' },
  paid: { bg: '#E3F5EA', text: '#146C3A', dot: '#1F9D55' },
  missing: { bg: '#FBEBDD', text: '#8A4A12', dot: '#D97706' },
}

export const escapeHtml = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;')

// Kept in step with src/lib/social-checkout-bill.ts: lines that end in a price become items, the rest is a note.
export const splitBillNote = (text: string): { lines: PaymentEmailLine[]; note: string } => {
  const pattern = /^(?:(\d+)\s*[x×]\s*)?(.+?)[\s:–-]+(?:₦)?\s*([\d,]+(?:\.\d+)?)\s*$/i
  const lines: PaymentEmailLine[] = []
  const noteParts: string[] = []
  text.split('\n').map((raw) => raw.trim()).filter(Boolean).forEach((raw) => {
    const match = raw.match(pattern)
    const unit = match ? Number(match[3].replace(/,/g, '')) : NaN
    if (!match || !Number.isFinite(unit) || unit <= 0) {
      noteParts.push(raw)
      return
    }
    const quantity = match[1] ? Number(match[1]) : null
    lines.push({ name: match[2].trim(), quantity, amount: unit * (quantity ?? 1) })
  })
  return { lines, note: noteParts.join('\n') }
}

const section = (inner: string) => `
  <tr><td class="pad" style="padding:22px 28px;border-top:1px solid ${LINE};">${inner}</td></tr>`

const heading = (text: string) => `<div style="font-family:${BODY_FONT};font-size:15px;font-weight:600;color:${INK};margin:0 0 12px;">${escapeHtml(text)}</div>`

const button = (label: string, url: string, primary: boolean) => `
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:separate;margin-top:${primary ? 22 : 10}px;">
    <tr>
      <td align="center" bgcolor="${primary ? LIME : '#FFFFFF'}" style="border-radius:999px;${primary ? '' : `border:1px solid #D8D8D0;`}">
        <a href="${escapeHtml(url)}" style="display:block;padding:15px 20px;font-family:${BRAND_FONT};font-size:16px;font-weight:600;line-height:22px;color:${primary ? LIME_INK : INK} !important;text-decoration:none;">${escapeHtml(label)}${primary ? '&nbsp;&nbsp;→' : ''}</a>
      </td>
    </tr>
  </table>`

const stepRow = (step: PaymentEmailStep, index: number, last: boolean, checkIconUrl: string) => {
  const look = step.state === 'done'
    ? { bg: INK, border: INK, color: '#FFFFFF', mark: `<img src="${escapeHtml(checkIconUrl)}" alt="Done" width="12" height="12" style="display:inline-block;width:12px;height:12px;border:0;vertical-align:middle;margin-top:-2px;" />` }
    : step.state === 'now'
      ? { bg: LIME, border: LIME, color: LIME_INK, mark: String(index + 1) }
      : { bg: '#FFFFFF', border: '#DCDCD4', color: MUTED, mark: String(index + 1) }
  return `
    <tr>
      <td valign="top" width="26" style="width:26px;padding:0 14px ${last ? 0 : 14}px 0;">
        <div style="width:24px;height:24px;line-height:24px;border-radius:12px;background:${look.bg};border:1px solid ${look.border};color:${look.color};font-family:${BODY_FONT};font-size:12px;font-weight:600;text-align:center;">${look.mark}</div>
      </td>
      <td valign="top" style="padding:2px 0 ${last ? 0 : 14}px;font-family:${BODY_FONT};font-size:15px;line-height:22px;color:${step.state === 'todo' ? MUTED : INK};">${escapeHtml(step.label)}</td>
    </tr>`
}

export const renderPaymentEmail = (email: PaymentEmail): string => {
  const brand = escapeHtml(email.brandName)
  const tone = TONES[email.pill.tone]
  const initial = escapeHtml(email.brandName.trim().charAt(0).toUpperCase() || 'F')
  const logo = email.brandLogoUrl
    ? `<img src="${escapeHtml(email.brandLogoUrl)}" alt="${brand}" width="40" height="40" style="display:block;width:40px;height:40px;border-radius:20px;border:1px solid ${LINE};" />`
    : `<div style="width:40px;height:40px;line-height:40px;border-radius:20px;background:#EFEFEA;color:${INK};font-family:${BODY_FONT};font-size:16px;font-weight:600;text-align:center;">${initial}</div>`

  const lines = email.lines ?? []
  const lineRows = lines.map((line) => {
    const qty = line.quantity && line.quantity > 1 ? line.quantity : null
    const sub = [line.detail, qty ? `${qty} × ${email.formatMoney(line.amount / qty)}` : ''].filter(Boolean).join(' · ')
    return `
      <tr>
        <td valign="top" style="padding:6px 16px 6px 0;font-family:${BODY_FONT};font-size:15px;line-height:21px;color:${INK};">${escapeHtml(line.name)}${sub ? `<div style="font-size:13px;color:${FAINT};">${escapeHtml(sub)}</div>` : ''}</td>
        <td valign="top" align="right" style="padding:6px 0;font-family:${BODY_FONT};font-size:15px;line-height:21px;color:${INK};white-space:nowrap;">${escapeHtml(email.formatMoney(line.amount))}</td>
      </tr>`
  }).join('')
  const totalRows = (email.totals ?? []).map((row, index) => `
      <tr>
        <td style="padding:${index === 0 ? 12 : 4}px 16px 4px 0;${index === 0 ? `border-top:1px solid ${LINE};` : ''}font-family:${BODY_FONT};font-size:${row.strong ? 15 : 14}px;font-weight:${row.strong ? 600 : 400};color:${row.strong ? INK : MUTED};">${escapeHtml(row.label)}</td>
        <td align="right" style="padding:${index === 0 ? 12 : 4}px 0 4px;${index === 0 ? `border-top:1px solid ${LINE};` : ''}font-family:${BODY_FONT};font-size:${row.strong ? 15 : 14}px;font-weight:${row.strong ? 600 : 400};color:${INK};white-space:nowrap;">${escapeHtml(row.value)}</td>
      </tr>`).join('')
  const metaRows = (email.meta ?? []).map((row) => `
      <tr>
        <td style="padding:8px 16px 0 0;font-family:${BODY_FONT};font-size:14px;color:${MUTED};">${escapeHtml(row.label)}</td>
        <td align="right" style="padding:8px 0 0;font-family:${BODY_FONT};font-size:14px;font-weight:500;color:${INK};">${escapeHtml(row.value)}</td>
      </tr>`).join('')
  const note = email.note?.trim()
    ? `<div style="margin-top:12px;padding:12px 14px;border-radius:12px;background:#F7F7F3;font-family:${BODY_FONT};font-size:14px;line-height:21px;color:${MUTED};">${escapeHtml(email.note.trim()).replace(/\n/g, '<br />')}</div>`
    : ''
  const detailsSection = lineRows || metaRows || note
    ? section(`
        ${email.linesHeading ? heading(email.linesHeading) : ''}
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;">${lineRows}${totalRows}${metaRows}</table>
        ${note}`)
    : ''

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="light only" />
    <meta name="supported-color-schemes" content="light only" />
    <title>${escapeHtml(email.title)}</title>
    <link href="https://fonts.googleapis.com/css2?family=Public+Sans:wght@400;500;600&amp;family=Bricolage+Grotesque:wght@600&amp;display=swap" rel="stylesheet" />
    <style>
      :root { color-scheme: light only; supported-color-schemes: light only; }
      @media only screen and (max-width:620px) {
        .wrap { padding:12px 8px 24px !important; }
        .pad { padding-left:20px !important; padding-right:20px !important; }
        .amount { font-size:38px !important; line-height:44px !important; }
        .headline { font-size:23px !important; line-height:28px !important; }
      }
    </style>
  </head>
  <body style="margin:0;padding:0;background:#F4F4EF;color:${INK};-webkit-font-smoothing:antialiased;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(email.preheader)}</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;background:#F4F4EF;border-collapse:collapse;">
      <tr>
        <td class="wrap" align="center" style="padding:28px 16px 40px;">
          <table role="presentation" width="560" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:560px;background:#FFFFFF;border:1px solid ${LINE};border-radius:18px;border-collapse:separate;overflow:hidden;">
            <tr>
              <td class="pad" style="padding:18px 28px;border-bottom:1px solid ${LINE};">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;">
                  <tr>
                    <td width="40" valign="middle" style="width:40px;padding-right:12px;">${logo}</td>
                    <td valign="middle" style="font-family:${BODY_FONT};font-size:16px;font-weight:600;color:${INK};">${brand}</td>
                    <td align="right" valign="middle" style="white-space:nowrap;">
                      <table role="presentation" align="right" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;">
                        <tr>
                          <td valign="middle" style="padding-right:8px;"><img src="${escapeHtml(email.fyllLogoUrl)}" alt="fyll" width="28" height="16" style="display:block;width:28px;height:16px;border:0;" /></td>
                          <td valign="middle" style="padding-right:8px;"><div style="width:1px;height:16px;background:#D7D9CF;font-size:0;line-height:0;">&nbsp;</div></td>
                          <td valign="middle" style="font-family:${BODY_FONT};font-size:16px;font-weight:500;line-height:18px;color:#6B6C63;">Pay</td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td class="pad" style="padding:24px 28px 26px;">
                <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="border-collapse:separate;">
                  <tr>
                    <td bgcolor="${tone.bg}" style="border-radius:999px;padding:5px 12px;font-family:${BODY_FONT};font-size:12px;font-weight:600;line-height:16px;color:${tone.text};white-space:nowrap;"><span style="color:${tone.dot};font-size:11px;">●</span>&nbsp;&nbsp;${escapeHtml(email.pill.label)}</td>
                  </tr>
                </table>
                <h1 class="headline" style="margin:14px 0 8px;font-family:${BODY_FONT};font-size:26px;line-height:31px;font-weight:500;letter-spacing:-0.3px;color:${INK};">${escapeHtml(email.headline)}</h1>
                <p style="margin:0;font-family:${BODY_FONT};font-size:15px;line-height:23px;color:${MUTED};">${escapeHtml(email.intro)}</p>
                <div style="margin-top:22px;font-family:${BODY_FONT};font-size:13px;color:${MUTED};">${escapeHtml(email.amountLabel)}</div>
                <div class="amount" style="margin-top:4px;font-family:${BODY_FONT};font-size:44px;line-height:50px;font-weight:400;letter-spacing:-1.2px;color:${INK};white-space:nowrap;">${escapeHtml(email.amountValue)}</div>
                <div style="font-family:${BODY_FONT};font-size:13px;color:${MUTED};">${escapeHtml(email.amountMeta)}</div>
                ${button(email.primary.label, email.primary.url, true)}
                ${email.secondary ? button(email.secondary.label, email.secondary.url, false) : ''}
              </td>
            </tr>
            ${detailsSection}
            ${email.steps.length === 0 ? '' : section(`
              ${heading(email.stepsHeading)}
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;">
                ${email.steps.map((step, index) => stepRow(step, index, index === email.steps.length - 1, email.checkIconUrl)).join('')}
              </table>`)}
            <tr>
              <td class="pad" bgcolor="#FAFAF7" style="padding:20px 28px;border-top:1px solid ${LINE};font-family:${BODY_FONT};font-size:13px;line-height:20px;color:${MUTED};">
                <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;margin-bottom:8px;">
                  <tr>
                    <td valign="middle" style="padding-right:8px;font-family:${BODY_FONT};font-size:13px;color:${MUTED};">Secured by</td>
                    <td valign="middle"><img src="${escapeHtml(email.fyllLogoUrl)}" alt="fyll" width="23" height="13" style="display:block;width:23px;height:13px;border:0;" /></td>
                  </tr>
                </table>
                ${escapeHtml(email.footerNote)}<br />
                <a href="${escapeHtml(email.helpUrl)}" style="color:${MUTED};">Help</a> &middot; <a href="${escapeHtml(email.privacyUrl)}" style="color:${MUTED};">Privacy</a>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`
}
