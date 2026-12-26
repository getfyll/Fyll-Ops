import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Emails a Fyll Services invoice to the customer: who it's from, the amount to pay now with a lime Pay button
// (it opens the Fyll Pay page for the invoice), the items, and what happens next. Replies go to the person who sent
// it. Design: the "Invoice email" board (InvoiceEmail.dc.html). Light only, tables and inline styles, so Gmail,
// Outlook and Apple Mail draw it the same. Called from Ops by a signed-in member of the business.

const sanitizeEnvValue = (value: string | undefined | null) => (
  (value ?? '').normalize('NFKC').replace(/[^\x20-\x7E]/g, '').trim()
)

const SUPABASE_URL = sanitizeEnvValue(Deno.env.get('SUPABASE_URL'))
const SUPABASE_SERVICE_ROLE_KEY = sanitizeEnvValue(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'))
const RESEND_API_KEY = sanitizeEnvValue(Deno.env.get('RESEND_API_KEY'))
const RESEND_FROM_EMAIL = sanitizeEnvValue(Deno.env.get('RESEND_FROM_EMAIL'))
const ALLOWED_ORIGIN = sanitizeEnvValue(Deno.env.get('ALLOWED_ORIGIN')) || '*'
// Customer pay links live on payment.fyll.app (src/lib/tracking-host.ts, PAYMENT_PRIMARY_DOMAIN).
const PAYMENT_ORIGIN = 'https://payment.fyll.app'
const EMAIL_ASSETS_BASE = `${(SUPABASE_URL || '').replace(/\/+$/, '')}/functions/v1/fyll-email-assets`
const FYLL_LOGO_URL = `${EMAIL_ASSETS_BASE}/fyll-ink.png`
const BUSINESS_ASSETS_PUBLIC_BASE = SUPABASE_URL
  ? `${SUPABASE_URL.replace(/\/+$/, '')}/storage/v1/object/public/business-assets/`
  : ''

const corsHeaders = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

type Payload = { businessId?: string; invoiceId?: string; toEmail?: string }
type Item = { name: string; amount: number }

const CURRENCY_SYMBOLS: Record<string, string> = {
  NGN: '₦', USD: '$', CAD: 'CA$', GBP: '£', EUR: '€', GHS: 'GH₵', KES: 'KSh ', ZAR: 'R', AUD: 'A$', PHP: '₱', INR: '₹', AED: 'AED ',
}

const jsonResponse = (status: number, body: Record<string, unknown>) => (
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
)

const getAdminClient = () => createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
})
type Admin = ReturnType<typeof getAdminClient>

const toTrimmedString = (value: unknown) => (typeof value === 'string' ? value.trim() : '')
const toNumber = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : Number(value) || 0)
const getFirstName = (value: string) => toTrimmedString(value).split(/\s+/).filter(Boolean)[0] || 'there'
const compactBusinessId = (value: string | null | undefined) => (value ?? '').trim().toLowerCase().replace(/^biz-/, '').replace(/-/g, '')
const escapeHtml = (value: string) => (
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
)
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
// The same slug as the app's slugifyBusinessName (src/lib/tracking-url.ts).
const slugify = (value: string) => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '')

const formatMoney = (amount: number, currency: string) => {
  const code = CURRENCY_SYMBOLS[currency] ? currency : 'NGN'
  const formatted = code === 'NGN'
    ? Math.round(Math.abs(amount)).toLocaleString('en-US')
    : Math.abs(amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return `${amount < 0 ? '-' : ''}${CURRENCY_SYMBOLS[code]}${formatted}`
}

const normalizeEmailImageUrl = (value: unknown) => {
  const trimmed = toTrimmedString(value)
  if (!trimmed) return ''
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed)
      if (SUPABASE_URL && parsed.origin === new URL(SUPABASE_URL).origin) {
        for (const prefix of ['/storage/v1/object/sign/business-assets/', '/storage/v1/object/authenticated/business-assets/', '/storage/v1/object/public/business-assets/']) {
          if (parsed.pathname.startsWith(prefix)) return new URL(parsed.pathname.slice(prefix.length), BUSINESS_ASSETS_PUBLIC_BASE).toString()
        }
      }
    } catch {
      return trimmed
    }
    return trimmed
  }
  if (/^\/\//.test(trimmed)) return `https:${trimmed}`
  if (BUSINESS_ASSETS_PUBLIC_BASE && !trimmed.startsWith('data:image/')) {
    return new URL(trimmed.replace(/^\/+/, ''), BUSINESS_ASSETS_PUBLIC_BASE).toString()
  }
  return ''
}

// Returns the caller's email when they belong to the business, so the customer's reply reaches them.
const callerEmailForBusiness = async (admin: Admin, req: Request, businessId: string): Promise<string | null> => {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
  if (!token) return null
  const { data, error } = await admin.auth.getUser(token)
  const userId = data?.user?.id
  if (error || !userId) return null
  const email = toTrimmedString(data.user?.email)
  const target = compactBusinessId(businessId)
  const { data: profile } = await admin.from('profiles').select('business_id').eq('id', userId).maybeSingle()
  if (compactBusinessId(profile?.business_id as string | undefined) === target) return email
  const { data: memberships } = await admin.from('team_members').select('business_id').eq('user_id', userId)
  return (memberships ?? []).some((row: { business_id?: string | null }) => compactBusinessId(row.business_id) === target) ? email : null
}

// ---- The email ---------------------------------------------------------------------------------------------------

const INK = '#1E1E1E'
const MUTED = '#5D5E55'
const LINE = '#E4E5DD'
const LIME = '#D5E057'
const FONT = "'Public Sans',-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"
const BUTTON_FONT = "'Bricolage Grotesque','Public Sans',-apple-system,'Segoe UI',Helvetica,Arial,sans-serif"

type InvoiceEmail = {
  brandName: string
  brandLogoUrl: string
  firstName: string
  invoiceNumber: string
  payUrl: string
  isDeposit: boolean
  /** The deposit is in: this email asks for what is left. */
  isBalance: boolean
  deposit: string
  amountNow: string
  balance: string
  total: string
  items: Array<{ name: string; price: string }>
  note: string
}

const initials = (name: string) => {
  const words = name.trim().split(/\s+/).filter(Boolean)
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? 'F').slice(0, 2)).toUpperCase()
}

const section = (inner: string, extra = '') => `
  <tr><td class="pad" style="padding:20px 24px;border-top:1px solid ${LINE};${extra}">${inner}</td></tr>`

const stepRow = (n: number, label: string, now: boolean, last: boolean) => `
  <tr>
    <td valign="middle" width="24" style="width:24px;padding:0 11px ${last ? 0 : 13}px 0;">
      <div style="width:24px;height:24px;line-height:24px;border-radius:12px;${now ? `background:${LIME};color:${INK};` : `background:#FFFFFF;border:1px solid #C9CAC0;color:${MUTED};line-height:22px;width:22px;height:22px;`}font-family:${FONT};font-size:13px;font-weight:600;text-align:center;">${n}</div>
    </td>
    <td valign="middle" style="padding:0 0 ${last ? 0 : 13}px;font-family:${FONT};font-size:14px;line-height:21px;color:${INK};">${escapeHtml(label)}</td>
  </tr>`

export const renderInvoiceEmail = (email: InvoiceEmail): string => {
  const brand = escapeHtml(email.brandName)
  const avatar = email.brandLogoUrl
    ? `<img src="${escapeHtml(email.brandLogoUrl)}" alt="${brand}" width="34" height="34" style="display:block;width:34px;height:34px;border-radius:17px;border:1px solid ${LINE};" />`
    : `<div style="width:34px;height:34px;line-height:34px;border-radius:17px;background:${LIME};color:${INK};font-family:${FONT};font-size:15px;font-weight:600;text-align:center;">${escapeHtml(initials(email.brandName))}</div>`
  const steps = email.isBalance
    ? ['Pay the balance by bank transfer', 'Add your receipt on the pay page', `${email.brandName} confirms it`]
    : email.isDeposit
    ? ['Pay the deposit by bank transfer', `${email.brandName} confirms it and starts`, 'Pay the balance when it’s ready']
    : ['Pay by bank transfer', `${email.brandName} confirms it and starts`]
  const itemRows = email.items.map((item) => `
      <tr>
        <td style="padding:11px 16px 11px 0;border-bottom:1px solid ${LINE};font-family:${FONT};font-size:13px;line-height:19px;color:${INK};">${escapeHtml(item.name)}</td>
        <td align="right" style="padding:11px 0;border-bottom:1px solid ${LINE};font-family:${FONT};font-size:13px;line-height:19px;color:${INK};white-space:nowrap;">${escapeHtml(item.price)}</td>
      </tr>`).join('')
  const note = email.note
    ? `<div style="margin-top:16px;padding:12px 14px;border-radius:12px;background:#F7F7F2;font-family:${FONT};font-size:14px;line-height:21px;color:${MUTED};"><strong style="color:${INK};">Note from ${brand}:</strong> ${escapeHtml(email.note).replace(/\n/g, '<br />')}</div>`
    : ''
  const payLabel = email.isBalance ? `Pay ${email.amountNow} balance` : email.isDeposit ? `Pay ${email.amountNow} deposit` : `Pay ${email.amountNow}`

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="light only" />
    <meta name="supported-color-schemes" content="light only" />
    <title>Your invoice from ${brand}</title>
    <link href="https://fonts.googleapis.com/css2?family=Public+Sans:wght@400;500;600;700&amp;family=Bricolage+Grotesque:wght@600&amp;display=swap" rel="stylesheet" />
    <style>
      :root { color-scheme: light only; supported-color-schemes: light only; }
      @media only screen and (max-width:620px) {
        .wrap { padding:0 !important; }
        .pad { padding-left:16px !important; padding-right:16px !important; }
        .amount { font-size:34px !important; line-height:40px !important; }
        .headline { font-size:20px !important; line-height:25px !important; }
      }
    </style>
  </head>
  <body style="margin:0;padding:0;color:${INK};-webkit-font-smoothing:antialiased;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(`${email.isBalance ? 'Balance' : email.isDeposit ? 'Deposit' : 'Amount'} to pay: ${email.amountNow}. Tap Pay to see the bank details.`)}</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;">
      <tr>
        <td class="wrap" align="center" style="padding:4px 0 16px;">
          <table role="presentation" width="560" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:560px;background:#FFFFFF;border:1px solid ${LINE};border-radius:20px;border-collapse:separate;overflow:hidden;">
            <tr>
              <td class="pad" style="padding:16px 24px;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;">
                  <tr>
                    <td width="34" valign="middle" style="width:34px;padding-right:10px;">${avatar}</td>
                    <td valign="middle" style="font-family:${FONT};font-size:15px;font-weight:600;color:${INK};">${brand}</td>
                    <td align="right" valign="middle" style="white-space:nowrap;">
                      <table role="presentation" align="right" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;">
                        <tr>
                          <td valign="middle" style="padding-right:6px;"><img src="${escapeHtml(FYLL_LOGO_URL)}" alt="fyll" width="19" height="11" style="display:block;width:19px;height:11px;border:0;" /></td>
                          <td valign="middle" style="padding-right:6px;"><div style="width:1px;height:11px;background:#C9CAC0;font-size:0;line-height:0;">&nbsp;</div></td>
                          <td valign="middle" style="font-family:${FONT};font-size:11px;font-weight:400;line-height:13px;color:${MUTED};">Pay</td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            ${section(`
                <h1 class="headline" style="margin:0;font-family:${FONT};font-size:23px;line-height:28px;font-weight:500;letter-spacing:-0.5px;color:${INK};">Hi ${escapeHtml(email.firstName)}, ${email.isBalance ? 'your balance is ready to pay.' : 'here’s your invoice.'}</h1>
                <p style="margin:8px 0 0;font-family:${FONT};font-size:14px;line-height:21px;color:${MUTED};">${email.isBalance ? `Thank you for your ${escapeHtml(email.deposit)} deposit. Here is what is left to pay.` : email.isDeposit ? `Pay the deposit and ${brand} will get started.` : `Pay it and ${brand} will get started.`}</p>
                <div style="margin-top:18px;margin-bottom:6px;font-family:${FONT};font-size:13px;line-height:19px;color:${MUTED};">${email.isBalance ? 'Balance to pay' : email.isDeposit ? 'Deposit to start' : 'Amount to pay'}</div>
                <div class="amount" style="font-family:${FONT};font-size:40px;line-height:44px;font-weight:500;letter-spacing:-1.4px;color:${INK};white-space:nowrap;">${escapeHtml(email.amountNow)}</div>
                ${email.isDeposit && !email.isBalance ? `<div style="margin-top:8px;font-family:${FONT};font-size:13px;line-height:19px;color:${MUTED};">${escapeHtml(email.balance)} balance when it’s ready</div>` : ''}
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:separate;margin-top:20px;">
                  <tr>
                    <td align="center" bgcolor="${LIME}" style="border-radius:999px;">
                      <a href="${escapeHtml(email.payUrl)}" style="display:block;padding:14px 18px;font-family:${BUTTON_FONT};font-size:15px;font-weight:500;line-height:20px;color:${INK} !important;text-decoration:none;">${escapeHtml(payLabel)}</a>
                    </td>
                  </tr>
                </table>`)}
            ${section(`
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;">
                  <tr>
                    <td style="padding:0 0 8px;border-bottom:1px solid ${LINE};font-family:${FONT};font-size:13px;font-weight:400;color:${MUTED};">Item</td>
                    <td align="right" style="padding:0 0 8px;border-bottom:1px solid ${LINE};font-family:${FONT};font-size:13px;font-weight:400;color:${MUTED};">Price</td>
                  </tr>
                  ${itemRows}
                  <tr>
                    <td style="padding:12px 16px 0 0;font-family:${FONT};font-size:15px;font-weight:600;color:${INK};">Total</td>
                    <td align="right" style="padding:12px 0 0;font-family:${FONT};font-size:15px;font-weight:600;color:${INK};white-space:nowrap;">${escapeHtml(email.total)}</td>
                  </tr>
                  <tr>
                    <td style="padding:14px 16px 0 0;font-family:${FONT};font-size:14px;color:${MUTED};">Reference</td>
                    <td align="right" style="padding:14px 0 0;font-family:${FONT};font-size:14px;font-weight:600;color:${INK};">${escapeHtml(email.invoiceNumber)}</td>
                  </tr>
                </table>
                ${note}`)}
            ${section(`
                <div style="margin:0 0 15px;font-family:${FONT};font-size:15px;font-weight:600;color:${INK};">What happens next</div>
                <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;">
                  ${steps.map((label, index) => stepRow(index + 1, label, index === 0, index === steps.length - 1)).join('')}
                </table>`)}
            <tr>
              <td class="pad" bgcolor="#FAFAF6" style="padding:16px 24px;border-top:1px solid ${LINE};font-family:${FONT};font-size:13px;line-height:19px;color:${MUTED};">Questions? Reply to this email to reach ${brand}.</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`
}

const renderText = (email: InvoiceEmail) => [
  email.isBalance ? `Hi ${email.firstName}, thank you for your ${email.deposit} deposit to ${email.brandName}.` : `Hi ${email.firstName}, here’s your invoice from ${email.brandName}.`,
  '',
  `${email.isBalance ? 'Balance to pay' : email.isDeposit ? 'Deposit to start' : 'Amount to pay'}: ${email.amountNow}`,
  ...(email.isDeposit && !email.isBalance ? [`Balance when it’s ready: ${email.balance}`] : []),
  `Pay here: ${email.payUrl}`,
  '',
  ...email.items.map((item) => `${item.name}: ${item.price}`),
  `Total: ${email.total}`,
  `Reference: ${email.invoiceNumber}`,
  ...(email.note ? ['', `Note from ${email.brandName}: ${email.note}`] : []),
  '',
  `Questions? Reply to this email to reach ${email.brandName}.`,
].join('\n')

// ---- Handler -----------------------------------------------------------------------------------------------------

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return jsonResponse(405, { error: 'Method not allowed.' })
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !RESEND_API_KEY || !RESEND_FROM_EMAIL) {
    return jsonResponse(500, { error: 'Email service is not configured.' })
  }

  try {
    const payload = await req.json().catch(() => null) as Payload | null
    const businessId = toTrimmedString(payload?.businessId)
    const invoiceId = toTrimmedString(payload?.invoiceId).toUpperCase()
    if (!businessId || !invoiceId) return jsonResponse(400, { error: 'Missing businessId or invoiceId.' })

    const admin = getAdminClient()
    const senderEmail = await callerEmailForBusiness(admin, req, businessId)
    if (senderEmail === null) return jsonResponse(403, { error: 'Not allowed for this business.' })

    const { data: row, error: rowError } = await admin.from('quotes').select('id, business_id, data').eq('business_id', businessId).eq('id', invoiceId).maybeSingle()
    if (rowError) throw rowError
    const invoice = (row?.data ?? null) as Record<string, unknown> | null
    if (!invoice) return jsonResponse(404, { error: 'Invoice not found.' })
    const status = toTrimmedString(invoice.status)
    if (['cancelled', 'declined', 'expired', 'paid'].includes(status)) return jsonResponse(200, { sent: false, reason: 'not-payable' })

    // The address typed in the app wins (so it can be added or fixed when sending); else the one on the invoice.
    const toEmail = toTrimmedString(payload?.toEmail) || toTrimmedString(invoice.customerEmail)
    if (!EMAIL_PATTERN.test(toEmail)) return jsonResponse(200, { sent: false, reason: 'missing-customer-email' })

    const { data: businessRow, error: businessError } = await admin.from('businesses').select('id, name, data').eq('id', businessId).maybeSingle()
    if (businessError) throw businessError
    const businessData = (businessRow?.data ?? {}) as Record<string, unknown>
    const brandName = toTrimmedString(businessData.businessName) || toTrimmedString(businessRow?.name) || 'Fyll'
    const currency = toTrimmedString(businessData.currency).toUpperCase() || 'NGN'
    const money = (value: number) => formatMoney(value, currency)
    const slug = slugify(toTrimmedString(businessData.businessSlug) || brandName)
    const code = encodeURIComponent(invoiceId)
    const payUrl = `${PAYMENT_ORIGIN}${slug ? `/${slug}/quote/${code}` : `/q/${code}`}`

    const items: Item[] = (Array.isArray(invoice.items) ? invoice.items : []).map((raw, index) => {
      const item = (raw ?? {}) as Record<string, unknown>
      const quantity = Math.max(1, toNumber(item.quantity))
      const name = toTrimmedString(item.name) || `Item ${index + 1}`
      return { name: quantity > 1 ? `${quantity} × ${name}` : name, amount: toNumber(item.unitPrice) * quantity }
    })
    const balance = toNumber(invoice.balance)
    const depositAmount = toNumber(invoice.depositAmount)
    const total = toNumber(invoice.total)
    // After the deposit is confirmed (or while a balance receipt was turned down) the email asks for the balance.
    const isBalance = balance > 0 && (status === 'deposit_paid' || (toTrimmedString(invoice.paying) === 'balance' && status === 'proof_rejected'))
    const email: InvoiceEmail = {
      brandName,
      brandLogoUrl: normalizeEmailImageUrl(businessData.businessLogo),
      firstName: getFirstName(toTrimmedString(invoice.customerName)),
      invoiceNumber: toTrimmedString(invoice.quoteNumber) || invoiceId,
      payUrl,
      isDeposit: balance > 0,
      isBalance,
      deposit: money(depositAmount),
      amountNow: money(isBalance ? balance : balance > 0 ? depositAmount : total),
      balance: money(balance),
      total: money(total),
      items: items.map((item) => ({ name: item.name, price: money(item.amount) })),
      note: toTrimmedString(invoice.note),
    }

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: `${brandName} - Fyll <${RESEND_FROM_EMAIL}>`,
        to: [toEmail],
        ...(EMAIL_PATTERN.test(senderEmail) ? { reply_to: senderEmail } : {}),
        subject: isBalance ? `Your balance for ${brandName}: ${email.amountNow}` : `Your invoice from ${brandName}: ${email.total}`,
        html: renderInvoiceEmail(email),
        text: renderText(email),
      }),
    })
    const result = await response.json().catch(() => null)
    if (!response.ok) throw new Error(`Resend failed: ${JSON.stringify(result)}`)
    return jsonResponse(200, { sent: true, toEmail })
  } catch (error) {
    console.error('send-invoice-email failed:', error)
    return jsonResponse(500, { error: 'Could not send the invoice email.' })
  }
})
