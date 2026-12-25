# RSHUB — Indian legal, consumer-protection, privacy and tax compliance notes

> **Important:** This document records how the software supports compliance. It is **not legal or tax
> advice**. Every item marked **⚠ REVIEW** must be confirmed by a qualified Indian lawyer and a
> Chartered Accountant before launch. Rates and rules change; all tax rates in RSHUB are runtime
> settings (Admin → Settings), not code constants.

## 1. Consumer Protection (E-Commerce) Rules, 2020

| Requirement (summary) | How RSHUB supports it | Status |
|---|---|---|
| Display the e-commerce entity's legal name, address, contact details and grievance officer | `platform.legalEntity` and `platform.grievanceOfficer` settings; shown in the footer and on the `/grievance` page | ⚠ REVIEW: enter the real details |
| Grievance officer acknowledges complaints within 48 h and resolves within 1 month | Support tickets (`/support`) carry timestamps and statuses; the admin ticket queue | ⚠ REVIEW: define the operational SLA process |
| Show seller details (name, address, ratings) to buyers | The product page shows the seller block and the public store page | ⚠ REVIEW: confirm the seller address display requirements |
| Country of origin for imported goods | `Product.countryOfOrigin` is required and displayed | Implemented |
| Total price including all taxes; break-up of other charges | MRP and price are tax-inclusive ("inclusive of all taxes"); shipping and COD fees are itemised at checkout | Implemented |
| Return, refund, exchange, warranty and cancellation policies displayed | Per-product return window and warranty; policy pages | ⚠ REVIEW: the policy wording |
| No manipulation of prices or fake reviews | Reviews require a verified purchase (a delivered order item) and are moderated; prices come from the server only | Implemented |
| No cancellation charges unless equally borne by the seller | No cancellation fees are implemented | Implemented |
| Explicit consent for purchases (no pre-ticked boxes) | Checkout requires an explicit "Place order"; marketing opt-in is unchecked by default | Implemented |

## 2. Digital Personal Data Protection Act, 2023 (DPDP)

- **Notice and consent:** registration requires accepting the Terms and Privacy Policy. Marketing
  is a separate, default-off opt-in (`User.marketingOptIn`). **⚠ REVIEW:** the consent notice must
  be available in English and, on request, in Eighth Schedule languages.
- **Purpose limitation and personalisation:** recommendations use browsing data only when
  `personalizationEnabled = true`. Users can switch it off (this deletes their view history) and can
  clear their history at any time (`/account/privacy`).
- **Rights of the data principal:**
  - Access: `GET /me/data-export` provides a machine-readable JSON export.
  - Correction: profile and address editing.
  - Erasure: `POST /me/data-requests {type: DELETE}` goes to admin review, which **anonymises** the
    account and keeps orders and invoices that must be retained by law (GST and income-tax record
    keeping, typically 6+ years — ⚠ REVIEW: the exact retention schedule).
  - Grievance redressal: the grievance officer.
- **Security safeguards:**
  - Passwords are hashed with argon2id.
  - Session tokens are stored only as SHA-256 hashes.
  - PAN and bank account numbers are encrypted (AES-256-GCM) and masked in the UI; revealing them is
    permission-gated and audit-logged.
  - KYC documents are kept in private storage behind short-lived signed URLs.
  - The audit trail records every admin and seller change.
- **Breach notification:** the Board and affected users must be notified. **⚠ REVIEW:** set up an
  incident response runbook (Sentry alerts provide detection signals only).
- **Data processors:** Razorpay, MSG91, the SMTP provider, Firebase, S3/R2, Shiprocket and Anthropic
  each process some personal data. **⚠ REVIEW:** execute data processing agreements and check
  cross-border transfer rules. AI prompts can include order details for the support assistant;
  disclose this in the privacy policy.

## 3. GST

- **Tax-inclusive pricing:** GST is backed out per line as taxable = gross × 10000 / (10000 + rate).
  Intra-state supplies (seller pickup state = delivery state) split into CGST + SGST; inter-state
  supplies use IGST (`packages/shared/src/pricing.ts`, fully unit-tested).
- **HSN codes and rates** are stored per product, with category defaults (`DEFAULT_CATEGORY_TREE`)
  reflecting the Sept 2025 rationalisation into the 5% and 18% slabs.
  - **⚠ REVIEW:** every default rate, especially price-dependent slabs (for example apparel and
    footwear above ₹2,500) and items under 40% or nil rates.
- **Tax invoices:** each seller shipment gets a GST tax invoice with an invoice number of at most 16
  characters that is unique per seller per financial year, plus HSN, taxable value and the tax
  split, place of supply, and amount in words.
  - **⚠ REVIEW:** e-invoicing (IRN/QR) applies to sellers above the turnover threshold; it is not
    implemented and requires GSP/IRP integration.
- **Platform-funded coupons:** these reduce the taxable value on the invoice. **⚠ REVIEW:** the
  treatment of platform-funded versus seller-funded discounts.
- **Shipping and COD fees** are charged by the platform. **⚠ REVIEW:** their GST treatment and
  invoicing (the platform's own invoice to the customer).
- **TCS under Section 52 of the CGST Act:** the e-commerce operator collects TCS on net taxable
  supplies. The rate is setting `tax.tcsRateBps` (default 50 bps = 0.5%). **⚠ REVIEW:** the current
  rate, GSTR-8 filing, and reconciliation with sellers.
- **GST on commission:** the platform's commission and fees attract GST (`tax.commissionGstRateBps`,
  default 18%). The platform must issue tax invoices to sellers for its services. **⚠ REVIEW**
  (not implemented as a separate document).

## 4. Income tax: Section 194-O TDS

- The e-commerce operator deducts TDS on the gross amount of sales facilitated. The rate is setting
  `tax.tdsRateBps` (default 10 bps = 0.1%). **⚠ REVIEW:** the current rate, the base amount, PAN
  inoperative or higher-rate cases, quarterly returns and Form 16A issuance.

## 5. Payments (RBI)

- RSHUB uses Razorpay (an RBI-authorised Payment Aggregator) for UPI, cards, net banking and wallets.
- Card data never touches RSHUB servers. Checkout.js runs in Razorpay's iframe, and RSHUB stores only
  Razorpay order, payment and refund ids, so the PCI DSS scope is minimised.
- Payment success is accepted only after server-side signature verification plus a Razorpay API
  check of amount and status, or a signed webhook.
- **⚠ REVIEW:** the nodal and escrow settlement arrangement for marketplace seller payouts. RSHUB
  computes payouts and records UTRs; the actual transfer (for example via RazorpayX or Route) is not
  automated.

## 6. Other

- **Legal Metrology (Packaged Commodities) Rules:** product pages show MRP, net price, country of
  origin and manufacturer or packer details (`manufacturerDetails`). **⚠ REVIEW:** mandatory
  declarations per category (net quantity, best-before date for grocery, and so on).
- **SMS OTP (TRAI TCCCPR):** OTP SMS requires DLT entity, header and template registration.
  `MSG91_OTP_TEMPLATE_ID` must be a DLT-approved template.
- **Information Technology Act (intermediary due diligence):** publish terms, a privacy policy and
  grievance details, and act on unlawful content (review moderation and product moderation exist).
  **⚠ REVIEW**.
- **Seller KYC:** PAN is mandatory and GSTIN is optional, but GST registration is generally
  **mandatory** for e-commerce sellers, with limited exemptions for small service and goods
  suppliers. **⚠ REVIEW:** whether to require GSTIN for every category.
