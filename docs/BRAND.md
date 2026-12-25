# RSHUB brand system

**Name:** RSHUB  **Tagline:** *Har Zaroorat, Ek Hi Hub!* ("Every need, one hub")
**Products:** RSHUB (website) · RSHUB Shopping (Android and iOS) · RSHUB Admin · RSHUB Seller

## Logo

The mark is a shopping bag carrying a **hub**: an orange node linked to three blue points. It
expresses "everything you need, connected in one place". The bag sits on a rounded Royal Blue tile
with a subtle gradient. In the wordmark, **RS** is set in Dark Navy (white on dark backgrounds) and
**HUB** in Vibrant Orange, in Plus Jakarta Sans ExtraBold.

| Asset | Location |
|---|---|
| React component | `apps/web/src/components/brand/logo.tsx` (`Logo`, `LogoMark`; `surface="Admin" \| "Seller"`) |
| Mark (SVG / 512 px PNG) | `apps/web/public/brand/rshub-mark.svg`, `rshub-mark-512.png` |
| Horizontal logo (SVG) | `apps/web/public/brand/rshub-logo.svg` |
| Favicon / Apple icon / OG image | `apps/web/src/app/icon.svg`, `apple-icon.png`, `opengraph-image.png` |

Keep clear space equal to the height of the orange node on every side. Never recolour the mark,
stretch it, or put it on busy photography without a solid backing.

## Colour

| Token | Hex | Use |
|---|---|---|
| Royal Blue `brand-600` | `#1E4DD8` | Navigation, links, focus rings, secondary buttons, charts |
| Vibrant Orange `accent-500` | `#FF7A1A` | Primary commerce CTAs (Add to cart, Buy now, Place order), deal badges |
| Dark Navy `navy-900` | `#0A1633` | Headings, body text, header and footer surfaces |
| White | `#FFFFFF` | Primary surface |
| Success / Warning / Danger | `#12A150` / `#F5A524` / `#E5484D` | Status only |

Full 50–900 scales are in `apps/web/src/app/globals.css`. The source of truth is
`packages/shared/src/brand.ts`, which mobile and email templates also use.

## Typography

- **Plus Jakarta Sans** (600–800) for headings and the wordmark, with tight tracking (−0.015em).
- **Inter** for UI and body text.
- Scale: page title 30/36 px ExtraBold, section title 20–24 px ExtraBold, body 14–16 px, captions
  12 px.

## Voice

Warm, clear and trustworthy. Use Indian English with ₹ and Indian digit grouping (₹1,49,999). Speak
plainly about prices and policies, with no dark patterns: no fake urgency, no pre-ticked boxes, no
hidden charges.
