import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
// Deno needs the .ts extension; the app's tsconfig (which also sees this folder) does not allow it.
// @ts-ignore TS5097
import { renderPaymentEmail, splitBillNote } from './payment-email.ts'

const sanitizeEnvValue = (value: string | undefined | null) => (
  (value ?? '')
    .normalize('NFKC')
    .replace(/[^\x20-\x7E]/g, '')
    .trim()
)

const SUPABASE_URL = sanitizeEnvValue(Deno.env.get('SUPABASE_URL'))
const SUPABASE_SERVICE_ROLE_KEY = sanitizeEnvValue(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'))
const RESEND_API_KEY = sanitizeEnvValue(Deno.env.get('RESEND_API_KEY'))
const RESEND_FROM_EMAIL = sanitizeEnvValue(Deno.env.get('RESEND_FROM_EMAIL'))
const FYLL_ONESIGNAL_APP_ID = sanitizeEnvValue(Deno.env.get('FYLL_ONESIGNAL_APP_ID'))
const FYLL_ONESIGNAL_REST_API_KEY = sanitizeEnvValue(Deno.env.get('FYLL_ONESIGNAL_REST_API_KEY'))
const DASHBOARD_ONESIGNAL_APP_ID = sanitizeEnvValue(Deno.env.get('DASHBOARD_ONESIGNAL_APP_ID')) || FYLL_ONESIGNAL_APP_ID
const DASHBOARD_ONESIGNAL_REST_API_KEY = sanitizeEnvValue(Deno.env.get('DASHBOARD_ONESIGNAL_REST_API_KEY')) || FYLL_ONESIGNAL_REST_API_KEY
const WWW_ONESIGNAL_APP_ID = sanitizeEnvValue(Deno.env.get('WWW_ONESIGNAL_APP_ID') ?? Deno.env.get('ONESIGNAL_APP_ID'))
const WWW_ONESIGNAL_REST_API_KEY = sanitizeEnvValue(Deno.env.get('WWW_ONESIGNAL_REST_API_KEY') ?? Deno.env.get('ONESIGNAL_REST_API_KEY'))
const MAIN_ONESIGNAL_CONFIGS = [
  { origin: 'https://dashboard.fyll.app', appId: DASHBOARD_ONESIGNAL_APP_ID, restApiKey: DASHBOARD_ONESIGNAL_REST_API_KEY },
  { origin: 'https://fyll.app', appId: FYLL_ONESIGNAL_APP_ID, restApiKey: FYLL_ONESIGNAL_REST_API_KEY },
  { origin: 'https://www.fyll.app', appId: WWW_ONESIGNAL_APP_ID, restApiKey: WWW_ONESIGNAL_REST_API_KEY },
]
  .filter((config) => config.appId && config.restApiKey)
  .filter((config, index, configs) => configs.findIndex((candidate) => candidate.appId === config.appId) === index)
const APP_BASE_URL = sanitizeEnvValue(Deno.env.get('APP_BASE_URL'))
const PAYMENT_BASE_URL = sanitizeEnvValue(Deno.env.get('PAYMENT_BASE_URL')) || 'https://payment.fyll.app'
const TRACKING_BASE_URL = 'https://track.fyll.app'
// Public receipt pages (Fyll Pay). They open once the payment is confirmed.
const RECEIPT_BASE_URL = 'https://pay.fyll.app/r'
const ALLOWED_ORIGIN = sanitizeEnvValue(Deno.env.get('ALLOWED_ORIGIN')) || '*'
const BUSINESS_ASSETS_PUBLIC_BASE = SUPABASE_URL
  ? `${SUPABASE_URL.replace(/\/+$/, '')}/storage/v1/object/public/business-assets/`
  : ''

const corsHeaders = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

type SocialCheckoutEmailPayload = {
  type?: 'payment_submitted' | 'payment_confirmed' | 'payment_rejected' | 'order_created'
  businessId?: string
  checkoutCode?: string
  orderId?: string
}

type DataRow = {
  id: string
  business_id: string | null
  name?: string | null
  data: Record<string, unknown> | null
}

type OrderEmailLine = {
  name: string
  detail?: string
  quantity: number
  amount: number
}

const jsonResponse = (status: number, body: Record<string, unknown>) => (
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
)

const getAdminClient = () => (
  createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  })
)

const toTrimmedString = (value: unknown) => (typeof value === 'string' ? value.trim() : '')
const getFirstName = (value: string) => toTrimmedString(value).split(/\s+/).filter(Boolean)[0] || 'there'
const normalizeBusinessName = (value: string) => value.trim() || 'Fyll'
const buildSenderName = (businessName: string) => `${normalizeBusinessName(businessName)} - Fyll`
const compactBusinessId = (value: string | null | undefined) => (
  (value ?? '')
    .trim()
    .toLowerCase()
    .replace(/^biz-/, '')
    .replace(/-/g, '')
)
const getBusinessIdAliases = (value: string | null | undefined) => {
  const compact = compactBusinessId(value)
  if (!compact) return []
  return Array.from(new Set([value?.trim() ?? '', `biz-${compact}`].filter(Boolean)))
}

const formatCurrency = (amount: unknown) => {
  const numeric = Number(amount) || 0
  return `₦${numeric.toLocaleString('en-NG', { maximumFractionDigits: 0 })}`
}

const normalizeSlug = (value: string) => (
  value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)+/g, '')
)

const normalizeEmailImageUrl = (value: unknown) => {
  const trimmed = toTrimmedString(value)
  if (!trimmed) return ''
  if (/^https?:\/\//i.test(trimmed)) {
    if (SUPABASE_URL) {
      try {
        const parsed = new URL(trimmed)
        const supabaseOrigin = new URL(SUPABASE_URL).origin
        if (parsed.origin === supabaseOrigin) {
          const signedPrefix = '/storage/v1/object/sign/business-assets/'
          const authenticatedPrefix = '/storage/v1/object/authenticated/business-assets/'
          const publicPrefix = '/storage/v1/object/public/business-assets/'

          if (parsed.pathname.startsWith(signedPrefix)) {
            return new URL(parsed.pathname.slice(signedPrefix.length), BUSINESS_ASSETS_PUBLIC_BASE).toString()
          }

          if (parsed.pathname.startsWith(authenticatedPrefix)) {
            return new URL(parsed.pathname.slice(authenticatedPrefix.length), BUSINESS_ASSETS_PUBLIC_BASE).toString()
          }

          if (parsed.pathname.startsWith(publicPrefix)) {
            return new URL(parsed.pathname.slice(publicPrefix.length), BUSINESS_ASSETS_PUBLIC_BASE).toString()
          }
        }
      } catch {
        return trimmed
      }
    }

    return trimmed
  }
  if (/^\/\//.test(trimmed)) return `https:${trimmed}`
  if (BUSINESS_ASSETS_PUBLIC_BASE && !trimmed.startsWith('data:image/')) {
    return new URL(trimmed.replace(/^\/+/, ''), BUSINESS_ASSETS_PUBLIC_BASE).toString()
  }
  return ''
}

const buildCheckoutUrl = ({
  code,
  businessSlug,
}: {
  code: string
  businessSlug?: string | null
}) => {
  const normalizedBusinessSlug = normalizeSlug(businessSlug ?? '')
  // Customers pay on payment.fyll.app/<business>/bill/<code>, not the staff dashboard.
  if (normalizedBusinessSlug) {
    return new URL(`/${normalizedBusinessSlug}/bill/${encodeURIComponent(code)}`, PAYMENT_BASE_URL).toString()
  }
  const pathname = '/checkout'
  const url = new URL(pathname, APP_BASE_URL)
  if (!normalizedBusinessSlug) {
    url.searchParams.set('code', code)
  }
  return url.toString()
}

const buildTrackingUrl = ({
  code,
  email,
  businessSlug,
}: {
  code: string
  email?: string | null
  businessSlug?: string | null
}) => {
  const normalizedBusinessSlug = normalizeSlug(businessSlug ?? '')
  const pathname = normalizedBusinessSlug
    ? `/${normalizedBusinessSlug}/${encodeURIComponent(code)}`
    : '/order-tracking'
  const url = new URL(pathname, TRACKING_BASE_URL)
  if (!normalizedBusinessSlug) {
    url.searchParams.set('code', code)
  }
  if (email?.trim()) {
    url.searchParams.set('email', email.trim())
  }
  return url.toString()
}

const formatEmailDate = (value: string) => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

const toNumber = (value: unknown) => {
  const numeric = Number(value)
  return Number.isFinite(numeric) ? numeric : 0
}

const toArray = (value: unknown): Record<string, unknown>[] => (
  Array.isArray(value)
    ? value.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object' && !Array.isArray(item))
    : []
)

const getVariantName = (product: Record<string, unknown> | undefined, variantId: string) => {
  const variants = toArray(product?.variants)
  const variant = variants.find((item) => toTrimmedString(item.id) === variantId)
  return toTrimmedString(variant?.name)
    || toTrimmedString(variant?.variantName)
    || toTrimmedString(variant?.label)
}

const buildOrderEmailLines = ({
  order,
  productsById,
}: {
  order: Record<string, unknown> | null
  productsById: Map<string, Record<string, unknown>>
}) => {
  if (!order) return [] as OrderEmailLine[]

  const itemLines = toArray(order.items).map((item, index) => {
    const productId = toTrimmedString(item.productId)
    const variantId = toTrimmedString(item.variantId)
    const quantity = Math.max(1, toNumber(item.quantity) || 1)
    const unitPrice = toNumber(item.unitPrice)
    const product = productId ? productsById.get(productId) : undefined
    const productName = toTrimmedString(product?.productName)
      || toTrimmedString(product?.name)
      || toTrimmedString(item.productName)
      || `Item ${index + 1}`
    const variantName = getVariantName(product, variantId)
      || toTrimmedString(item.variantName)

    return {
      name: productName,
      detail: variantName,
      quantity,
      amount: unitPrice * quantity,
    }
  })

  const serviceLines = toArray(order.services).map((service, index) => ({
    name: toTrimmedString(service.name) || `Service ${index + 1}`,
    quantity: 1,
    amount: toNumber(service.price),
  }))

  return [...itemLines, ...serviceLines]
}

// The real fyll artwork (assets/fyll-ink.png), served by the web app.
const EMAIL_ASSETS_BASE = `${(SUPABASE_URL || '').replace(/\/+$/, '')}/functions/v1/fyll-email-assets`
const FYLL_LOGO_URL = `${EMAIL_ASSETS_BASE}/fyll-ink.png`
const CHECK_ICON_URL = `${EMAIL_ASSETS_BASE}/check.png`
const HELP_URL = 'https://fyll.app/support'
const PRIVACY_URL = 'https://fyll.app/privacy'

// Every payment email shares one layout (payment-email.ts); this only picks the words for each.
const buildEmailContent = ({
  type,
  customerName,
  businessName,
  businessLogoUrl,
  checkoutCode,
  amount,
  billNote,
  checkoutUrl,
  submittedAt,
  confirmedAt,
  orderNumber,
  trackingUrl,
  order,
  orderLines,
  fyllPay = false,
  payNumber,
}: {
  type: NonNullable<SocialCheckoutEmailPayload['type']>
  customerName: string
  businessName: string
  businessLogoUrl?: string
  checkoutCode: string
  amount: number
  billNote: string
  checkoutUrl: string
  submittedAt?: string
  confirmedAt?: string
  orderNumber?: string
  trackingUrl?: string
  order?: Record<string, unknown> | null
  orderLines?: OrderEmailLine[]
  /** A Fyll Pay link or Shop QR payment: paid at a counter or in a DM, so no order to track and no next steps. */
  fyllPay?: boolean
  /** The day's payment number the customer was shown (#004), from the fyll_pay_numbers trigger. */
  payNumber?: number
}) => {
  const firstName = getFirstName(customerName)
  // Fyll Pay payments use the receipt page's number (pay.fyll.app/r shows FR-<code>), so the two match.
  const paymentLabel = fyllPay ? `FR-${checkoutCode}` : `SC-${checkoutCode}`
  const amountLabel = formatCurrency(amount)
  const bill = splitBillNote(billNote === 'No bill details provided.' ? '' : billNote)
  const billLines = bill.lines.length > 0 ? bill.lines : [{ name: 'Payment', amount }]
  const shared = {
    brandName: businessName,
    brandLogoUrl: businessLogoUrl,
    fyllLogoUrl: FYLL_LOGO_URL,
    checkIconUrl: CHECK_ICON_URL,
    helpUrl: HELP_URL,
    privacyUrl: PRIVACY_URL,
    footerNote: `Questions? Reply to this email to reach ${businessName}.`,
    formatMoney: formatCurrency,
  }
  const dated = (value?: string) => formatEmailDate(value || new Date().toISOString())
  // Once paid, a Fyll Pay payment's reference is its receipt number.
  const refLabel = fyllPay && type === 'payment_confirmed' ? 'Receipt no.' : 'Reference'
  const payNo = payNumber && payNumber > 0 ? `#${String(payNumber).padStart(3, '0')}` : ''
  const metaRows = [...(payNo ? [{ label: 'Payment number', value: payNo }] : []), { label: refLabel, value: paymentLabel }]

  if (type === 'payment_submitted') {
    return {
      subject: `Payment proof received: ${amountLabel}`,
      html: renderPaymentEmail({
        ...shared,
        title: `Payment proof received: ${amountLabel}`,
        preheader: `${businessName} is checking your transfer. We'll email you once it's confirmed.`,
        pill: { tone: 'review', label: 'Awaiting verification' },
        headline: "We've got your payment proof.",
        intro: `Hi ${firstName}, ${businessName} is checking your transfer. We'll email you as soon as it's confirmed.`,
        amountLabel: 'Amount sent',
        amountValue: amountLabel,
        amountMeta: `${dated(submittedAt)} · Bank transfer`,
        primary: { label: 'Track your payment', url: checkoutUrl },
        linesHeading: "What you're paying for",
        lines: billLines,
        meta: metaRows,
        note: bill.note,
        stepsHeading: 'What happens next',
        steps: fyllPay ? [] : [
          { label: 'Proof sent', state: 'done' },
          { label: `${businessName} checks your payment`, state: 'now' },
          { label: 'Your order is created and you get a tracking link', state: 'todo' },
        ],
      }),
      text: [
        `Hi ${firstName},`,
        '',
        `We've got your payment proof for ${amountLabel}.`,
        `${businessName} is checking your transfer. We'll email you once it's confirmed.`,
        '',
        ...(payNo ? [`Payment number: ${payNo}`] : []),
        `${refLabel}: ${paymentLabel}`,
        `Track your payment: ${checkoutUrl}`,
      ].join('\n'),
    }
  }

  if (type === 'payment_confirmed') {
    const receiptUrl = `${RECEIPT_BASE_URL}/${encodeURIComponent(checkoutCode)}`
    return {
      subject: fyllPay ? `Your receipt from ${businessName}: ${amountLabel}` : `Payment confirmed: ${amountLabel}`,
      html: renderPaymentEmail({
        ...shared,
        title: fyllPay ? `Your receipt from ${businessName}` : `Payment confirmed: ${amountLabel}`,
        preheader: fyllPay ? `${amountLabel} paid to ${businessName}. Thank you!` : `${businessName} has received your money. Thank you!`,
        pill: { tone: 'paid', label: 'Paid' },
        headline: fyllPay ? `Receipt from ${businessName}` : 'Payment confirmed. Thank you!',
        intro: fyllPay
          ? `Hi ${firstName}, thank you! ${businessName} has received your payment. Keep this email as your receipt.`
          : `Hi ${firstName}, ${businessName} has received your money and will get your order ready.`,
        amountLabel: 'Amount paid',
        amountValue: amountLabel,
        amountMeta: fyllPay ? '' : `${dated(confirmedAt)} · Bank transfer`,
        primary: fyllPay ? { label: 'View receipt', url: receiptUrl } : { label: 'Track your order', url: checkoutUrl },
        secondary: fyllPay ? undefined : { label: 'View receipt', url: receiptUrl },
        linesHeading: 'What you paid for',
        lines: billLines,
        totals: fyllPay ? [{ label: 'Total paid', value: amountLabel, strong: true }] : undefined,
        meta: fyllPay
          ? [{ label: 'Paid on', value: dated(confirmedAt) }, { label: 'Paid by', value: 'Bank transfer' }, ...metaRows]
          : metaRows,
        note: bill.note,
        stepsHeading: 'What happens next',
        steps: fyllPay ? [] : [
          { label: 'Payment confirmed', state: 'done' },
          { label: `${businessName} gets your order ready`, state: 'now' },
          { label: 'Delivered to you', state: 'todo' },
        ],
      }),
      text: [
        `Hi ${firstName},`,
        '',
        `Your payment of ${amountLabel} is confirmed. Thank you!`,
        ...(fyllPay ? [] : [`${businessName} will get your order ready.`]),
        '',
        ...(payNo ? [`Payment number: ${payNo}`] : []),
        `${refLabel}: ${paymentLabel}`,
        ...(fyllPay ? [] : [`Track your order: ${checkoutUrl}`]),
        `Receipt: ${receiptUrl}`,
      ].join('\n'),
    }
  }

  if (type === 'payment_rejected') {
    return {
      subject: `We couldn't find your payment: ${amountLabel}`,
      html: renderPaymentEmail({
        ...shared,
        title: `We couldn't find your payment: ${amountLabel}`,
        preheader: `${businessName} hasn't seen this transfer yet. Here's what to do.`,
        pill: { tone: 'missing', label: 'Not received yet' },
        headline: "We couldn't find your payment.",
        intro: `Hi ${firstName}, ${businessName} hasn't seen this transfer in their account yet. It can take a little while, or the details may not match.`,
        amountLabel: 'Amount expected',
        amountValue: amountLabel,
        amountMeta: `Reference ${paymentLabel}`,
        primary: { label: 'Check and send again', url: checkoutUrl },
        stepsHeading: 'What to do',
        steps: [
          { label: 'Check the transfer left your bank', state: 'now' },
          { label: 'Send a clear screenshot of the receipt', state: 'todo' },
          { label: 'Still stuck? Reply to this email', state: 'todo' },
        ],
      }),
      text: [
        `Hi ${firstName},`,
        '',
        `${businessName} couldn't find your payment of ${amountLabel} yet.`,
        'Check the transfer left your bank, then send a clear screenshot of the receipt. Still stuck? Reply to this email.',
        '',
        `${refLabel}: ${paymentLabel}`,
        `Payment link: ${checkoutUrl}`,
      ].join('\n'),
    }
  }

  const lines = orderLines && orderLines.length > 0 ? orderLines : billLines
  const subtotal = lines.reduce((sum, line) => sum + line.amount, 0)
  const deliveryFee = toNumber(order?.deliveryFee)
  const additionalCharges = toNumber(order?.additionalCharges)
  const discountAmount = toNumber(order?.discountAmount)
  const totalAmount = toNumber(order?.totalAmount) || amount
  const totals = [
    ...(deliveryFee > 0 || additionalCharges > 0 || discountAmount > 0 ? [{ label: 'Subtotal', value: formatCurrency(subtotal) }] : []),
    ...(deliveryFee > 0 ? [{ label: 'Delivery', value: formatCurrency(deliveryFee) }] : []),
    ...(additionalCharges > 0 ? [{ label: toTrimmedString(order?.additionalChargesNote) || 'Add-ons', value: formatCurrency(additionalCharges) }] : []),
    ...(discountAmount > 0 ? [{ label: 'Discount', value: `-${formatCurrency(discountAmount)}` }] : []),
    { label: 'Total', value: formatCurrency(totalAmount), strong: true },
  ]
  const orderRef = orderNumber || paymentLabel
  const orderUrl = trackingUrl || checkoutUrl
  return {
    subject: `Your order is in: ${orderRef}`,
    html: renderPaymentEmail({
      ...shared,
      title: `Your order is in: ${orderRef}`,
      preheader: `${businessName} has created your order. Track every step with your link.`,
      pill: { tone: 'paid', label: 'Order created' },
      headline: 'Your order is in.',
      intro: `Hi ${firstName}, ${businessName} has created your order. Follow every step from your tracking link.`,
      amountLabel: 'Order total',
      amountValue: formatCurrency(totalAmount),
      amountMeta: `Order ${orderRef}`,
      primary: { label: 'Track your order', url: orderUrl },
      linesHeading: 'Your order',
      lines,
      totals,
      meta: [{ label: 'Payment reference', value: paymentLabel }],
      stepsHeading: 'What happens next',
      steps: [
        { label: 'Paid and order created', state: 'done' },
        { label: `${businessName} gets it ready`, state: 'now' },
        { label: 'Delivered to you', state: 'todo' },
      ],
    }),
    text: [
      `Hi ${firstName},`,
      '',
      `${businessName} has created your order.`,
      `Order: ${orderRef}`,
      `Payment reference: ${paymentLabel}`,
      '',
      ...lines.map((line) => `- ${line.name}${line.detail ? ` (${line.detail})` : ''}${line.quantity && line.quantity > 1 ? ` x${line.quantity}` : ''}: ${formatCurrency(line.amount)}`),
      `Total: ${formatCurrency(totalAmount)}`,
      '',
      `Track your order: ${orderUrl}`,
    ].join('\n'),
  }
}

const sendEmail = async ({
  toEmail,
  subject,
  html,
  text,
  fromName,
}: {
  toEmail: string
  subject: string
  html: string
  text: string
  fromName: string
}) => {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: `${fromName} <${RESEND_FROM_EMAIL}>`,
      to: [toEmail],
      subject,
      html,
      text,
    }),
  })

  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    throw new Error(`Resend failed: ${JSON.stringify(payload)}`)
  }
}

const sendOneSignalNotificationForApp = async ({
  recipients,
  heading,
  content,
  data,
  collapseId,
  origin,
  appId,
  restApiKey,
}: {
  recipients: string[]
  heading: string
  content: string
  data: Record<string, unknown>
  collapseId?: string
  origin: string
  appId: string
  restApiKey: string
}) => {
  if (recipients.length === 0) {
    return {
      origin,
      mode: 'skipped',
      reason: 'no-recipients',
      deliveredCount: 0,
    }
  }

  const isV2Key = restApiKey.startsWith('os_v2_')
  const authHeader = isV2Key
    ? `Key ${restApiKey}`
    : `Basic ${restApiKey}`

  const response = await fetch('https://api.onesignal.com/notifications', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': authHeader,
      'Idempotency-Key': `social-checkout-payment:${appId}:${String(data.checkoutCode ?? '')}:${recipients.slice().sort().join(',')}`,
    },
    body: JSON.stringify({
      app_id: appId,
      headings: { en: heading },
      contents: { en: content },
      data,
      ...(collapseId ? { collapse_id: collapseId } : {}),
      include_aliases: { external_id: recipients },
      target_channel: 'push',
    }),
  })

  const result = await response.json().catch(() => ({}))
  if (response.ok) {
    const deliveredCount = typeof (result as { recipients?: unknown }).recipients === 'number'
      ? ((result as { recipients?: number }).recipients ?? recipients.length)
      : recipients.length
    return { origin, mode: 'pushed', deliveredCount, result }
  }

  console.warn(`Social checkout OneSignal notification failed for ${origin}:`, result)
  return { origin, mode: 'failed', deliveredCount: 0, result }
}

const sendOneSignalNotification = async (args: {
  recipients: string[]
  heading: string
  content: string
  data: Record<string, unknown>
  collapseId?: string
}) => {
  if (args.recipients.length === 0 || MAIN_ONESIGNAL_CONFIGS.length === 0) {
    return {
      mode: 'skipped',
      reason: args.recipients.length === 0 ? 'no-recipients' : 'missing-onesignal-config',
      deliveredCount: 0,
      deliveries: [],
    }
  }

  const deliveries = await Promise.all(MAIN_ONESIGNAL_CONFIGS.map((config) => (
    sendOneSignalNotificationForApp({ ...args, ...config })
  )))
  const deliveredCount = deliveries.reduce((total, delivery) => total + delivery.deliveredCount, 0)

  return {
    mode: deliveries.some((delivery) => delivery.mode === 'pushed') ? 'pushed' : 'failed',
    deliveredCount,
    deliveries,
  }
}

const listBusinessNotificationRecipientIds = async (
  admin: ReturnType<typeof getAdminClient>,
  businessId: string,
) => {
  const aliases = getBusinessIdAliases(businessId)
  if (aliases.length === 0) return []

  const normalizedBusinessId = compactBusinessId(businessId)
  const recipientIds = new Set<string>()

  const { data: profiles, error: profilesError } = await admin
    .from('profiles')
    .select('id,business_id')
    .in('business_id', aliases)

  if (profilesError) throw profilesError

  ;(profiles ?? []).forEach((row: { id?: string | null; business_id?: string | null }) => {
    if (compactBusinessId(row.business_id) !== normalizedBusinessId) return
    const userId = toTrimmedString(row.id)
    if (userId) recipientIds.add(userId)
  })

  const { data: teamMembers, error: teamMembersError } = await admin
    .from('team_members')
    .select('user_id,business_id')
    .in('business_id', aliases)

  if (teamMembersError) throw teamMembersError

  ;(teamMembers ?? []).forEach((row: { user_id?: string | null; business_id?: string | null }) => {
    if (compactBusinessId(row.business_id) !== normalizedBusinessId) return
    const userId = toTrimmedString(row.user_id)
    if (userId) recipientIds.add(userId)
  })

  return Array.from(recipientIds)
}

const notifyTeamPaymentSubmitted = async ({
  admin,
  businessId,
  checkoutCode,
  customerName,
  amountLabel,
}: {
  admin: ReturnType<typeof getAdminClient>
  businessId: string
  checkoutCode: string
  customerName: string
  amountLabel: string
}) => {
  const recipientUserIds = await listBusinessNotificationRecipientIds(admin, businessId)
  if (recipientUserIds.length === 0) {
    return { skipped: true, reason: 'no-recipients' }
  }

  const customerLabel = customerName || 'A customer'
  const paymentReference = `SC-${checkoutCode}`
  const notificationPayload = {
    type: 'social_checkout_payment_submitted',
    entityType: 'payment',
    entityId: checkoutCode,
    checkoutCode,
    paymentReference,
    customerName: customerLabel,
    amount: amountLabel,
    body: `${customerLabel} submitted proof for ${paymentReference} (${amountLabel}).`,
  }

  const { error } = await admin
    .from('collaboration_notifications')
    .insert(recipientUserIds.map((recipientUserId) => ({
      business_id: businessId,
      user_id: recipientUserId,
      actor_user_id: null,
      event_type: 'reply',
      payload: notificationPayload,
    })))

  if (error) throw error

  const push = await sendOneSignalNotification({
    recipients: recipientUserIds,
    heading: 'Payment proof submitted',
    content: `${customerLabel} paid ${amountLabel}. Review ${paymentReference}.`,
    data: notificationPayload,
    collapseId: `social-checkout-payment:${checkoutCode}`,
  })

  return { notified: recipientUserIds.length, push }
}

const getBusiness = async (admin: ReturnType<typeof getAdminClient>, businessId: string) => {
  const { data, error } = await admin
    .from('businesses')
    .select('id, name, data')
    .eq('id', businessId)
    .maybeSingle()

  if (error) throw error
  return data as DataRow | null
}

const getCheckout = async (admin: ReturnType<typeof getAdminClient>, businessId: string, checkoutCode: string) => {
  const { data, error } = await admin
    .from('social_checkouts')
    .select('id, business_id, data')
    .eq('business_id', businessId)
    .eq('id', checkoutCode)
    .maybeSingle()

  if (error) throw error
  return data as DataRow | null
}

const getOrder = async (admin: ReturnType<typeof getAdminClient>, businessId: string, orderId: string) => {
  const { data, error } = await admin
    .from('orders')
    .select('id, business_id, data')
    .eq('business_id', businessId)
    .eq('id', orderId)
    .maybeSingle()

  if (error) throw error
  return data as DataRow | null
}

const getProducts = async (admin: ReturnType<typeof getAdminClient>, businessId: string, productIds: string[]) => {
  const ids = Array.from(new Set(productIds.map((id) => id.trim()).filter(Boolean)))
  if (ids.length === 0) return new Map<string, Record<string, unknown>>()

  const { data, error } = await admin
    .from('products')
    .select('id, business_id, data')
    .eq('business_id', businessId)
    .in('id', ids)

  if (error) throw error

  return new Map(
    ((data ?? []) as DataRow[])
      .filter((row) => row.data)
      .map((row) => [row.id, row.data as Record<string, unknown>])
  )
}

const updateCheckoutData = async (
  admin: ReturnType<typeof getAdminClient>,
  row: DataRow,
  nextData: Record<string, unknown>,
) => {
  const { error } = await admin
    .from('social_checkouts')
    .update({
      data: nextData,
      updated_at: new Date().toISOString(),
    })
    .eq('id', row.id)
    .eq('business_id', row.business_id)

  if (error) throw error
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (req.method !== 'POST') {
    return jsonResponse(405, { error: 'Method not allowed.' })
  }

  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !RESEND_API_KEY || !RESEND_FROM_EMAIL || !APP_BASE_URL) {
    return jsonResponse(500, { error: 'Email service is not configured.' })
  }

  try {
    const payload = await req.json().catch(() => null) as SocialCheckoutEmailPayload | null
    const type = payload?.type
    const businessId = toTrimmedString(payload?.businessId)
    const checkoutCode = toTrimmedString(payload?.checkoutCode).toUpperCase()

    if (!type || !businessId || !checkoutCode) {
      return jsonResponse(400, { error: 'Missing type, businessId, or checkoutCode.' })
    }

    const admin = getAdminClient()
    const checkoutRow = await getCheckout(admin, businessId, checkoutCode)
    if (!checkoutRow?.data) return jsonResponse(404, { error: 'Payment link not found.' })

    let checkout = checkoutRow.data

    // Tell the seller's team first: email is optional on bills, so this must not wait on it.
    // Once per bill (an older bill whose email already went out was notified then).
    let teamNotification: unknown = null
    if (
      type === 'payment_submitted'
      && !toTrimmedString(checkout.paymentSubmittedTeamNotifiedAt)
      && !toTrimmedString(checkout.paymentSubmittedEmailSentAt)
    ) {
      try {
        teamNotification = await notifyTeamPaymentSubmitted({
          admin,
          businessId,
          checkoutCode,
          customerName: toTrimmedString(checkout.customerName),
          amountLabel: formatCurrency(Number(checkout.amount) || 0),
        })
        const notifiedAt = new Date().toISOString()
        checkout = { ...checkout, paymentSubmittedTeamNotifiedAt: notifiedAt }
        await updateCheckoutData(admin, checkoutRow, checkout)
      } catch (notificationError) {
        console.warn(
          'Social checkout team notification failed:',
          notificationError instanceof Error ? notificationError.message : String(notificationError),
        )
      }
    }

    const customerEmail = toTrimmedString(checkout.customerEmail).toLowerCase()
    if (!customerEmail || !customerEmail.includes('@')) {
      return jsonResponse(200, { skipped: true, reason: 'missing-customer-email', teamNotification })
    }

    const businessRow = await getBusiness(admin, businessId)
    const businessData = businessRow?.data ?? {}
    const businessName = normalizeBusinessName(
      toTrimmedString(businessData.businessName)
      || toTrimmedString(businessRow?.name)
      || 'Fyll'
    )
    const businessLogoUrl = normalizeEmailImageUrl(businessData.businessLogo)
    const businessSlug = toTrimmedString(businessData.businessSlug)
      || toTrimmedString(businessData.slug)
      || normalizeSlug(businessName)

    let order: Record<string, unknown> | null = null
    let orderLines: OrderEmailLine[] = []
    let resolvedOrderId = ''
    if (type === 'order_created') {
      const orderId = toTrimmedString(payload?.orderId) || toTrimmedString(checkout.convertedOrderId)
      if (orderId) {
        resolvedOrderId = orderId
        const orderRow = await getOrder(admin, businessId, orderId)
        order = orderRow?.data ?? null
      }
      const productIds = toArray(order?.items).map((item) => toTrimmedString(item.productId)).filter(Boolean)
      const productsById = await getProducts(admin, businessId, productIds)
      orderLines = buildOrderEmailLines({ order, productsById })
    }

    const sentKey = type === 'payment_submitted'
      ? 'paymentSubmittedEmailSentAt'
      : type === 'payment_confirmed'
        ? 'paymentConfirmedEmailSentAt'
        : type === 'payment_rejected'
          ? 'paymentRejectedEmailSentAt'
          : 'orderCreatedEmailSentAt'

    if (toTrimmedString(checkout[sentKey])) {
      if (type !== 'order_created') {
        return jsonResponse(200, { skipped: true, reason: 'already-sent' })
      }

      const previousEmailOrderId = toTrimmedString(checkout.orderCreatedEmailOrderId)
      if (!resolvedOrderId || (previousEmailOrderId && previousEmailOrderId === resolvedOrderId)) {
        return jsonResponse(200, { skipped: true, reason: 'already-sent' })
      }
    }

    const orderNumber = toTrimmedString(order?.orderNumber)
    const orderTrackingCode = toTrimmedString(order?.customerTrackingCode)
      || toTrimmedString(order?.websiteOrderReference)
      || orderNumber
    const trackingUrl = type === 'order_created' && orderTrackingCode
      ? buildTrackingUrl({ code: orderTrackingCode, email: customerEmail, businessSlug })
      : ''
    const checkoutUrl = buildCheckoutUrl({ code: checkoutCode, businessSlug })
    const socialTrackingUrl = buildTrackingUrl({ code: checkoutCode, email: customerEmail, businessSlug })
    const emailContent = buildEmailContent({
      type,
      customerName: toTrimmedString(checkout.customerName) || toTrimmedString(order?.customerName) || 'there',
      businessName,
      businessLogoUrl,
      checkoutCode,
      amount: Number(checkout.amount) || Number(order?.totalAmount) || 0,
      billNote: toTrimmedString(checkout.billNote) || 'No bill details provided.',
      checkoutUrl: type === 'payment_confirmed' || type === 'payment_submitted' ? socialTrackingUrl : checkoutUrl,
      submittedAt: toTrimmedString(checkout.submittedAt) || toTrimmedString(checkout.updatedAt),
      confirmedAt: toTrimmedString(checkout.reviewedAt) || toTrimmedString(checkout.updatedAt),
      orderNumber,
      trackingUrl,
      order,
      orderLines,
      fyllPay: toTrimmedString(checkout.createdVia) === 'fyll_pay' || toTrimmedString(checkout.source) === 'fyll_pay_qr',
      payNumber: Number(checkout.fyllPayNumber) || undefined,
    })

    await sendEmail({
      toEmail: customerEmail,
      fromName: buildSenderName(businessName),
      ...emailContent,
    })

    const nowIso = new Date().toISOString()
    await updateCheckoutData(admin, checkoutRow, {
      ...checkout,
      [sentKey]: nowIso,
      ...(type === 'order_created' && resolvedOrderId ? { orderCreatedEmailOrderId: resolvedOrderId } : {}),
      updatedAt: nowIso,
    })

    return jsonResponse(200, { ok: true, teamNotification })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    console.error('Social checkout email failed:', message)
    return jsonResponse(500, { error: message })
  }
})
