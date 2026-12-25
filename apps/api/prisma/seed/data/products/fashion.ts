import type { SeedProduct } from '../types.js';
import { APPAREL_SIZES, APPAREL_STOCK, colourSizeVariants, colourVariants, paragraphs, rs, SHOE_SIZES, SHOE_STOCK, single, sizeVariants, specs } from './helpers.js';

const URBAN_LOOM_MFR = 'Urban Loom Apparel Pvt. Ltd., Avinashi Road, Tiruppur, Tamil Nadu 641603 (fictional demo manufacturer)';
const SAANJH_MFR = 'Saanjh Crafts, Kutch Artisan Cluster, Bhuj, Gujarat 370001 (fictional demo manufacturer)';
const PEBBLE_MFR = 'Little Pebble Kidswear LLP, Focal Point, Ludhiana, Punjab 141010 (fictional demo manufacturer)';
const STRYDO_MFR = 'Strydo Sports India Pvt. Ltd., Sikandra Industrial Area, Agra, Uttar Pradesh 282007 (fictional demo manufacturer)';
const NORTHWIND_MFR = 'Northwind Leather Works, Ambur Leather Cluster, Ambur, Tamil Nadu 635802 (fictional demo manufacturer)';
const TEMPORA_MFR = 'Tempora Timepieces Pvt. Ltd., Hosur Industrial Complex, Hosur, Tamil Nadu 635126 (fictional demo manufacturer)';
const TRAILMATE_MFR = 'Trailmate Gear Pvt. Ltd., Okhla Industrial Area Phase II, New Delhi 110020 (fictional demo manufacturer)';
const KALAKARI_MFR = 'Kalakari Jewels, Manek Chowk, Ahmedabad, Gujarat 380001 (fictional demo manufacturer)';
const VOLTIX_MFR = 'Voltix Electronics Pvt. Ltd., Plot 22, Sector 63, Noida, Uttar Pradesh 201301 (fictional demo manufacturer)';

const KIDS_SIZES = ['2-3Y', '4-5Y', '6-7Y', '8-9Y', '10-11Y'] as const;
const KIDS_STOCK = [10, 16, 18, 12, 7] as const;
const APPAREL_CARE = 'Machine wash cold with similar colours, do not bleach, tumble dry low, warm iron on the reverse.';

export const FASHION_PRODUCTS: SeedProduct[] = [
  // ───────────────────────────── men ─────────────────────────────
  {
    slug: 'urban-loom-mens-cotton-crew-tee',
    title: "Urban Loom Men's 100% Cotton Crew-Neck T-Shirt, Regular Fit",
    category: 'mens-fashion',
    brand: 'urban-loom',
    seller: 'threadline',
    review: 'apparel',
    isFeatured: true,
    description: paragraphs(
      `The t-shirt you will reach for every morning. Urban Loom's crew-neck tee is knitted from 180 GSM combed,
       bio-washed cotton that feels soft from the very first wear and stays breathable through humid Indian summers. The
       regular fit sits easily on the shoulders without being boxy, and the ribbed collar is reinforced with taped seams
       so it never sags.`,
      `Pre-shrunk fabric and reactive dyes mean the size and colour stay true wash after wash. Wear it on its own with
       chinos or jeans, or layer it under a shirt or jacket.`,
      `Fabric care: ${APPAREL_CARE} Model is 6'0" and wears size M.`,
    ),
    highlights: ['100% combed cotton, 180 GSM, bio-washed', 'Regular fit with reinforced ribbed crew neck', 'Pre-shrunk, colour-fast reactive dyes', 'Taped shoulder seams for a lasting shape', 'Available in sizes S to XXL'],
    specifications: specs({
      Product: { Fabric: '100% cotton (combed, 180 GSM)', Fit: 'Regular', Neck: 'Crew neck', Sleeve: 'Half sleeve', Pattern: 'Solid' },
      Care: { Instructions: APPAREL_CARE },
      'Size Chart (chest, inches)': { S: '38', M: '40', L: '42', XL: '44', XXL: '46' },
    }),
    variants: colourSizeVariants({ sku: 'UL-MCREW', colours: [{ name: 'White', hex: '#FFFFFF', code: 'WHT' }, { name: 'Black', hex: '#111111', code: 'BLK' }], sizes: APPAREL_SIZES, pricePaise: rs(499), mrpPaise: rs(999), stock: APPAREL_STOCK, stockScale: [1.5, 1.3], weightGrams: 220 }),
    images: ['tee-white-model', 'tee-white-bearded', 'tee-black-model'],
    tags: ['t-shirt', 'cotton', 'basics', 'men'],
    searchKeywords: ['mens t shirt', 'white t shirt', 'black t shirt', 'cotton tshirt', 'round neck t shirt', 'plain tee'],
    warranty: null,
    manufacturerDetails: URBAN_LOOM_MFR,
    returnWindowDays: 10,
  },
  {
    slug: 'urban-loom-mens-slim-formal-shirt',
    title: "Urban Loom Men's Slim Fit Wrinkle-Free Formal Shirt",
    category: 'mens-fashion',
    brand: 'urban-loom',
    seller: 'threadline',
    review: 'apparel',
    description: paragraphs(
      `Look sharp from the morning meeting to evening plans. This slim-fit formal shirt is woven from a cotton-rich
       stretch poplin with a wrinkle-resistant finish, so it comes out of your bag looking freshly ironed. A semi-spread
       collar with removable stays sits neatly with or without a tie.`,
      `The tailored slim fit is shaped through the chest and waist for a clean silhouette, with a curved hem that works
       tucked or untucked. Mother-of-pearl-finish buttons and single-needle stitching add a quiet premium touch.`,
      `Fabric care: ${APPAREL_CARE}`,
    ),
    highlights: ['Cotton-rich stretch poplin, wrinkle-resistant', 'Slim fit with semi-spread collar and collar stays', 'Curved hem, wear tucked or untucked', 'Single-needle stitching, pearl-finish buttons', 'Office-ready colours: Sky Blue and White'],
    specifications: specs({
      Product: { Fabric: '97% cotton, 3% elastane poplin', Fit: 'Slim', Collar: 'Semi-spread', Sleeve: 'Full sleeve', Occasion: 'Formal / office' },
      Care: { Instructions: APPAREL_CARE },
    }),
    variants: colourSizeVariants({ sku: 'UL-MFORMAL', colours: [{ name: 'Sky Blue', hex: '#9CC3E6', code: 'SKY' }, { name: 'White', hex: '#FFFFFF', code: 'WHT' }], sizes: APPAREL_SIZES, pricePaise: rs(899), mrpPaise: rs(1799), stock: APPAREL_STOCK, stockScale: [1, 0.8], weightGrams: 300 }),
    images: ['shirt-formal-model', 'shirts-flatlay'],
    tags: ['formal shirt', 'office wear', 'slim fit'],
    searchKeywords: ['formal shirt for men', 'office shirt', 'slim fit shirt', 'sky blue shirt', 'white formal shirt', 'wrinkle free shirt'],
    warranty: null,
    manufacturerDetails: URBAN_LOOM_MFR,
    returnWindowDays: 10,
  },
  {
    slug: 'urban-loom-mens-pique-polo',
    title: "Urban Loom Men's Classic Pique Polo T-Shirt - Jet Black",
    category: 'mens-fashion',
    brand: 'urban-loom',
    seller: 'threadline',
    review: 'apparel',
    description: paragraphs(
      `A smart-casual essential that works for Friday dressing, weekend brunches and travel. The classic polo is made from
       breathable cotton pique with a textured weave that keeps air moving, and a firm knitted collar that holds its shape
       instead of curling.`,
      `A two-button placket, ribbed cuffs and side vents give it a neat, tailored finish. The subtle tonal embroidery on
       the chest keeps it understated.`,
      `Fabric care: ${APPAREL_CARE}`,
    ),
    highlights: ['Breathable cotton pique, 220 GSM', 'Firm knitted collar that does not curl', 'Two-button placket with side vents', 'Regular fit, half sleeves with ribbed cuffs', 'Tonal chest embroidery'],
    specifications: specs({ Product: { Fabric: '100% cotton pique, 220 GSM', Fit: 'Regular', Collar: 'Polo collar', Sleeve: 'Half sleeve', Colour: 'Jet Black' }, Care: { Instructions: APPAREL_CARE } }),
    variants: sizeVariants({ sku: 'UL-MPOLO', sizes: APPAREL_SIZES, colour: { name: 'Jet Black', hex: '#0F0F10', code: 'BLK' }, pricePaise: rs(649), mrpPaise: rs(1299), stock: APPAREL_STOCK, weightGrams: 260 }),
    images: ['polo-black'],
    tags: ['polo', 't-shirt', 'smart casual'],
    searchKeywords: ['polo t shirt', 'black polo', 'collar t shirt', 'mens polo'],
    warranty: null,
    manufacturerDetails: URBAN_LOOM_MFR,
    returnWindowDays: 10,
  },
  {
    slug: 'urban-loom-mens-stretch-chinos',
    title: "Urban Loom Men's Slim Tapered Stretch Chinos",
    category: 'mens-fashion',
    brand: 'urban-loom',
    seller: 'threadline',
    review: 'apparel',
    description: paragraphs(
      `Chinos that move with you. Woven from cotton twill with a touch of stretch, these slim-tapered chinos are
       comfortable enough for a full day at your desk and smart enough for dinner. The mid-rise waist sits comfortably and
       the tapered leg finishes cleanly above sneakers or loafers.`,
      `Details include a hidden coin pocket, deep front pockets that hold a phone securely, a button-through back pocket and
       a soft brushed waistband lining. Choose classic Khaki or versatile Charcoal.`,
      `Fabric care: ${APPAREL_CARE}`,
    ),
    highlights: ['98% cotton twill with 2% stretch', 'Slim tapered fit, mid-rise', 'Deep phone-friendly front pockets', 'Brushed waistband lining for comfort', 'Waist sizes 30 to 38'],
    specifications: specs({ Product: { Fabric: '98% cotton, 2% elastane twill', Fit: 'Slim tapered', Rise: 'Mid rise', Closure: 'Button and zip' }, Care: { Instructions: APPAREL_CARE } }),
    variants: colourSizeVariants({ sku: 'UL-MCHINO', colours: [{ name: 'Khaki', hex: '#C3A574', code: 'KHK' }, { name: 'Charcoal', hex: '#36454F', code: 'CHR' }], sizes: ['30', '32', '34', '36', '38'], pricePaise: rs(1199), mrpPaise: rs(2299), stock: [8, 16, 18, 10, 5], weightGrams: 450 }),
    images: ['chinos-khaki', 'trousers-dark'],
    tags: ['chinos', 'trousers', 'stretch'],
    searchKeywords: ['chinos for men', 'khaki pants', 'casual trousers', 'stretch pants', 'slim fit chinos'],
    warranty: null,
    manufacturerDetails: URBAN_LOOM_MFR,
    returnWindowDays: 10,
  },
  {
    slug: 'urban-loom-mens-biker-jacket',
    title: "Urban Loom Men's Faux Leather Biker Jacket - Black",
    category: 'mens-fashion',
    brand: 'urban-loom',
    seller: 'threadline',
    review: 'apparel',
    description: paragraphs(
      `A timeless biker silhouette in soft, cruelty-free faux leather. The asymmetric front zip, notched lapels with snap
       buttons and zipped cuffs give it an edge, while the quilted satin lining makes it comfortable over a t-shirt or a
       light sweater on winter evenings.`,
      `Three zip pockets keep your phone and wallet secure, and the belted hem lets you adjust the fit. It pairs as easily
       with dark denim as it does with chinos.`,
      `Care: wipe clean with a damp cloth; do not machine wash or iron directly.`,
    ),
    highlights: ['Soft PU faux leather, cruelty-free', 'Asymmetric zip with snap lapels', 'Quilted satin lining', 'Three secure zip pockets', 'Adjustable belted hem'],
    specifications: specs({ Product: { 'Outer Material': 'Polyurethane (faux leather)', Lining: 'Polyester satin, quilted', Fit: 'Regular', Closure: 'Zip' }, Care: { Instructions: 'Wipe with a damp cloth. Do not machine wash.' } }),
    variants: sizeVariants({ sku: 'UL-MBIKER', sizes: APPAREL_SIZES, colour: { name: 'Black', hex: '#0B0B0B', code: 'BLK' }, pricePaise: rs(2299), mrpPaise: rs(4999), stock: 0, weightGrams: 1100 }),
    images: ['jacket-leather', 'jacket-leather-model'],
    tags: ['jacket', 'biker jacket', 'winter wear'],
    searchKeywords: ['leather jacket', 'biker jacket', 'black jacket for men', 'winter jacket'],
    warranty: null,
    manufacturerDetails: URBAN_LOOM_MFR,
    returnWindowDays: 10,
  },

  // ───────────────────────────── women ─────────────────────────────
  {
    slug: 'saanjh-banarasi-art-silk-saree',
    title: "Saanjh Women's Banarasi-Style Art Silk Saree with Zari Border and Blouse Piece - Crimson",
    category: 'womens-fashion',
    brand: 'saanjh',
    seller: 'rangrez',
    review: 'ethnic',
    isFeatured: true,
    description: paragraphs(
      `Drape yourself in festive elegance. This Banarasi-style saree is woven in lustrous art silk with an intricate
       antique-gold zari border and a richly patterned pallu featuring traditional floral jaal motifs. The deep crimson
       shade glows beautifully under evening lights, making it a perfect choice for weddings, Diwali, Karva Chauth and
       family celebrations.`,
      `The saree is 5.5 metres long and comes with a 0.8-metre unstitched contrast blouse piece. The fabric is soft,
       lightweight and drapes easily with neat pleats that hold through the day. Every saree is checked by hand at our
       Ahmedabad studio before it is packed in a reusable cloth pouch.`,
      `Care: dry clean only for the first wash; store folded in a muslin cloth away from direct sunlight.`,
    ),
    highlights: ['Lustrous art silk with antique-gold zari border', 'Traditional floral jaal pallu', '5.5 m saree + 0.8 m unstitched blouse piece', 'Lightweight, easy to drape and pleat', 'Gift-ready in a reusable cloth pouch'],
    specifications: specs({ Product: { Fabric: 'Art silk with zari', 'Saree Length': '5.5 m', 'Blouse Piece': '0.8 m, unstitched', Occasion: 'Wedding, festive', Pattern: 'Woven' }, Care: { Instructions: 'Dry clean only' } }),
    variants: single('SJ-BANARASI-CRIMSON', rs(1899), rs(4499), 26, 700, { color: 'Crimson', colorHex: '#9B111E', size: 'Free Size', title: 'Crimson · Free Size' }),
    images: ['saree-red-studio', 'saree-bridal-red'],
    tags: ['saree', 'banarasi', 'wedding', 'festive', 'ethnic wear'],
    searchKeywords: ['banarasi saree', 'silk saree', 'red saree', 'wedding saree', 'saree for women', 'zari saree', 'diwali saree'],
    warranty: null,
    countryOfOrigin: 'India',
    manufacturerDetails: SAANJH_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'saanjh-chikankari-anarkali-set',
    title: "Saanjh Women's Chikankari Embroidered Anarkali Kurta with Palazzo and Dupatta",
    category: 'womens-fashion',
    brand: 'saanjh',
    seller: 'rangrez',
    review: 'ethnic',
    description: paragraphs(
      `Graceful and breezy, this three-piece Anarkali set features delicate chikankari-style embroidery across the yoke
       and flared panels. The 42-inch kurta is made from soft cotton-viscose that flows beautifully as you move, paired
       with matching palazzo trousers and a sheer chiffon dupatta with scalloped edges.`,
      `The kurta is fully lined so it is never see-through, the palazzo has a comfortable elasticated waist with a
       drawstring, and side pockets keep your phone handy at functions. Ideal for haldi and mehendi ceremonies, Eid,
       festive office days and summer weddings.`,
      `Care: gentle hand wash in cold water separately; dry in shade.`,
    ),
    highlights: ['3-piece set: kurta, palazzo and dupatta', 'Chikankari-style embroidery on soft cotton-viscose', 'Fully lined 42" Anarkali kurta with pockets', 'Elasticated palazzo with drawstring', 'Sheer chiffon dupatta with scalloped edges'],
    specifications: specs({ Product: { 'Kurta Fabric': 'Cotton-viscose blend, lined', 'Palazzo Fabric': 'Cotton-viscose', Dupatta: 'Chiffon', 'Kurta Length': '42 inch', Occasion: 'Festive, wedding functions' }, Care: { Instructions: 'Hand wash cold separately, dry in shade' } }),
    variants: sizeVariants({ sku: 'SJ-ANARKALI', sizes: APPAREL_SIZES, colour: { name: 'Ivory White', hex: '#F5F0E6', code: 'IVR' }, pricePaise: rs(2199), mrpPaise: rs(4999), stock: [6, 12, 14, 9, 4], weightGrams: 750 }),
    images: ['anarkali-white', 'kurta-green-model'],
    tags: ['kurta set', 'anarkali', 'chikankari', 'ethnic wear'],
    searchKeywords: ['anarkali kurta', 'kurta set for women', 'chikankari kurta', 'white kurta', 'kurta palazzo dupatta set'],
    warranty: null,
    countryOfOrigin: 'India',
    manufacturerDetails: SAANJH_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'urban-loom-floral-wrap-midi-dress',
    title: "Urban Loom Women's Floral Print Wrap Midi Dress",
    category: 'womens-fashion',
    brand: 'urban-loom',
    seller: 'threadline',
    review: 'apparel',
    description: paragraphs(
      `Effortless and flattering, this wrap midi dress is cut from a light, fluid viscose crepe printed with romantic
       florals. The true wrap front with a tie waist lets you adjust the fit, and the flutter sleeves and gently flared
       skirt move beautifully, whether you are at a beach holiday, a brunch or a summer wedding.`,
      `The V-neckline has a discreet inner snap to keep everything in place, and the midi length works with flat sandals
       and heels alike. Choose between Ivory Floral and Red Floral.`,
      `Fabric care: gentle machine wash cold inside out, line dry in shade.`,
    ),
    highlights: ['Fluid viscose crepe with floral print', 'True wrap front with adjustable tie waist', 'Flutter sleeves, flared midi skirt', 'Inner snap at the neckline', 'Two prints: Ivory Floral and Red Floral'],
    specifications: specs({ Product: { Fabric: '100% viscose crepe', Length: 'Midi', Neck: 'V-neck, wrap', Sleeve: 'Short flutter sleeve', Occasion: 'Casual, vacation, party' } }),
    variants: colourSizeVariants({ sku: 'UL-WWRAP', colours: [{ name: 'Ivory Floral', hex: '#F3E9DC', code: 'IVF' }, { name: 'Red Floral', hex: '#B42B2B', code: 'RDF' }], sizes: APPAREL_SIZES, pricePaise: rs(1099), mrpPaise: rs(2499), stock: [6, 12, 12, 8, 4], weightGrams: 320 }),
    images: ['dress-floral-beach', 'dress-red-floral'],
    tags: ['dress', 'midi dress', 'floral', 'wrap dress'],
    searchKeywords: ['floral dress', 'wrap dress', 'midi dress', 'summer dress', 'dress for women', 'party dress'],
    warranty: null,
    manufacturerDetails: URBAN_LOOM_MFR,
    returnWindowDays: 10,
  },
  {
    slug: 'urban-loom-flowy-maxi-dress',
    title: "Urban Loom Women's Flowy Tiered Maxi Dress",
    category: 'womens-fashion',
    brand: 'urban-loom',
    seller: 'threadline',
    review: 'apparel',
    description: paragraphs(
      `Made for slow mornings and sunset walks, this tiered maxi dress is cut from breezy cotton voile with a soft lining.
       Gathered tiers create gentle volume, while adjustable shoulder ties and a smocked back give a comfortable,
       made-for-you fit.`,
      `Throw on a denim jacket for city days or wear it with sandals on holiday. Available in a dreamy Powder Blue and a
       crisp White.`,
      `Fabric care: gentle machine wash cold, line dry in shade.`,
    ),
    highlights: ['Breezy cotton voile with soft lining', 'Gathered tiers and smocked back', 'Adjustable shoulder ties', 'Ankle-length maxi silhouette', 'Powder Blue and White'],
    specifications: specs({ Product: { Fabric: '100% cotton voile, lined', Length: 'Maxi', Neck: 'Square neck', Sleeve: 'Sleeveless with ties' } }),
    variants: colourSizeVariants({ sku: 'UL-WMAXI', colours: [{ name: 'Powder Blue', hex: '#A9C6E8', code: 'PBL' }, { name: 'White', hex: '#FFFFFF', code: 'WHT' }], sizes: APPAREL_SIZES, pricePaise: rs(1299), mrpPaise: rs(2799), stock: [5, 10, 11, 7, 3], weightGrams: 350 }),
    images: ['dress-blue-beach', 'dress-white-offshoulder'],
    tags: ['maxi dress', 'cotton', 'vacation'],
    searchKeywords: ['maxi dress', 'cotton dress', 'long dress', 'beach dress', 'white dress', 'blue dress'],
    warranty: null,
    manufacturerDetails: URBAN_LOOM_MFR,
    returnWindowDays: 10,
  },
  {
    slug: 'urban-loom-embroidered-cotton-top',
    title: "Urban Loom Women's Floral Embroidered Cotton Shirt Top - White",
    category: 'womens-fashion',
    brand: 'urban-loom',
    seller: 'threadline',
    review: 'apparel',
    description: paragraphs(
      `A fresh white top with charming floral embroidery across the yoke. It is made from crisp, breathable cotton
       cambric with a relaxed boxy cut that looks great tucked into high-waisted jeans or knotted over a skirt.`,
      `Short cuffed sleeves, a classic collar and shell-finish buttons make it a versatile piece for college, work and
       weekends.`,
      `Fabric care: ${APPAREL_CARE}`,
    ),
    highlights: ['Breathable cotton cambric', 'Hand-guided floral embroidery', 'Relaxed boxy fit', 'Classic collar, cuffed short sleeves', 'Easy to tuck, tie or layer'],
    specifications: specs({ Product: { Fabric: '100% cotton cambric', Fit: 'Relaxed', Neck: 'Collar', Sleeve: 'Short sleeve', Colour: 'White' } }),
    variants: sizeVariants({ sku: 'UL-WEMBTOP', sizes: APPAREL_SIZES, colour: { name: 'White', hex: '#FFFFFF', code: 'WHT' }, pricePaise: rs(699), mrpPaise: rs(1499), stock: APPAREL_STOCK, weightGrams: 200 }),
    images: ['top-embroidered'],
    tags: ['top', 'shirt', 'embroidered', 'cotton'],
    searchKeywords: ['white top', 'embroidered top', 'cotton top for women', 'shirt top', 'college wear'],
    warranty: null,
    manufacturerDetails: URBAN_LOOM_MFR,
    returnWindowDays: 10,
  },
  {
    slug: 'urban-loom-striped-palazzo',
    title: "Urban Loom Women's High-Rise Striped Wide-Leg Palazzo Pants",
    category: 'womens-fashion',
    brand: 'urban-loom',
    seller: 'threadline',
    review: 'apparel',
    description: paragraphs(
      `Comfortable enough for long workdays and stylish enough for weekends, these wide-leg palazzos are made from a
       fluid, wrinkle-resistant crepe with bold vertical stripes that visually lengthen your legs. The high-rise waist has
       a flat front and an elasticated back for an easy, flattering fit.`,
      `Two side pockets, a concealed zip and a full-length wide leg complete the look. Pair with a fitted top or a short
       kurta.`,
      `Fabric care: machine wash cold, line dry.`,
    ),
    highlights: ['Fluid, wrinkle-resistant crepe', 'High-rise with flat front and elasticated back', 'Bold vertical stripes', 'Side pockets, concealed zip', 'Works with tops and short kurtas'],
    specifications: specs({ Product: { Fabric: '100% polyester crepe', Rise: 'High rise', Fit: 'Wide leg', Pattern: 'Striped' } }),
    variants: sizeVariants({ sku: 'UL-WPALAZZO', sizes: APPAREL_SIZES, colour: { name: 'Black & White Stripe', hex: '#222222', code: 'BWS' }, pricePaise: rs(799), mrpPaise: rs(1599), stock: APPAREL_STOCK, weightGrams: 300 }),
    images: ['palazzo-stripe', 'joggers-pink'],
    tags: ['palazzo', 'pants', 'striped'],
    searchKeywords: ['palazzo pants', 'wide leg pants', 'striped pants', 'trousers for women'],
    warranty: null,
    manufacturerDetails: URBAN_LOOM_MFR,
    returnWindowDays: 10,
  },

  // ───────────────────────────── kids ─────────────────────────────
  {
    slug: 'little-pebble-kids-cotton-tee-pack-3',
    title: 'Little Pebble Kids Unisex Cotton T-Shirts (Pack of 3)',
    category: 'kids-fashion',
    brand: 'little-pebble',
    seller: 'threadline',
    review: 'kids',
    isFeatured: true,
    description: paragraphs(
      `Three soft, everyday tees for busy little ones. Made from 100 percent combed cotton jersey that is gentle on
       sensitive skin, each t-shirt has a tag-free printed label, flat-lock seams and a stretchy neckline that slips easily
       over the head.`,
      `The pack includes three solid colours (red, white and navy) that mix and match with everything in their
       wardrobe. The fabric is pre-washed so it will not shrink, and colours stay bright through countless washes.`,
      `Fabric care: machine wash cold with similar colours, tumble dry low.`,
    ),
    highlights: ['Pack of 3: red, white and navy', '100% combed cotton jersey, skin-friendly', 'Tag-free label and flat-lock seams', 'Easy-on stretchy neckline', 'Pre-washed, no shrinkage'],
    specifications: specs({ Product: { Fabric: '100% cotton jersey, 160 GSM', 'Pack Contents': '3 t-shirts', Fit: 'Regular', 'Suitable For': 'Boys and girls' } }),
    variants: sizeVariants({ sku: 'LP-TEE3', sizes: KIDS_SIZES, pricePaise: rs(599), mrpPaise: rs(1199), stock: KIDS_STOCK, weightGrams: 350 }),
    images: ['kids-tee-flatlay', 'kid-red-tee', 'kids-tees-friends'],
    tags: ['kids t-shirt', 'pack of 3', 'cotton', 'kids wear'],
    searchKeywords: ['kids t shirt', 't shirt for boys', 't shirt for girls', 'kids clothes', 'pack of 3 t shirts'],
    warranty: null,
    manufacturerDetails: PEBBLE_MFR,
    returnWindowDays: 10,
  },
  {
    slug: 'little-pebble-baby-teddy-romper',
    title: 'Little Pebble Baby Hooded Fleece Teddy Romper with Ears',
    category: 'kids-fashion',
    brand: 'little-pebble',
    seller: 'threadline',
    review: 'kids',
    description: paragraphs(
      `Keep your little one snug and adorable in this cosy teddy romper. The plush, anti-pill fleece is warm but
       breathable, and the hood with tiny bear ears makes for the cutest winter photos.`,
      `A full-length two-way zip makes nappy changes quick, the fold-over cuffs double as mittens and booties for newborn
       sizes, and nickel-free snaps keep the zip guard secure against delicate skin.`,
      `Fabric care: machine wash cold inside out, do not tumble dry on high heat.`,
    ),
    highlights: ['Plush, anti-pill fleece', 'Hood with bear ears', 'Two-way zip for easy changes', 'Fold-over mitten and bootie cuffs (0-6 M)', 'Nickel-free fastenings'],
    specifications: specs({ Product: { Fabric: '100% polyester micro-fleece', Closure: 'Two-way zip', Colour: 'Cocoa Brown' } }),
    variants: sizeVariants({ sku: 'LP-TEDDYROMP', sizes: ['0-3M', '3-6M', '6-12M', '12-18M'], pricePaise: rs(749), mrpPaise: rs(1499), stock: [8, 12, 14, 9], weightGrams: 280 }),
    images: ['baby-teddy-onesie'],
    tags: ['baby romper', 'winter wear', 'newborn'],
    searchKeywords: ['baby romper', 'baby winter clothes', 'teddy romper', 'newborn dress', 'baby jumpsuit'],
    warranty: null,
    manufacturerDetails: PEBBLE_MFR,
    returnWindowDays: 10,
  },
  {
    slug: 'little-pebble-boys-checked-shirt-set',
    title: 'Little Pebble Boys Checked Shirt with Denim Jacket Set',
    category: 'kids-fashion',
    brand: 'little-pebble',
    seller: 'threadline',
    review: 'kids',
    description: paragraphs(
      `A dapper two-piece for birthday parties and family get-togethers. The soft cotton gingham shirt pairs with a
       light, washed denim jacket that adds instant style without being heavy.`,
      `The shirt has easy snap buttons for small fingers, and the jacket features functional chest pockets and soft
       inner seams. Both pieces wash well and can be worn separately too.`,
      `Fabric care: machine wash cold, wash denim separately for the first few washes.`,
    ),
    highlights: ['2-piece set: checked shirt + denim jacket', 'Soft cotton gingham shirt with snap buttons', 'Lightweight washed denim jacket', 'Comfortable inner seams', 'Pieces can be worn separately'],
    specifications: specs({ Product: { 'Shirt Fabric': '100% cotton gingham', 'Jacket Fabric': '100% cotton denim, 8 oz', 'Pack Contents': 'Shirt, jacket' } }),
    variants: sizeVariants({ sku: 'LP-BOYSET', sizes: KIDS_SIZES.slice(0, 4), pricePaise: rs(899), mrpPaise: rs(1799), stock: [6, 9, 10, 6], weightGrams: 450 }),
    images: ['kids-checked-denim'],
    tags: ['boys clothing', 'party wear', 'shirt set'],
    searchKeywords: ['boys shirt', 'kids party wear', 'denim jacket for boys', 'boys clothing set'],
    warranty: null,
    manufacturerDetails: PEBBLE_MFR,
    returnWindowDays: 10,
  },
  {
    slug: 'little-pebble-girls-polka-top',
    title: 'Little Pebble Girls Polka Dot Cotton Top with Puff Sleeves',
    category: 'kids-fashion',
    brand: 'little-pebble',
    seller: 'threadline',
    review: 'kids',
    description: paragraphs(
      `Sweet, playful polka dots on soft cotton poplin. This girls' top has gentle puff sleeves, a rounded collar and
       back button closure, making it lovely for school outings, birthday parties and everyday play.`,
      `The relaxed fit leaves room to run and jump, and the cotton is breathable enough for warm afternoons. Pair it with
       jeans, shorts or a skirt.`,
      `Fabric care: machine wash cold, line dry.`,
    ),
    highlights: ['Soft cotton poplin', 'Puff sleeves and rounded collar', 'Back button closure', 'Relaxed, play-friendly fit', 'Classic black-on-white polka dots'],
    specifications: specs({ Product: { Fabric: '100% cotton poplin', Pattern: 'Polka dot', Sleeve: 'Puff sleeve' } }),
    variants: sizeVariants({ sku: 'LP-GIRLPOLKA', sizes: KIDS_SIZES, pricePaise: rs(449), mrpPaise: rs(899), stock: KIDS_STOCK, weightGrams: 180 }),
    images: ['girl-polka-top'],
    tags: ['girls top', 'polka dot', 'cotton'],
    searchKeywords: ['girls top', 'kids top', 'polka dot top', 'girls clothes'],
    warranty: null,
    manufacturerDetails: PEBBLE_MFR,
    returnWindowDays: 10,
  },

  // ───────────────────────────── fashion (unisex) ─────────────────────────────
  {
    slug: 'urban-loom-unisex-oversized-graphic-tee',
    title: 'Urban Loom Unisex Oversized Graphic Print T-Shirt',
    category: 'fashion',
    brand: 'urban-loom',
    seller: 'threadline',
    review: 'apparel',
    description: paragraphs(
      `The relaxed, drop-shoulder fit everyone is wearing. This oversized tee is cut from heavyweight 240 GSM cotton that
       drapes rather than clings, with a screen-printed front graphic that will not crack or peel.`,
      `The longer body and wide sleeves create a laid-back street-style silhouette for men and women alike. Size down for
       a regular fit.`,
      `Fabric care: wash inside out in cold water, do not iron on the print.`,
    ),
    highlights: ['Heavyweight 240 GSM cotton', 'Oversized, drop-shoulder fit', 'Crack-resistant screen print', 'Unisex sizing', 'Off-White and Black'],
    specifications: specs({ Product: { Fabric: '100% cotton, 240 GSM', Fit: 'Oversized', Print: 'Screen print', Gender: 'Unisex' } }),
    variants: colourSizeVariants({ sku: 'UL-UOVR', colours: [{ name: 'Off-White', hex: '#F4F1EA', code: 'OFW' }, { name: 'Black', hex: '#111111', code: 'BLK' }], sizes: APPAREL_SIZES, pricePaise: rs(599), mrpPaise: rs(1199), stock: APPAREL_STOCK, weightGrams: 280 }),
    images: ['tee-print-hanger', 'tee-black-hanger'],
    tags: ['oversized t-shirt', 'graphic tee', 'unisex', 'streetwear'],
    searchKeywords: ['oversized t shirt', 'graphic t shirt', 'printed t shirt', 'unisex t shirt', 'streetwear'],
    warranty: null,
    manufacturerDetails: URBAN_LOOM_MFR,
    returnWindowDays: 10,
  },
  {
    slug: 'urban-loom-unisex-fleece-hoodie',
    title: 'Urban Loom Unisex Brushed Fleece Pullover Hoodie - Heather Grey',
    category: 'fashion',
    brand: 'urban-loom',
    seller: 'threadline',
    review: 'apparel',
    description: paragraphs(
      `Your go-to layer for chilly mornings, long drives and winter travel. This pullover hoodie is made from a cotton-rich
       fleece that is brushed on the inside for warmth without bulk. A double-layer hood, kangaroo pocket and ribbed
       cuffs keep the cold out.`,
      `The relaxed unisex fit works for everyone; size up for an oversized look. Heather Grey goes with everything in
       your wardrobe.`,
      `Fabric care: machine wash cold inside out, tumble dry low.`,
    ),
    highlights: ['Cotton-rich brushed fleece, 320 GSM', 'Double-layer hood with drawcords', 'Kangaroo pocket', 'Ribbed cuffs and hem', 'Unisex relaxed fit'],
    specifications: specs({ Product: { Fabric: '80% cotton, 20% polyester fleece', Fit: 'Relaxed', Gender: 'Unisex', Colour: 'Heather Grey' } }),
    variants: sizeVariants({ sku: 'UL-UHOODIE', sizes: APPAREL_SIZES, colour: { name: 'Heather Grey', hex: '#9EA3A8', code: 'HGR' }, pricePaise: rs(1299), mrpPaise: rs(2499), stock: APPAREL_STOCK, weightGrams: 600 }),
    images: ['hoodie-grey'],
    tags: ['hoodie', 'winter wear', 'unisex'],
    searchKeywords: ['hoodie', 'sweatshirt', 'grey hoodie', 'winter hoodie', 'unisex hoodie'],
    warranty: null,
    manufacturerDetails: URBAN_LOOM_MFR,
    returnWindowDays: 10,
  },

  // ───────────────────────────── shoes ─────────────────────────────
  {
    slug: 'strydo-airflex-running-shoes',
    title: "Strydo AirFlex Men's Lightweight Running Shoes",
    category: 'shoes',
    brand: 'strydo',
    seller: 'khelkitab',
    review: 'shoes',
    isFeatured: true,
    description: paragraphs(
      `Strydo AirFlex is built for daily runs, gym sessions and long walks. A breathable engineered-knit upper hugs your
       foot like a sock, while the responsive EVA midsole with a cushioned heel pod absorbs impact on Indian roads and
       park tracks.`,
      `The rubber outsole has flex grooves for a natural stride and a multi-directional tread for grip on wet surfaces.
       At just 240 g per shoe (UK 8), they feel light from the first kilometre to the last. A padded collar and removable
       memory-foam insole add all-day comfort.`,
      `Care: wipe with a damp cloth, air dry away from direct heat. Do not machine wash.`,
    ),
    highlights: ['Breathable engineered-knit upper', 'Responsive EVA midsole with heel cushioning', 'Grippy rubber outsole with flex grooves', 'Removable memory-foam insole', 'Only 240 g per shoe'],
    specifications: specs({ Product: { 'Upper Material': 'Engineered knit mesh', Midsole: 'EVA', Outsole: 'Rubber', Closure: 'Lace-up', 'Ideal For': 'Running, walking, gym' } }),
    variants: [
      ...sizeVariants({ sku: 'STR-AIRFLEX', sizes: SHOE_SIZES, colour: { name: 'Black', hex: '#111111', code: 'BLK' }, pricePaise: rs(2199), mrpPaise: rs(4499), stock: SHOE_STOCK, weightGrams: 800 }),
      ...sizeVariants({ sku: 'STR-AIRFLEX', sizes: SHOE_SIZES, colour: { name: 'Multicolour', hex: '#E86A33', code: 'MLT' }, pricePaise: rs(2199), mrpPaise: rs(4499), stock: [3, 6, 8, 7, 4, 2], weightGrams: 800 }),
    ],
    images: ['running-shoe-hand', 'sneakers-colourful'],
    tags: ['running shoes', 'sports shoes', 'lightweight'],
    searchKeywords: ['running shoes', 'sports shoes for men', 'gym shoes', 'walking shoes', 'strydo airflex'],
    warranty: '90 days warranty against manufacturing defects',
    manufacturerDetails: STRYDO_MFR,
    returnWindowDays: 10,
  },
  {
    slug: 'strydo-classic-white-sneakers',
    title: 'Strydo Classic Unisex White Leather Sneakers',
    category: 'shoes',
    brand: 'strydo',
    seller: 'threadline',
    review: 'shoes',
    description: paragraphs(
      `Clean, minimal and endlessly versatile. These low-top sneakers are crafted from smooth, full-grain leather with a
       padded collar and a cushioned footbed, so they are as comfortable as they are stylish.`,
      `The stitched cupsole adds durability and a timeless look, and the tonal laces keep things understated. Wear them
       with jeans, chinos, dresses or even a relaxed suit.`,
      `Care: clean with a soft brush and leather cleaner; stuff with paper and air dry.`,
    ),
    highlights: ['Smooth full-grain leather upper', 'Stitched rubber cupsole', 'Padded collar and cushioned footbed', 'Minimal, unisex design', 'Goes with everything'],
    specifications: specs({ Product: { 'Upper Material': 'Leather', Sole: 'Rubber cupsole', Closure: 'Lace-up', Colour: 'White' } }),
    variants: sizeVariants({ sku: 'STR-CLASSICWHT', sizes: SHOE_SIZES, pricePaise: rs(1799), mrpPaise: rs(3499), stock: SHOE_STOCK, weightGrams: 900 }),
    images: ['sneakers-white-minimal'],
    tags: ['sneakers', 'white shoes', 'casual shoes'],
    searchKeywords: ['white sneakers', 'white shoes', 'leather sneakers', 'casual shoes', 'unisex sneakers'],
    warranty: '90 days warranty against manufacturing defects',
    manufacturerDetails: STRYDO_MFR,
    returnWindowDays: 10,
  },
  {
    slug: 'northwind-leather-brogues',
    title: "Northwind Men's Genuine Leather Wingtip Brogues - Tan",
    category: 'shoes',
    brand: 'northwind',
    seller: 'threadline',
    review: 'shoes',
    description: paragraphs(
      `Handcrafted in Ambur from full-grain leather, these wingtip brogues bring classic British detailing to your office
       and wedding wardrobe. The rich tan finish is hand-burnished to develop a beautiful patina with time.`,
      `A cushioned leather-lined insole and a flexible, non-slip TPR sole make them comfortable for long days, while the
       Blake-stitched construction keeps the profile sleek. Pair with navy, grey or charcoal suits, or chinos for a smart
       casual look.`,
      `Care: polish with a neutral cream regularly and store with shoe trees.`,
    ),
    highlights: ['Full-grain leather, hand-burnished tan finish', 'Classic wingtip broguing', 'Leather lining with cushioned insole', 'Flexible, non-slip sole', 'Handcrafted in Ambur'],
    specifications: specs({ Product: { 'Upper Material': 'Full-grain leather', Lining: 'Leather', Sole: 'TPR', Closure: 'Lace-up', Occasion: 'Formal' } }),
    variants: sizeVariants({ sku: 'NW-BROGUE', sizes: SHOE_SIZES, colour: { name: 'Tan', hex: '#A0522D', code: 'TAN' }, pricePaise: rs(2499), mrpPaise: rs(4999), stock: [3, 6, 8, 7, 4, 2], weightGrams: 1100 }),
    images: ['brogues', 'formal-brown-closeup', 'monk-strap'],
    tags: ['formal shoes', 'brogues', 'leather shoes'],
    searchKeywords: ['formal shoes for men', 'brogues', 'leather shoes', 'tan shoes', 'office shoes', 'wedding shoes'],
    warranty: '6 months warranty against manufacturing defects',
    manufacturerDetails: NORTHWIND_MFR,
    returnWindowDays: 10,
  },
  {
    slug: 'northwind-leather-ankle-boots',
    title: "Northwind Men's Leather Lace-Up Ankle Boots - Cognac",
    category: 'shoes',
    brand: 'northwind',
    seller: 'threadline',
    review: 'shoes',
    description: paragraphs(
      `Rugged good looks with everyday comfort. These lace-up ankle boots are cut from oiled leather in a warm cognac shade
       that only gets better with wear, with speed hooks for quick lacing and a padded collar that protects your ankles.`,
      `A lug rubber outsole grips on wet roads and hill trails, and the cushioned footbed is comfortable from the city to
       the mountains. Ideal for winter trips to the hills.`,
      `Care: condition the leather once a month; let wet boots dry naturally.`,
    ),
    highlights: ['Oiled leather upper in cognac', 'Speed hooks and padded collar', 'Lug rubber outsole for grip', 'Cushioned footbed', 'City-to-hills versatility'],
    specifications: specs({ Product: { 'Upper Material': 'Oiled leather', Sole: 'Rubber lug', Closure: 'Lace-up', 'Shaft Height': 'Ankle' } }),
    variants: sizeVariants({ sku: 'NW-BOOT', sizes: SHOE_SIZES, colour: { name: 'Cognac', hex: '#9A463D', code: 'COG' }, pricePaise: rs(2499), mrpPaise: rs(5499), stock: [2, 5, 7, 6, 3, 2], weightGrams: 1400 }),
    images: ['boots-brown'],
    tags: ['boots', 'leather boots', 'winter shoes'],
    searchKeywords: ['boots for men', 'leather boots', 'ankle boots', 'winter boots', 'trekking boots'],
    warranty: '6 months warranty against manufacturing defects',
    manufacturerDetails: NORTHWIND_MFR,
    returnWindowDays: 10,
  },
  {
    slug: 'urban-loom-womens-block-heel-pumps',
    title: "Urban Loom Women's Suede Block Heel Pumps",
    category: 'shoes',
    brand: 'urban-loom',
    seller: 'threadline',
    review: 'shoes',
    description: paragraphs(
      `Elegant pumps you can actually walk in. A stable 6 cm block heel, a softly padded insole and a flexible sole make
       these suede-finish pumps comfortable through office days and long celebrations.`,
      `The pointed toe elongates the leg, and the two colourways, deep Navy and a statement Floral print, cover both
       everyday and occasion wear.`,
      `Care: brush gently with a suede brush; avoid water.`,
    ),
    highlights: ['Stable 6 cm block heel', 'Padded insole with arch support', 'Suede-finish upper', 'Pointed toe silhouette', 'Navy and Floral options'],
    specifications: specs({ Product: { 'Upper Material': 'Synthetic suede', 'Heel Height': '6 cm', 'Heel Type': 'Block', Sole: 'TPR' } }),
    variants: [
      ...sizeVariants({ sku: 'UL-WPUMP', sizes: ['UK 3', 'UK 4', 'UK 5', 'UK 6', 'UK 7'], colour: { name: 'Navy', hex: '#1F2A55', code: 'NVY' }, pricePaise: rs(1499), mrpPaise: rs(2999), stock: [4, 8, 9, 6, 3], weightGrams: 700 }),
      ...sizeVariants({ sku: 'UL-WPUMP', sizes: ['UK 3', 'UK 4', 'UK 5', 'UK 6', 'UK 7'], colour: { name: 'Floral', hex: '#3E7CB1', code: 'FLR' }, pricePaise: rs(1599), mrpPaise: rs(3199), stock: [2, 5, 6, 4, 2], weightGrams: 700 }),
    ],
    images: ['heels-navy', 'heels-floral'],
    tags: ['heels', 'pumps', 'women footwear'],
    searchKeywords: ['heels for women', 'block heels', 'pumps', 'party heels', 'office heels'],
    warranty: '90 days warranty against manufacturing defects',
    manufacturerDetails: URBAN_LOOM_MFR,
    returnWindowDays: 10,
  },

  // ───────────────────────────── watches ─────────────────────────────
  {
    slug: 'tempora-heritage-chronograph',
    title: "Tempora Heritage Men's Chronograph Watch with Leather Strap",
    category: 'watches',
    brand: 'tempora',
    seller: 'gadgetgully',
    review: 'watch',
    isFeatured: true,
    description: paragraphs(
      `Inspired by mid-century aviation instruments, the Tempora Heritage chronograph pairs a cream sunray dial with three
       sub-dials, a tachymeter bezel and luminous hands. The 42 mm stainless-steel case is finished with a mix of brushed
       and polished surfaces, and the hardened mineral crystal has an anti-reflective coating.`,
      `A precise quartz chronograph movement measures time to 1/10th of a second, and the genuine leather strap softens
       with wear. Water resistant to 50 metres, so splashes and rain are no problem.`,
      `In the box: watch, Tempora presentation box and 2-year warranty card.`,
    ),
    highlights: ['42 mm stainless-steel case, cream sunray dial', 'Quartz chronograph with tachymeter', 'Anti-reflective hardened crystal', 'Genuine leather strap', '50 m water resistance'],
    specifications: specs({ Product: { 'Case Size': '42 mm', 'Case Material': 'Stainless steel', Movement: 'Quartz chronograph', Strap: 'Genuine leather, 20 mm', 'Water Resistance': '50 m' } }),
    variants: single('TMP-HERITAGE-CHR', rs(3999), rs(7999), 22, 450, { color: 'Cream / Brown', colorHex: '#8B5A2B', title: 'Cream dial · Brown strap' }),
    images: ['chrono-leather', 'watch-rock'],
    tags: ['watch', 'chronograph', 'leather strap', 'men'],
    searchKeywords: ['watch for men', 'chronograph watch', 'leather watch', 'analog watch', 'gift for him'],
    warranty: '2 years manufacturer warranty',
    countryOfOrigin: 'India',
    manufacturerDetails: TEMPORA_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'tempora-minimalist-womens-watch',
    title: "Tempora Minimalist Women's Rose Gold Watch",
    category: 'watches',
    brand: 'tempora',
    seller: 'gadgetgully',
    review: 'watch',
    description: paragraphs(
      `Understated elegance for every day. The slim 32 mm rose-gold-tone case frames a clean dial with fine baton
       indices, and the soft leather strap sits comfortably on smaller wrists.`,
      `A Japanese quartz movement keeps accurate time, and the 30 m water resistance handles handwashing and light rain. It
       makes a thoughtful birthday or anniversary gift.`,
    ),
    highlights: ['Slim 32 mm rose-gold-tone case', 'Minimal baton dial', 'Japanese quartz movement', 'Soft leather strap', 'Gift-ready box'],
    specifications: specs({ Product: { 'Case Size': '32 mm', 'Case Material': 'Stainless steel, rose-gold PVD', Movement: 'Japanese quartz', Strap: 'Leather, 14 mm', 'Water Resistance': '30 m' } }),
    variants: single('TMP-MINI-RG', rs(2499), rs(4999), 25, 350, { color: 'Rose Gold', colorHex: '#B76E79', title: 'Rose Gold' }),
    images: ['watch-rosegold', 'watch-minimal-hand'],
    tags: ['women watch', 'rose gold', 'minimal'],
    searchKeywords: ['watch for women', 'rose gold watch', 'ladies watch', 'gift for her', 'minimal watch'],
    warranty: '2 years manufacturer warranty',
    countryOfOrigin: 'India',
    manufacturerDetails: TEMPORA_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'voltix-fit-pro-smartwatch',
    title: 'Voltix Fit Pro Smartwatch with 1.96" AMOLED Display, Bluetooth Calling and SpO2',
    category: 'watches',
    brand: 'voltix',
    seller: 'gadgetgully',
    review: 'watch',
    isFeatured: true,
    description: paragraphs(
      `Voltix Fit Pro puts your health, fitness and notifications on a bright 1.96-inch AMOLED display with an always-on
       option. Take calls right from your wrist with the built-in mic and speaker, reply to messages with quick replies and
       control music and your phone camera.`,
      `24/7 heart-rate, SpO2, stress and sleep tracking, 120+ sports modes with auto-detection and women's health tracking
       help you understand your body. Built-in GPS maps your outdoor runs without your phone, and the battery lasts up to
       10 days on a single charge.`,
      `In the box: watch, magnetic charger and user guide.`,
    ),
    highlights: ['1.96" AMOLED always-on display', 'Bluetooth calling with mic and speaker', 'Heart rate, SpO2, stress and sleep tracking', 'Built-in GPS, 120+ sports modes', 'Up to 10 days battery, IP68'],
    specifications: specs({
      Display: { Size: '1.96 inch AMOLED', Resolution: '410 x 502', 'Always-on': 'Yes' },
      Features: { Calling: 'Bluetooth calling', Health: 'Heart rate, SpO2, stress, sleep', GPS: 'Built-in', 'Sports Modes': '120+' },
      Battery: { 'Battery Life': 'Up to 10 days', Charging: 'Magnetic' },
      Build: { 'Water Resistance': 'IP68', Strap: 'Silicone, 22 mm' },
    }),
    variants: colourVariants({ sku: 'VLX-FITPRO', colours: [{ name: 'Obsidian Black', hex: '#1B1B1B', code: 'BLK' }, { name: 'Silver Mist', hex: '#D9D9D9', code: 'SLV' }], pricePaise: rs(3499), mrpPaise: rs(7999), stock: [40, 22], weightGrams: 300 }),
    images: ['smartwatch-square', 'smartwatch-black', 'smartwatch-wrist'],
    tags: ['smartwatch', 'bluetooth calling', 'fitness', 'amoled'],
    searchKeywords: ['smartwatch', 'smart watch', 'calling smartwatch', 'fitness watch', 'amoled smartwatch', 'voltix fit pro'],
    warranty: '1 year manufacturer warranty',
    countryOfOrigin: 'India',
    manufacturerDetails: VOLTIX_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'voltix-band-5-fitness-tracker',
    title: 'Voltix Band 5 Fitness Tracker with AMOLED Display and 14-Day Battery',
    category: 'watches',
    brand: 'voltix',
    seller: 'gadgetgully',
    review: 'watch',
    description: paragraphs(
      `A lightweight fitness band that you will forget you are wearing. Voltix Band 5 tracks steps, calories, heart rate,
       SpO2 and sleep stages, and nudges you to move when you have been sitting too long.`,
      `The 1.1-inch AMOLED screen is easy to read outdoors, 5 ATM water resistance means you can swim with it, and a
       single charge lasts up to 14 days.`,
    ),
    highlights: ['1.1" AMOLED display', 'Heart rate, SpO2 and sleep tracking', '30 workout modes', '5 ATM water resistant', 'Up to 14 days battery'],
    specifications: specs({ Product: { Display: '1.1 inch AMOLED', Sensors: 'Heart rate, SpO2, accelerometer', 'Water Resistance': '5 ATM', 'Battery Life': 'Up to 14 days' } }),
    variants: single('VLX-BAND5-BLK', rs(1499), rs(2999), 48, 150, { color: 'Black', colorHex: '#111111', title: 'Black' }),
    images: ['fitness-band'],
    tags: ['fitness band', 'tracker', 'health'],
    searchKeywords: ['fitness band', 'fitness tracker', 'smart band', 'step counter', 'voltix band'],
    warranty: '1 year manufacturer warranty',
    countryOfOrigin: 'India',
    manufacturerDetails: VOLTIX_MFR,
    returnWindowDays: 7,
  },

  // ───────────────────────────── bags ─────────────────────────────
  {
    slug: 'trailmate-urban-30l-laptop-backpack',
    title: 'Trailmate Urban 30L Water-Resistant Laptop Backpack with USB Charging Port',
    category: 'bags',
    brand: 'trailmate',
    seller: 'khelkitab',
    review: 'bag',
    isFeatured: true,
    description: paragraphs(
      `Built for the daily commute, Trailmate Urban carries a 15.6-inch laptop, a tablet, a water bottle, a lunch box and
       a change of clothes with room to spare. The water-resistant 600D polyester shell and a rain cover hidden in the base
       keep everything dry through monsoon rides.`,
      `A padded, suspended laptop sleeve protects your device from drops, a hidden anti-theft pocket on the back panel
       secures your wallet and passport, and an external USB port lets you charge your phone from a power bank inside.
       Breathable mesh back padding and contoured straps keep you comfortable on crowded trains.`,
    ),
    highlights: ['30 L capacity, fits 15.6" laptops', 'Water-resistant shell with rain cover', 'Hidden anti-theft back pocket', 'External USB charging port', 'Breathable padded back and straps'],
    specifications: specs({ Product: { Capacity: '30 L', 'Laptop Size': 'Up to 15.6 inch', Material: '600D polyester', Dimensions: '48 x 32 x 18 cm', Weight: '0.9 kg' } }),
    variants: colourVariants({ sku: 'TM-URBAN30', colours: [{ name: 'Navy Blue', hex: '#1F2F4F', code: 'NVY' }, { name: 'Black', hex: '#141414', code: 'BLK' }], pricePaise: rs(1499), mrpPaise: rs(3499), stock: [36, 44], weightGrams: 1100 }),
    images: ['backpack-navy', 'backpack-black-hand'],
    tags: ['backpack', 'laptop bag', 'office bag', 'college bag'],
    searchKeywords: ['laptop backpack', 'office bag', 'college bag', 'water resistant backpack', 'anti theft backpack'],
    warranty: '1 year manufacturer warranty',
    countryOfOrigin: 'India',
    manufacturerDetails: TRAILMATE_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'trailmate-voyager-45l-rucksack',
    title: 'Trailmate Voyager 45L Trekking Rucksack with Rain Cover',
    category: 'bags',
    brand: 'trailmate',
    seller: 'khelkitab',
    review: 'bag',
    description: paragraphs(
      `From weekend treks in the Sahyadris to a week in the Himalayas, the Voyager 45 carries everything you need. An
       adjustable torso-length harness with a padded hip belt transfers the load to your hips, and the ventilated back
       panel keeps airflow moving on steep climbs.`,
      `Top and front access, a separate sleeping-bag compartment, side compression straps, trekking-pole loops and a
       hydration sleeve make packing easy. The ripstop fabric resists tears, and a bright rain cover is included.`,
    ),
    highlights: ['45 L with separate sleeping-bag compartment', 'Adjustable torso harness and padded hip belt', 'Ripstop fabric with rain cover', 'Hydration sleeve and trekking-pole loops', 'Top and front access'],
    specifications: specs({ Product: { Capacity: '45 L', Material: 'Ripstop nylon', 'Frame Type': 'Internal frame', Weight: '1.4 kg' } }),
    variants: single('TM-VOYAGER45-GRN', rs(2299), rs(4999), 14, 1700, { color: 'Forest Green', colorHex: '#3B5D3A', title: 'Forest Green' }),
    images: ['rucksack-green-outdoor', 'rucksack-green'],
    tags: ['rucksack', 'trekking', 'travel bag'],
    searchKeywords: ['trekking bag', 'rucksack', 'hiking backpack', 'travel backpack', '45 litre bag'],
    warranty: '1 year manufacturer warranty',
    countryOfOrigin: 'India',
    manufacturerDetails: TRAILMATE_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'trailmate-cabin-trolley-55',
    title: 'Trailmate Glide 55 cm Cabin Trolley Bag, Hard-Shell with 8 Spinner Wheels',
    category: 'bags',
    brand: 'trailmate',
    seller: 'khelkitab',
    review: 'bag',
    description: paragraphs(
      `Breeze through airports with the Trailmate Glide cabin trolley. The lightweight polycarbonate shell flexes under
       pressure instead of cracking, and its textured finish hides scratches. Eight 360-degree spinner wheels roll smoothly
       even on rough terminal floors.`,
      `It is sized for most domestic airline cabin allowances (55 x 40 x 20 cm), with an expandable zip for extra space on
       the return trip, a built-in combination lock, compression straps and a zipped divider inside.`,
    ),
    highlights: ['Cabin size 55 cm, airline friendly', 'Flexible polycarbonate hard shell', '8 silent 360° spinner wheels', 'Expandable by 4 cm', 'Built-in combination lock'],
    specifications: specs({ Product: { Size: '55 x 40 x 20 cm (cabin)', Material: 'Polycarbonate', Wheels: '8 spinner', Lock: '3-digit combination', Weight: '2.8 kg' } }),
    variants: single('TM-GLIDE55-GRY', rs(3999), rs(8999), 18, 3500, { color: 'Graphite', colorHex: '#4A4A4F', title: 'Graphite' }),
    images: ['luggage-trolley'],
    tags: ['trolley bag', 'luggage', 'cabin bag', 'travel'],
    searchKeywords: ['trolley bag', 'cabin luggage', 'suitcase', 'travel bag', 'hard shell trolley'],
    warranty: '3 years international warranty',
    countryOfOrigin: 'India',
    manufacturerDetails: TRAILMATE_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'saanjh-structured-handbag',
    title: "Saanjh Women's Structured Top-Handle Handbag with Sling Strap",
    category: 'bags',
    brand: 'saanjh',
    seller: 'rangrez',
    review: 'bag',
    description: paragraphs(
      `A polished, structured handbag that elevates every outfit. Crafted in smooth vegan leather with gold-tone hardware,
       it has a sturdy top handle and a detachable, adjustable sling strap so you can carry it by hand or across the body.`,
      `Inside, a zipped compartment, two slip pockets and a magnetic flap keep your phone, cards, keys and lipstick
       organised. Choose a rich Teal or a statement Cherry Red.`,
      `Care: wipe with a soft dry cloth; store stuffed in the dust bag provided.`,
    ),
    highlights: ['Smooth vegan leather with gold-tone hardware', 'Top handle plus detachable sling strap', 'Zipped inner compartment and slip pockets', 'Magnetic flap closure', 'Teal and Cherry Red'],
    specifications: specs({ Product: { Material: 'Vegan (PU) leather', Dimensions: '26 x 19 x 11 cm', Closure: 'Magnetic flap', Compartments: '2 + zipped pocket' } }),
    variants: colourVariants({ sku: 'SJ-HANDBAG', colours: [{ name: 'Teal', hex: '#0F7C80', code: 'TEAL' }, { name: 'Cherry Red', hex: '#B3122E', code: 'RED' }], pricePaise: rs(1799), mrpPaise: rs(3999), stock: [20, 16], weightGrams: 700 }),
    images: ['handbag-teal', 'handbag-red'],
    tags: ['handbag', 'sling bag', 'women bag'],
    searchKeywords: ['handbag for women', 'ladies bag', 'sling bag', 'party bag', 'red handbag'],
    warranty: '6 months warranty on hardware',
    countryOfOrigin: 'India',
    manufacturerDetails: SAANJH_MFR,
    returnWindowDays: 7,
  },

  // ───────────────────────────── jewellery ─────────────────────────────
  {
    slug: 'kalakari-temple-necklace-set',
    title: 'Kalakari Gold-Plated Temple Necklace Set with Jhumka Earrings',
    category: 'jewellery',
    brand: 'kalakari',
    seller: 'rangrez',
    review: 'jewellery',
    isFeatured: true,
    description: paragraphs(
      `Inspired by the temple jewellery of South India, this statement set features finely detailed Lakshmi coin motifs,
       ruby-red and emerald-green stones and delicate pearl drops. It is hand-finished on a brass base with 1-micron gold
       plating for a rich, antique glow.`,
      `The set includes an adjustable necklace with a dori back closure and a matching pair of jhumka earrings with
       secure push-back locks. Perfect with silk sarees and lehengas for weddings, poojas and festivals.`,
      `Care: avoid perfume and water; wipe with a soft cloth and store in the box provided.`,
    ),
    highlights: ['Temple-style Lakshmi coin design', 'Brass base with 1-micron gold plating', 'Ruby and emerald-tone stones with pearl drops', 'Adjustable dori closure', 'Matching jhumka earrings included'],
    specifications: specs({ Product: { 'Base Metal': 'Brass', Plating: 'Gold (1 micron)', Stones: 'Semi-precious look stones, faux pearls', 'Set Contents': 'Necklace, pair of earrings' } }),
    variants: single('KK-TEMPLESET', rs(1499), rs(3999), 18, 300),
    images: ['necklace-temple-gold', 'pendants-hanging'],
    tags: ['necklace set', 'temple jewellery', 'bridal', 'festive'],
    searchKeywords: ['temple jewellery', 'necklace set', 'gold plated necklace', 'jhumka', 'bridal jewellery', 'traditional jewellery'],
    warranty: '6 months plating warranty',
    countryOfOrigin: 'India',
    manufacturerDetails: KALAKARI_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'kalakari-silver-heart-pendant',
    title: 'Kalakari 925 Sterling Silver Heart Pendant with Chain',
    category: 'jewellery',
    brand: 'kalakari',
    seller: 'rangrez',
    review: 'jewellery',
    description: paragraphs(
      `A timeless open-heart pendant in hallmarked 925 sterling silver, pavé-set with sparkling cubic zirconia. It hangs
       from an 18-inch silver box chain with a lobster clasp and an extension loop.`,
      `Rhodium plating prevents tarnish and keeps it bright, and the hypoallergenic metal is gentle on sensitive skin. It
       arrives in a gift box with a certificate of authenticity.`,
    ),
    highlights: ['Hallmarked 925 sterling silver', 'Cubic zirconia pavé heart', 'Rhodium plated, anti-tarnish', '18" chain with extender', 'Gift box with authenticity certificate'],
    specifications: specs({ Product: { Metal: '925 sterling silver', Plating: 'Rhodium', Stones: 'Cubic zirconia', 'Chain Length': '18 inch' } }),
    variants: single('KK-SILVHEART', rs(1299), rs(2499), 30, 150),
    images: ['pendant-heart-silver'],
    tags: ['pendant', 'silver', 'gift'],
    searchKeywords: ['silver pendant', 'heart pendant', 'silver chain for women', 'valentine gift', 'anniversary gift'],
    warranty: '6 months warranty',
    countryOfOrigin: 'India',
    manufacturerDetails: KALAKARI_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'kalakari-freshwater-pearl-necklace',
    title: 'Kalakari Freshwater Pearl Strand Necklace (7-8 mm)',
    category: 'jewellery',
    brand: 'kalakari',
    seller: 'rangrez',
    review: 'jewellery',
    lowStockThreshold: 5,
    description: paragraphs(
      `Hand-picked for lustre and uniformity, these 7–8 mm freshwater pearls are individually knotted on silk thread so
       they will not rub against one another, and so you never lose more than one pearl if the strand ever breaks.`,
      `The 17-inch princess length sits gracefully at the collarbone, secured with a sterling silver clasp. Each necklace
       comes in a velvet-lined box and makes a cherished gift for weddings and milestone birthdays.`,
    ),
    highlights: ['Genuine 7–8 mm freshwater pearls', 'Hand-knotted on silk thread', '17" princess length', 'Sterling silver clasp', 'Velvet-lined gift box'],
    specifications: specs({ Product: { Pearl: 'Freshwater, 7–8 mm', Length: '17 inch', Clasp: '925 silver', Thread: 'Silk, knotted' } }),
    variants: single('KK-PEARL17', rs(2999), rs(5999), 4, 200),
    images: ['pearl-necklace'],
    tags: ['pearl necklace', 'gift', 'classic'],
    searchKeywords: ['pearl necklace', 'pearl mala', 'real pearl necklace', 'gift for mother', 'wedding gift'],
    warranty: '6 months warranty',
    countryOfOrigin: 'India',
    manufacturerDetails: KALAKARI_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'kalakari-gold-plated-hoop-earrings',
    title: 'Kalakari 18K Gold-Plated Chunky Hoop Earrings',
    category: 'jewellery',
    brand: 'kalakari',
    seller: 'rangrez',
    review: 'jewellery',
    description: paragraphs(
      `Bold, lightweight hoops that finish any look. These chunky twisted hoops are crafted on a hypoallergenic stainless
       steel base with 18K gold plating, so they are waterproof, sweat-proof and safe for sensitive ears.`,
      `The hollow construction keeps them light enough for all-day wear, and the hinged snap closure is easy to fasten.`,
    ),
    highlights: ['18K gold plating on stainless steel', 'Hypoallergenic and nickel-free', 'Waterproof and tarnish-resistant', 'Lightweight hollow design', 'Easy hinged snap closure'],
    specifications: specs({ Product: { 'Base Metal': 'Stainless steel 316L', Plating: '18K gold', Diameter: '25 mm', Closure: 'Hinged snap' } }),
    variants: single('KK-HOOPS25', rs(599), rs(1299), 55, 80),
    images: ['earrings-gold-hoops', 'bracelet-gold-chain'],
    tags: ['earrings', 'hoops', 'gold plated'],
    searchKeywords: ['hoop earrings', 'gold earrings', 'daily wear earrings', 'western earrings'],
    warranty: '6 months plating warranty',
    countryOfOrigin: 'India',
    manufacturerDetails: KALAKARI_MFR,
    isReturnable: false,
    returnWindowDays: 7,
  },

  // ───────────────────────────── accessories ─────────────────────────────
  {
    slug: 'northwind-rfid-leather-wallet',
    title: "Northwind Men's RFID-Blocking Genuine Leather Bifold Wallet",
    category: 'accessories',
    brand: 'northwind',
    seller: 'threadline',
    review: 'accessory',
    isFeatured: true,
    description: paragraphs(
      `A slim bifold wallet crafted from full-grain, vegetable-tanned leather that ages beautifully. RFID-blocking lining
       protects your contactless cards from skimming in crowded places.`,
      `Eight card slots, two currency compartments, a coin pocket with a snap and an ID window keep everything organised
       without the bulk. It arrives in a gift box, making it a great present for fathers, brothers and partners.`,
    ),
    highlights: ['Full-grain vegetable-tanned leather', 'RFID-blocking lining', '8 card slots, 2 note compartments', 'Snap coin pocket and ID window', 'Gift box included'],
    specifications: specs({ Product: { Material: 'Genuine leather', Lining: 'RFID-blocking fabric', Dimensions: '11.5 x 9.5 x 1.5 cm', 'Card Slots': '8' } }),
    variants: single('NW-WALLET-BRN', rs(799), rs(1999), 60, 150, { color: 'Brown', colorHex: '#6B4226', title: 'Brown' }),
    images: ['wallet-brown', 'wallet-hand'],
    tags: ['wallet', 'leather', 'rfid', 'gift'],
    searchKeywords: ['wallet for men', 'leather wallet', 'rfid wallet', 'purse for men', 'gift for him'],
    warranty: '1 year warranty',
    countryOfOrigin: 'India',
    manufacturerDetails: NORTHWIND_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'northwind-reversible-leather-belt',
    title: "Northwind Men's Reversible Genuine Leather Belt (Black / Brown)",
    category: 'accessories',
    brand: 'northwind',
    seller: 'threadline',
    review: 'accessory',
    description: paragraphs(
      `Two belts in one. This 35 mm belt is black on one side and brown on the other, and the brushed-nickel buckle
       rotates to switch sides in seconds, so you are covered for both black and brown shoes.`,
      `Made from split-grain genuine leather with stitched edges, it is suitable for formal trousers and jeans alike.`,
    ),
    highlights: ['Reversible: black and brown', 'Rotating brushed-nickel buckle', 'Genuine leather with stitched edges', '35 mm width', 'Waist sizes 32 to 40'],
    specifications: specs({ Product: { Material: 'Genuine leather', Width: '35 mm', Buckle: 'Rotating pin buckle, brushed nickel' } }),
    variants: sizeVariants({ sku: 'NW-BELTREV', sizes: ['32', '34', '36', '38', '40'], pricePaise: rs(699), mrpPaise: rs(1499), stock: [10, 16, 18, 12, 6], weightGrams: 250 }),
    images: ['belt-leather'],
    tags: ['belt', 'leather belt', 'reversible'],
    searchKeywords: ['belt for men', 'leather belt', 'reversible belt', 'formal belt'],
    warranty: '6 months warranty',
    countryOfOrigin: 'India',
    manufacturerDetails: NORTHWIND_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'urban-loom-polarised-round-sunglasses',
    title: 'Urban Loom Unisex Polarised Round Sunglasses with UV400 Protection',
    category: 'accessories',
    brand: 'urban-loom',
    seller: 'threadline',
    review: 'accessory',
    description: paragraphs(
      `Retro round frames with modern protection. Polarised lenses cut glare from roads, water and car windscreens, and
       UV400 filtering blocks 100 percent of UVA and UVB rays.`,
      `The lightweight metal frame has adjustable nose pads and spring hinges for a comfortable, secure fit on most face
       shapes. Comes with a hard case and microfibre pouch.`,
    ),
    highlights: ['Polarised lenses reduce glare', 'UV400: 100% UVA/UVB protection', 'Lightweight metal round frame', 'Adjustable nose pads, spring hinges', 'Hard case and cleaning pouch'],
    specifications: specs({ Product: { 'Frame Material': 'Metal alloy', 'Lens Material': 'Polarised TAC', 'Lens Width': '50 mm', Protection: 'UV400' } }),
    variants: single('UL-SUNRND-GRN', rs(999), rs(2499), 42, 200, { color: 'Gold / Green', colorHex: '#2E4A3B', title: 'Gold frame · Green lens' }),
    images: ['sunglasses-round'],
    tags: ['sunglasses', 'polarised', 'uv protection'],
    searchKeywords: ['sunglasses', 'round sunglasses', 'polarised sunglasses', 'goggles', 'uv400'],
    warranty: '6 months warranty on frame',
    manufacturerDetails: URBAN_LOOM_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'urban-loom-washed-cotton-cap',
    title: 'Urban Loom Unisex Washed Cotton Baseball Cap',
    category: 'accessories',
    brand: 'urban-loom',
    seller: 'threadline',
    review: 'accessory',
    description: paragraphs(
      `A soft, broken-in baseball cap that looks great from day one. Garment-washed cotton twill gives it a relaxed,
       vintage feel, and the curved brim shields your eyes from the sun.`,
      `An adjustable strap with a metal buckle fits most head sizes, and embroidered eyelets keep it breathable on hot
       days.`,
    ),
    highlights: ['Garment-washed cotton twill', 'Curved brim, six-panel design', 'Adjustable metal buckle strap', 'Embroidered ventilation eyelets', 'Charcoal and White'],
    specifications: specs({ Product: { Material: '100% cotton twill', Fit: 'Adjustable (54–60 cm)', Style: 'Baseball cap' } }),
    variants: colourVariants({ sku: 'UL-CAP', colours: [{ name: 'Charcoal', hex: '#3C3F44', code: 'CHR' }, { name: 'White', hex: '#FFFFFF', code: 'WHT' }], pricePaise: rs(399), mrpPaise: rs(799), stock: [50, 35], weightGrams: 120 }),
    images: ['cap-grey', 'cap-white'],
    tags: ['cap', 'baseball cap', 'unisex'],
    searchKeywords: ['cap', 'baseball cap', 'cotton cap', 'caps for men', 'caps for women'],
    warranty: null,
    manufacturerDetails: URBAN_LOOM_MFR,
    returnWindowDays: 7,
  },
];
