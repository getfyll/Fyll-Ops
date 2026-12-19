# Business console announcement email (not sent)

Ready-to-use email pointing existing owners to business.fyll.app. **Nothing has been sent.** The founder decided on 19 Dec 2026 to keep it for later.

- **Template:** `business-console-announcement.html`. The name "Aisha" and the business "Vogue by segilola" are sample values: replace them with each recipient's first name and business name.
- **Subject:** Manage all your Fyll businesses in one place
- **Send through:** Resend (what Ops uses), not Brevo.
- **Who:** one admin email per business without an active `account_business_links` row, where `businesses.data.consoleEmailSentAt` is empty. Record `consoleEmailSentAt` after each send so nobody gets it twice.
- **Always skip:**
  - Fyll Demo Store (App Review account)
  - the founder's own test businesses: Glow by Amaka, Get Fyll Test, Fyll Services Demo
  - fake or example.com addresses
- **Before sending:** do a practice run that lists recipients and sends nothing, have the founder mark businesses to skip, then send one test copy to the founder.
