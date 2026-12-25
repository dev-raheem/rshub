import type { SeedProduct } from '../types.js';
import { colourVariants, paragraphs, rs, single, specs } from './helpers.js';

const DESI_MFR = 'Desi Harvest Foods Pvt. Ltd., Guindy Industrial Estate, Chennai, Tamil Nadu 600032 (fictional demo manufacturer). FSSAI licence details are printed on the pack.';
const GHAR_MFR = 'GharCraft Home Products Pvt. Ltd., Ambattur Industrial Estate, Chennai, Tamil Nadu 600058 (fictional demo manufacturer)';
const WOODVALE_MFR = 'Woodvale Living Furniture LLP, Hosur Road, Bengaluru, Karnataka 560068 (fictional demo manufacturer)';
const GROCERY_NOTE = 'Food products are non-returnable for safety reasons. If your pack arrives damaged or tampered with, contact us within 48 hours for a refund or replacement.';

export const HOME_PRODUCTS: SeedProduct[] = [
  // ───────────────────────────── grocery ─────────────────────────────
  {
    slug: 'desi-harvest-aged-basmati-rice',
    title: 'Desi Harvest Extra-Long Grain Aged Basmati Rice',
    category: 'grocery',
    brand: 'desi-harvest',
    seller: 'rasoiroom',
    review: 'grocery',
    isFeatured: true,
    isReturnable: false,
    description: paragraphs(
      `Aged for a full 18 months, Desi Harvest basmati cooks into long, separate, fluffy grains that elongate up to twice
       their length, with the gentle natural aroma that makes biryani, pulao and jeera rice special. The rice is grown in
       the foothills of the Himalayas by our partner farmer producer organisations and sorted grain by grain with optical
       sorters.`,
      `Each batch is lab-tested for pesticide residue and moisture before packing in a resealable, food-grade pouch that
       keeps it fresh. For best results, rinse twice, soak for 30 minutes and cook in 1:1.75 rice to water.`,
      GROCERY_NOTE,
    ),
    highlights: ['Aged 18 months for fluffy, separate grains', 'Average grain length 8.3 mm, elongates up to 2x', 'Ideal for biryani, pulao and everyday meals', 'Lab-tested for pesticide residue', 'Resealable food-grade pack'],
    specifications: specs({
      Product: { Type: 'Aged basmati rice', 'Grain Length': '8.3 mm (average)', 'Shelf Life': '18 months from packing', Storage: 'Cool, dry place; reseal after use' },
      'Nutrition (per 100 g, approx.)': { Energy: '350 kcal', Protein: '7.5 g', Carbohydrate: '78 g', Fat: '0.6 g' },
    }),
    variants: [
      { sku: 'DH-BASMATI-1KG', title: '1 kg', size: '1 kg', pricePaise: rs(159), mrpPaise: rs(210), stock: 140, weightGrams: 1050 },
      { sku: 'DH-BASMATI-5KG', title: '5 kg', size: '5 kg', pricePaise: rs(699), mrpPaise: rs(999), stock: 85, weightGrams: 5200 },
    ],
    images: ['rice-grains', 'rice-bowl'],
    tags: ['basmati rice', 'rice', 'staples', 'grocery'],
    searchKeywords: ['basmati rice', 'rice 5 kg', 'biryani rice', 'long grain rice', 'chawal'],
    warranty: null,
    countryOfOrigin: 'India',
    manufacturerDetails: DESI_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'desi-harvest-wood-pressed-groundnut-oil',
    title: 'Desi Harvest Wood-Pressed (Kachi Ghani) Groundnut Oil',
    category: 'grocery',
    brand: 'desi-harvest',
    seller: 'rasoiroom',
    review: 'grocery',
    isReturnable: false,
    description: paragraphs(
      `Made the traditional way, our groundnut oil is extracted slowly in a wooden chekku (ghani) at low temperature, which
       preserves the natural nutty aroma, vitamin E and antioxidants that refined oils lose. Nothing is added and nothing
       is removed except the husk.`,
      `Its high smoke point makes it perfect for deep frying, tadkas and everyday South Indian and Gujarati cooking. The
       oil is naturally filtered and packed in a food-grade, light-protective bottle.`,
      GROCERY_NOTE,
    ),
    highlights: ['Traditional wood-pressed (chekku / ghani) extraction', 'Unrefined, no chemicals or preservatives', 'Rich nutty aroma, naturally high in vitamin E', 'High smoke point for frying and tadka', 'Available in 1 L and 5 L'],
    specifications: specs({ Product: { Type: 'Cold / wood-pressed groundnut oil', Processing: 'Unrefined, naturally filtered', 'Shelf Life': '9 months', Storage: 'Away from direct sunlight' } }),
    variants: [
      { sku: 'DH-GNOIL-1L', title: '1 L bottle', size: '1 L', pricePaise: rs(349), mrpPaise: rs(420), stock: 95, weightGrams: 1100 },
      { sku: 'DH-GNOIL-5L', title: '5 L can', size: '5 L', pricePaise: rs(1649), mrpPaise: rs(1999), stock: 30, weightGrams: 5200 },
    ],
    images: ['oil-bottle'],
    tags: ['groundnut oil', 'cooking oil', 'wood pressed', 'cold pressed'],
    searchKeywords: ['groundnut oil', 'peanut oil', 'cold pressed oil', 'kachi ghani oil', 'chekku oil', 'cooking oil'],
    warranty: null,
    countryOfOrigin: 'India',
    manufacturerDetails: DESI_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'desi-harvest-assam-masala-chai',
    title: 'Desi Harvest Assam CTC Masala Chai with Cardamom and Ginger, 500 g',
    category: 'grocery',
    brand: 'desi-harvest',
    seller: 'rasoiroom',
    review: 'grocery',
    isReturnable: false,
    description: paragraphs(
      `Strong, malty Assam CTC tea blended with real green cardamom, dried ginger, cinnamon and a hint of black pepper.
       Just add milk and sugar for the warming, full-bodied masala chai you get at your favourite tapri.`,
      `The tea comes from second-flush gardens in Upper Assam and the spices are ground in small batches so the aroma
       stays fresh. Brew one heaped teaspoon per cup, boil with milk for two minutes and strain.`,
      GROCERY_NOTE,
    ),
    highlights: ['Second-flush Assam CTC for a strong, malty cup', 'Real cardamom, ginger, cinnamon and pepper', 'No artificial flavour or colour', 'Makes about 250 cups', 'Zip-lock aroma-sealed pouch'],
    specifications: specs({ Product: { Type: 'CTC black tea with spices', 'Net Weight': '500 g', Ingredients: 'Assam CTC tea (92%), cardamom, dry ginger, cinnamon, black pepper', 'Shelf Life': '12 months' } }),
    variants: single('DH-MASALACHAI-500', rs(299), rs(375), 120, 550),
    images: ['chai-cup-cookies', 'tea-leaves-spoons', 'tea-cup-pot'],
    tags: ['tea', 'masala chai', 'assam tea'],
    searchKeywords: ['masala chai', 'tea powder', 'assam tea', 'chai patti', 'ctc tea'],
    warranty: null,
    countryOfOrigin: 'India',
    manufacturerDetails: DESI_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'desi-harvest-premium-almonds',
    title: 'Desi Harvest Premium Whole Almonds (Badam), 500 g',
    category: 'grocery',
    brand: 'desi-harvest',
    seller: 'rasoiroom',
    review: 'grocery',
    isReturnable: false,
    description: paragraphs(
      `Large, crunchy, naturally sweet almonds, hand-graded for size and free from broken kernels. They are a wholesome
       source of protein, fibre, vitamin E and healthy fats, perfect for soaking overnight, adding to kheer and halwa, or
       snacking on the go.`,
      `Packed in a nitrogen-flushed, resealable pouch to keep them fresh and crunchy for longer.`,
      GROCERY_NOTE,
    ),
    highlights: ['Large, hand-graded whole kernels', 'Rich in protein, fibre and vitamin E', 'No added salt, sugar or preservatives', 'Nitrogen-flushed resealable pouch', 'Ideal for soaking, sweets and snacking'],
    specifications: specs({ Product: { Type: 'Whole almonds, raw', 'Net Weight': '500 g', 'Shelf Life': '9 months' } }),
    variants: single('DH-ALMOND-500', rs(549), rs(799), 75, 550),
    images: ['almonds'],
    tags: ['almonds', 'dry fruits', 'healthy snacks'],
    searchKeywords: ['almonds', 'badam', 'dry fruits', 'nuts', 'healthy snack'],
    warranty: null,
    countryOfOrigin: 'United States of America',
    manufacturerDetails: DESI_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'desi-harvest-raw-forest-honey',
    title: 'Desi Harvest Raw Forest Honey, Unprocessed and Unheated, 500 g',
    category: 'grocery',
    brand: 'desi-harvest',
    seller: 'rasoiroom',
    review: 'grocery',
    isReturnable: false,
    description: paragraphs(
      `Collected by tribal honey hunters from the forests of the Western Ghats, this raw honey is never heated or
       ultra-filtered, so it keeps its natural enzymes, pollen and rich, complex flavour. It is tested for purity and free
       from added sugar syrups.`,
      `Raw honey may crystallise in cooler weather; that is a sign of purity. Just place the jar in warm water to
       liquefy. Enjoy it with warm water and lemon in the morning, drizzled over toast, or in your tea.`,
      GROCERY_NOTE,
    ),
    highlights: ['Raw, unheated and unprocessed', 'Wild-harvested from the Western Ghats', 'Tested free of added sugar syrups', 'Natural crystallisation is a sign of purity', 'Glass jar, 500 g'],
    specifications: specs({ Product: { Type: 'Raw multifloral forest honey', 'Net Weight': '500 g', Packaging: 'Glass jar', 'Shelf Life': '24 months' } }),
    variants: single('DH-HONEY-500', rs(329), rs(450), 4, 800),
    lowStockThreshold: 6,
    images: ['honey-jar', 'honey-dipper', 'honey-drip'],
    tags: ['honey', 'raw honey', 'organic'],
    searchKeywords: ['honey', 'raw honey', 'pure honey', 'forest honey', 'shahad'],
    warranty: null,
    countryOfOrigin: 'India',
    manufacturerDetails: DESI_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'desi-harvest-whole-wheat-chakki-atta',
    title: 'Desi Harvest 100% Whole Wheat Chakki Atta, 10 kg',
    category: 'grocery',
    brand: 'desi-harvest',
    seller: 'rasoiroom',
    review: 'grocery',
    isReturnable: false,
    description: paragraphs(
      `Made from premium Sharbati wheat from Madhya Pradesh and stone-ground in a traditional chakki, this atta retains the
       bran and germ for more fibre and a naturally sweet taste. It absorbs more water, so rotis stay soft and fluffy for
       hours, even in your child's lunch box.`,
      `No maida is added. The flour is packed in a sturdy, moisture-proof bag with a handle for easy storage.`,
      GROCERY_NOTE,
    ),
    highlights: ['100% whole wheat, zero maida', 'Stone-ground (chakki) for natural taste', 'Soft rotis that stay fresh longer', 'High in dietary fibre', 'Moisture-proof 10 kg bag with handle'],
    specifications: specs({ Product: { Type: 'Whole wheat flour (atta)', Wheat: 'Sharbati', 'Net Weight': '10 kg', 'Shelf Life': '4 months' } }),
    variants: [
      { sku: 'DH-ATTA-5KG', title: '5 kg', size: '5 kg', pricePaise: rs(259), mrpPaise: rs(299), stock: 90, weightGrams: 5200 },
      { sku: 'DH-ATTA-10KG', title: '10 kg', size: '10 kg', pricePaise: rs(479), mrpPaise: rs(560), stock: 70, weightGrams: 10300 },
    ],
    images: ['flour-sack', 'wheat-grains'],
    tags: ['atta', 'wheat flour', 'staples'],
    searchKeywords: ['atta', 'wheat flour', 'chakki atta', 'gehu atta', 'aata 10 kg'],
    warranty: null,
    countryOfOrigin: 'India',
    manufacturerDetails: DESI_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'desi-harvest-everyday-masala-combo',
    title: 'Desi Harvest Everyday Masala Combo: Turmeric, Red Chilli, Coriander and Garam Masala (4 x 200 g)',
    category: 'grocery',
    brand: 'desi-harvest',
    seller: 'rasoiroom',
    review: 'grocery',
    isReturnable: false,
    description: paragraphs(
      `The four spices every Indian kitchen uses daily, in one value pack. High-curcumin Lakadong turmeric, vibrant
       Byadgi-style red chilli for colour with moderate heat, fresh-ground coriander and a fragrant 13-spice garam masala.`,
      `All spices are steam-sterilised, ground at low temperature to keep their essential oils, and packed in aroma-lock
       pouches. No added colour, salt or fillers.`,
      GROCERY_NOTE,
    ),
    highlights: ['4 essentials x 200 g each', 'High-curcumin Lakadong turmeric', 'Low-temperature ground for aroma', 'Steam-sterilised, no added colour', 'Aroma-lock zip pouches'],
    specifications: specs({ Product: { Contents: 'Turmeric, red chilli, coriander, garam masala (200 g each)', 'Net Weight': '800 g', 'Shelf Life': '12 months' } }),
    variants: single('DH-MASALA-COMBO4', rs(399), rs(560), 64, 900),
    images: ['spices-spoons', 'spices-bowls', 'spices-flatlay'],
    tags: ['spices', 'masala', 'combo'],
    searchKeywords: ['spices', 'masala combo', 'haldi', 'mirchi powder', 'dhaniya powder', 'garam masala'],
    warranty: null,
    countryOfOrigin: 'India',
    manufacturerDetails: DESI_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'desi-harvest-coorg-arabica-coffee',
    title: 'Desi Harvest Coorg Arabica Medium Roast Whole Coffee Beans, 250 g',
    category: 'grocery',
    brand: 'desi-harvest',
    seller: 'rasoiroom',
    review: 'grocery',
    isReturnable: false,
    description: paragraphs(
      `Single-estate arabica grown under shade trees in Coorg, roasted to a balanced medium profile with notes of milk
       chocolate, jaggery and orange peel. Low acidity and a smooth body make it lovely as a pour-over, French press,
       espresso or South Indian filter coffee.`,
      `Beans are roasted to order every week and packed in a one-way valve bag to keep them fresh. Choose whole beans or
       ask for a specific grind in the order notes.`,
      GROCERY_NOTE,
    ),
    highlights: ['Single-estate Coorg arabica', 'Medium roast: chocolate, jaggery and orange notes', 'Roasted weekly, packed fresh', 'One-way valve bag', 'Great for filter, pour-over and espresso'],
    specifications: specs({ Product: { Type: 'Whole coffee beans', Origin: 'Coorg, Karnataka', Roast: 'Medium', 'Net Weight': '250 g', 'Shelf Life': '6 months' } }),
    variants: single('DH-COFFEE-250', rs(449), rs(599), 48, 300),
    images: ['coffee-beans', 'coffee-cup'],
    tags: ['coffee', 'arabica', 'coffee beans'],
    searchKeywords: ['coffee beans', 'arabica coffee', 'filter coffee', 'coorg coffee', 'whole bean coffee'],
    warranty: null,
    countryOfOrigin: 'India',
    manufacturerDetails: DESI_MFR,
    returnWindowDays: 7,
  },

  // ───────────────────────────── home & kitchen ─────────────────────────────
  {
    slug: 'gharcraft-hard-anodised-cookware-set',
    title: 'GharCraft Hard-Anodised Non-Stick Cookware Set, 5 Pieces (Kadhai, Tawa, Fry Pan, Saucepan, Lids)',
    category: 'home-and-kitchen',
    brand: 'gharcraft',
    seller: 'rasoiroom',
    review: 'kitchen',
    isFeatured: true,
    description: paragraphs(
      `Everything you need for everyday Indian cooking in one durable set. The 4.6 mm thick hard-anodised aluminium body
       heats evenly without hot spots, and the three-layer, PFOA-free non-stick coating lets you cook with very little oil
       while making clean-up effortless.`,
      `The set includes a 24 cm kadhai with glass lid, a 26 cm flat tawa, a 22 cm fry pan and a 16 cm saucepan with glass
       lid. All pieces work on gas and induction cooktops, and the cool-touch riveted handles stay firm for years.`,
      `Care: use wooden or silicone spatulas, hand wash with a soft sponge and avoid heating empty.`,
    ),
    highlights: ['4.6 mm hard-anodised body for even heating', '3-layer PFOA-free non-stick coating', 'Gas and induction compatible', 'Toughened glass lids with steam vents', 'Cool-touch riveted handles'],
    specifications: specs({ Product: { Material: 'Hard-anodised aluminium', Coating: '3-layer non-stick, PFOA free', 'Set Contents': 'Kadhai 24 cm + lid, tawa 26 cm, fry pan 22 cm, saucepan 16 cm + lid', Compatibility: 'Gas, induction' } }),
    variants: single('GC-COOKSET5', rs(2799), rs(5499), 34, 5200),
    images: ['cookware-set-black', 'kitchen-cookware-counter'],
    tags: ['cookware set', 'non stick', 'induction', 'kitchen'],
    searchKeywords: ['cookware set', 'non stick cookware', 'kadhai', 'tawa', 'induction cookware', 'pots and pans'],
    warranty: '2 years warranty on the non-stick coating',
    countryOfOrigin: 'India',
    manufacturerDetails: GHAR_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'gharcraft-enamelled-cast-iron-casserole',
    title: 'GharCraft Enamelled Cast-Iron Casserole (Dutch Oven) with Lid, 4.5 L - Flame Orange',
    category: 'home-and-kitchen',
    brand: 'gharcraft',
    seller: 'rasoiroom',
    review: 'kitchen',
    description: paragraphs(
      `A beautiful heirloom pot for slow-cooked dals, biryanis, curries, soups and even baked bread. Heavy cast iron holds
       and spreads heat evenly, while the chip-resistant glossy enamel needs no seasoning and will not react with tomatoes
       or tamarind.`,
      `The tight-fitting lid has self-basting spikes that drip moisture back onto your food, keeping meat tender and rice
       fluffy. Oven-safe to 260°C and works on gas, induction and electric hobs. It goes straight from stove to table.`,
      `Care: hand wash recommended; let it cool before washing.`,
    ),
    highlights: ['Heavy cast iron for even, slow cooking', 'Chip-resistant enamel, no seasoning needed', 'Self-basting lid keeps food moist', 'Oven-safe to 260°C, induction compatible', 'Serves 4–6'],
    specifications: specs({ Product: { Material: 'Enamelled cast iron', Capacity: '4.5 L', Diameter: '24 cm', Compatibility: 'Gas, induction, electric, oven', Weight: '4.8 kg' } }),
    variants: single('GC-DUTCH45-ORG', rs(3499), rs(6999), 15, 5800, { color: 'Flame Orange', colorHex: '#E2582C', title: 'Flame Orange' }),
    images: ['dutch-oven-orange'],
    tags: ['dutch oven', 'cast iron', 'casserole'],
    searchKeywords: ['dutch oven', 'cast iron pot', 'casserole', 'enamel pot', 'biryani handi'],
    warranty: '5 years warranty',
    countryOfOrigin: 'India',
    manufacturerDetails: GHAR_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'gharcraft-powermix-mixer-grinder',
    title: 'GharCraft PowerMix 750 W Mixer Grinder with 4 Jars (Including Juicer Jar)',
    category: 'home-and-kitchen',
    brand: 'gharcraft',
    seller: 'rasoiroom',
    review: 'kitchen',
    isFeatured: true,
    description: paragraphs(
      `A 750 W copper-wound motor powers through idli-dosa batter, tough masalas, chutneys and smoothies with ease. Four
       stainless-steel jars cover every need: a 1.5 L wet-grinding jar, a 1 L dry-grinding jar, a 0.4 L chutney jar and a
       1.5 L transparent juicer jar with a fruit filter.`,
      `Leak-proof lids with flow breakers, a 3-speed knob with pulse, and overload protection that switches the motor off
       before it overheats make it safe and reliable for daily use. Rubber feet keep it stable on the counter.`,
      `In the box: motor unit, 4 jars with lids, spatula and user manual.`,
    ),
    highlights: ['750 W copper motor, 3 speeds with pulse', '4 jars: wet, dry, chutney and juicer', 'Stainless-steel blades and leak-proof lids', 'Overload protection', 'Anti-skid rubber feet'],
    specifications: specs({ Product: { Power: '750 W', Speed: '3 + pulse', Jars: '1.5 L wet, 1 L dry, 0.4 L chutney, 1.5 L juicer', 'Motor Winding': 'Copper', Voltage: '230 V AC' } }),
    variants: single('GC-POWERMIX750', rs(2999), rs(5200), 26, 5500, { color: 'White & Grey', colorHex: '#E5E7EB', title: 'White & Grey' }),
    images: ['blender-fruits', 'kitchen-lifestyle'],
    tags: ['mixer grinder', 'kitchen appliance', 'juicer'],
    searchKeywords: ['mixer grinder', 'mixie', 'juicer mixer grinder', '750 watt mixer', 'blender'],
    warranty: '2 years on product, 5 years on motor',
    countryOfOrigin: 'India',
    manufacturerDetails: GHAR_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'gharcraft-stoneware-dinner-set-18',
    title: 'GharCraft Handcrafted Stoneware Dinner Set, 18 Pieces (Service for 6)',
    category: 'home-and-kitchen',
    brand: 'gharcraft',
    seller: 'rasoiroom',
    review: 'kitchen',
    description: paragraphs(
      `Bring a café-style warmth to your dining table. Each piece in this 18-piece stoneware set is glazed by hand, so
       subtle variations in colour make every plate unique. The set includes six 27 cm dinner plates, six 18 cm quarter
       plates and six 450 ml bowls, perfect for rice, dal, curries and salads.`,
      `The high-fired stoneware is chip-resistant, microwave and dishwasher safe, and lead- and cadmium-free.`,
    ),
    highlights: ['18 pieces: 6 dinner plates, 6 quarter plates, 6 bowls', 'Hand-glazed, each piece unique', 'Microwave and dishwasher safe', 'Chip-resistant high-fired stoneware', 'Lead and cadmium free'],
    specifications: specs({ Product: { Material: 'Stoneware', 'Set Contents': '6 x 27 cm plates, 6 x 18 cm plates, 6 x 450 ml bowls', 'Microwave Safe': 'Yes', 'Dishwasher Safe': 'Yes' } }),
    variants: single('GC-DINNER18', rs(2299), rs(4499), 22, 9000, { color: 'Sea Blue', colorHex: '#6C8EAD', title: 'Sea Blue' }),
    images: ['plates-stack', 'bowls-ceramic', 'cups-ceramic'],
    tags: ['dinner set', 'stoneware', 'tableware'],
    searchKeywords: ['dinner set', 'plates set', 'ceramic dinner set', 'stoneware plates', 'crockery'],
    warranty: null,
    countryOfOrigin: 'India',
    manufacturerDetails: GHAR_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'gharcraft-insulated-steel-bottle',
    title: 'GharCraft Vacuum Insulated Stainless Steel Water Bottle, 1 L',
    category: 'home-and-kitchen',
    brand: 'gharcraft',
    seller: 'rasoiroom',
    review: 'kitchen',
    description: paragraphs(
      `Double-wall vacuum insulation keeps water ice-cold for 24 hours and tea hot for 12, from your morning commute to
       evening cricket practice. Made from food-grade 304 stainless steel, it does not retain smells or flavours.`,
      `The powder-coated finish is sweat-free and easy to grip, and the leak-proof cap fits most car cup holders.`,
    ),
    highlights: ['Cold 24 h / hot 12 h', 'Food-grade 304 stainless steel', 'Leak-proof cap', 'Sweat-free powder-coated grip', 'BPA free'],
    specifications: specs({ Product: { Capacity: '1 L', Material: '304 stainless steel', Insulation: 'Double-wall vacuum' } }),
    variants: colourVariants({ sku: 'GC-BOTTLE1L', colours: [{ name: 'Sage Green', hex: '#6B8F71', code: 'SGE' }], pricePaise: rs(699), mrpPaise: rs(1299), stock: [80], weightGrams: 500 }),
    images: ['bottle-green'],
    tags: ['water bottle', 'steel bottle', 'insulated'],
    searchKeywords: ['steel bottle', 'water bottle', 'insulated bottle', 'flask', '1 litre bottle'],
    warranty: '1 year warranty on insulation',
    countryOfOrigin: 'India',
    manufacturerDetails: GHAR_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'gharcraft-cotton-double-bedsheet',
    title: 'GharCraft 300 TC 100% Cotton Double Bedsheet with 2 Pillow Covers',
    category: 'home-and-kitchen',
    brand: 'gharcraft',
    seller: 'rasoiroom',
    review: 'kitchen',
    description: paragraphs(
      `Sleep better on soft, breathable 300 thread-count cotton sateen. This king-size flat sheet (274 x 274 cm) tucks in
       generously on double and queen beds, and the two matching pillow covers have envelope closures.`,
      `The sateen weave gives a subtle sheen and a silky hand-feel that gets softer with every wash, while azo-free dyes keep
       colours rich. Choose calm Ash Grey or classic Ivory.`,
      `Care: machine wash cold, tumble dry low; iron on medium if desired.`,
    ),
    highlights: ['300 TC 100% cotton sateen', 'Extra-large 274 x 274 cm flat sheet', '2 matching pillow covers (46 x 69 cm)', 'Gets softer with every wash', 'Azo-free dyes'],
    specifications: specs({ Product: { Fabric: '100% cotton sateen', 'Thread Count': '300', 'Bedsheet Size': '274 x 274 cm', 'Pillow Cover Size': '46 x 69 cm (2)' } }),
    variants: colourVariants({ sku: 'GC-BEDSHEET300', colours: [{ name: 'Ash Grey', hex: '#A3A6AA', code: 'GRY' }, { name: 'Ivory', hex: '#F4EFE6', code: 'IVR' }], pricePaise: rs(999), mrpPaise: rs(2199), stock: [45, 38], weightGrams: 1200 }),
    images: ['bedroom-grey', 'bed-luxury', 'pillow-yellow'],
    tags: ['bedsheet', 'bedding', 'cotton'],
    searchKeywords: ['bedsheet', 'double bedsheet', 'cotton bedsheet', 'king size bedsheet', 'bed linen'],
    warranty: null,
    countryOfOrigin: 'India',
    manufacturerDetails: GHAR_MFR,
    returnWindowDays: 7,
  },

  // ───────────────────────────── furniture ─────────────────────────────
  {
    slug: 'woodvale-oslo-3-seater-velvet-sofa',
    title: 'Woodvale Oslo 3-Seater Velvet Sofa with Solid Wood Legs',
    category: 'furniture',
    brand: 'woodvale',
    seller: 'rasoiroom',
    review: 'furniture',
    isFeatured: true,
    isCodAvailable: false,
    lowStockThreshold: 3,
    description: paragraphs(
      `The Oslo sofa brings mid-century charm to modern Indian living rooms. Its clean, track-arm silhouette is upholstered
       in a soft, stain-resistant performance velvet over high-resilience foam and pocket springs, so it stays plush and
       supportive for years.`,
      `The frame is made from kiln-dried seasoned wood and engineered plywood, raised on tapered solid sheesham legs. At
       200 cm wide, it seats three adults comfortably and fits most apartments. Choose a rich Emerald Green or a calm Stone
       Grey.`,
      `Delivery and assembly: ships in two boxes; legs attach in minutes. Free assembly support in metro cities.`,
    ),
    highlights: ['Stain-resistant performance velvet', 'High-resilience foam with pocket springs', 'Kiln-dried wood frame, solid sheesham legs', '200 cm wide, seats three', 'Emerald Green and Stone Grey'],
    specifications: specs({
      Product: { Material: 'Performance velvet, HR foam, pocket springs', Frame: 'Seasoned wood and engineered plywood', Legs: 'Solid sheesham wood', Seating: '3 seater' },
      Dimensions: { Width: '200 cm', Depth: '86 cm', Height: '82 cm', 'Seat Height': '44 cm' },
      Care: { Instructions: 'Vacuum regularly; blot spills immediately with a damp cloth' },
    }),
    variants: colourVariants({ sku: 'WV-OSLO3', colours: [{ name: 'Emerald Green', hex: '#1F5D50', code: 'GRN' }, { name: 'Stone Grey', hex: '#8A8D91', code: 'GRY' }], pricePaise: rs(24999), mrpPaise: rs(44999), stock: [3, 2], weightGrams: 45000 }),
    images: ['sofa-green-velvet', 'sofa-grey-living', 'living-room-loft'],
    tags: ['sofa', '3 seater', 'velvet', 'living room'],
    searchKeywords: ['sofa', '3 seater sofa', 'velvet sofa', 'living room furniture', 'couch'],
    warranty: '3 years warranty on frame against manufacturing defects',
    countryOfOrigin: 'India',
    manufacturerDetails: WOODVALE_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'woodvale-ergo-pro-office-chair',
    title: 'Woodvale Ergo Pro High-Back Office Chair with Adjustable Lumbar Support',
    category: 'furniture',
    brand: 'woodvale',
    seller: 'rasoiroom',
    review: 'furniture',
    description: paragraphs(
      `Long workdays are easier on your back with the Ergo Pro. The breathable mesh back follows the curve of your spine,
       an adjustable lumbar pad supports your lower back, and the 3D armrests move up, down, forward and sideways to match
       your desk height.`,
      `The synchronised tilt mechanism reclines up to 128 degrees and locks in four positions, while the moulded-foam seat
       slides forward and back for shorter and taller users. A Class-4 gas lift, a nylon base and silent PU castors make
       it sturdy enough for 120 kg.`,
      `Assembly: tool-free in about 15 minutes; instructions included.`,
    ),
    highlights: ['Breathable mesh high back with headrest', 'Adjustable lumbar support and seat depth', '3D adjustable armrests', 'Synchro-tilt, locks in 4 positions', 'Class-4 gas lift, supports up to 120 kg'],
    specifications: specs({ Product: { Back: 'Mesh with adjustable lumbar', Seat: 'Moulded foam, sliding', Armrests: '3D adjustable', Mechanism: 'Synchro-tilt, 4-position lock', 'Max Load': '120 kg' } }),
    variants: single('WV-ERGOPRO-BLK', rs(8999), rs(16999), 20, 18000, { color: 'Black', colorHex: '#111111', title: 'Black' }),
    images: ['office-desk-chair', 'desk-setup-chair'],
    tags: ['office chair', 'ergonomic chair', 'work from home'],
    searchKeywords: ['office chair', 'ergonomic chair', 'study chair', 'work from home chair', 'mesh chair'],
    warranty: '3 years warranty on mechanism and gas lift',
    countryOfOrigin: 'India',
    manufacturerDetails: WOODVALE_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'woodvale-nordic-study-table',
    title: 'Woodvale Nordic Study Table with Drawer and Cable Management, 100 x 50 cm',
    category: 'furniture',
    brand: 'woodvale',
    seller: 'rasoiroom',
    review: 'furniture',
    description: paragraphs(
      `A clean, Scandinavian-inspired desk that fits neatly into bedrooms and compact home offices. The 25 mm thick
       engineered-wood top in a warm oak finish resists scratches and stains, and the solid rubberwood legs are angled
       for stability.`,
      `A slim drawer keeps stationery out of sight and a rear cable channel tidies chargers and laptop cables. At 100 x 50
       cm it has room for a laptop, a monitor and your books.`,
      `Assembly: easy home assembly in about 30 minutes; all tools included.`,
    ),
    highlights: ['25 mm scratch-resistant oak-finish top', 'Solid rubberwood angled legs', 'Slim storage drawer', 'Rear cable-management channel', 'Compact 100 x 50 cm footprint'],
    specifications: specs({ Product: { 'Top Material': 'Engineered wood, oak laminate', Legs: 'Solid rubberwood', Dimensions: '100 x 50 x 75 cm', 'Max Load': '50 kg' } }),
    variants: single('WV-NORDICDESK', rs(6499), rs(11999), 17, 16000, { color: 'Natural Oak', colorHex: '#C8A27C', title: 'Natural Oak' }),
    images: ['study-desk', 'desk-wood-lamp', 'home-office-green'],
    tags: ['study table', 'desk', 'home office'],
    searchKeywords: ['study table', 'computer table', 'office desk', 'work from home desk', 'writing desk'],
    warranty: '1 year warranty against manufacturing defects',
    countryOfOrigin: 'India',
    manufacturerDetails: WOODVALE_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'woodvale-wingback-accent-armchair',
    title: 'Woodvale Tufted Wingback Accent Armchair - Mustard Yellow',
    category: 'furniture',
    brand: 'woodvale',
    seller: 'rasoiroom',
    review: 'furniture',
    isCodAvailable: false,
    description: paragraphs(
      `Create a cosy reading corner with this button-tufted wingback armchair. The deep seat and gently curved wings cradle
       you, while the mustard-yellow fabric adds a cheerful pop of colour to living rooms and bedrooms.`,
      `High-density foam cushioning, a solid wood frame and tapered wooden legs make it as durable as it is
       good-looking. Pair it with a floor lamp and a side table for the perfect weekend nook.`,
    ),
    highlights: ['Button-tufted wingback design', 'High-density foam cushioning', 'Solid wood frame', 'Durable textured fabric', 'Statement mustard colour'],
    specifications: specs({ Product: { Upholstery: 'Textured polyester fabric', Frame: 'Solid wood', Dimensions: '76 x 82 x 98 cm', 'Seat Height': '45 cm' } }),
    variants: single('WV-WINGBACK-MSTD', rs(9999), rs(17999), 9, 22000, { color: 'Mustard Yellow', colorHex: '#D4A017', title: 'Mustard Yellow' }),
    images: ['armchair-mustard', 'armchair-yellow-room'],
    tags: ['armchair', 'accent chair', 'living room'],
    searchKeywords: ['armchair', 'accent chair', 'lounge chair', 'reading chair', 'wingback chair'],
    warranty: '1 year warranty against manufacturing defects',
    countryOfOrigin: 'India',
    manufacturerDetails: WOODVALE_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'woodvale-floating-wall-shelves-set-3',
    title: 'Woodvale Floating Wall Shelves, Set of 3 (60, 45 and 30 cm)',
    category: 'furniture',
    brand: 'woodvale',
    seller: 'rasoiroom',
    review: 'furniture',
    description: paragraphs(
      `Display books, plants, photo frames and collectibles without taking up floor space. This set of three floating
       shelves in graduated sizes creates a stylish, layered look on any wall.`,
      `Concealed steel brackets give a clean, floating finish and hold up to 10 kg per shelf. Wall plugs, screws and a
       paper template are included for quick installation.`,
    ),
    highlights: ['Set of 3: 60, 45 and 30 cm', 'Concealed steel brackets', 'Holds up to 10 kg per shelf', 'Walnut finish engineered wood', 'Mounting hardware and template included'],
    specifications: specs({ Product: { Material: 'Engineered wood, walnut finish', Sizes: '60 x 15 cm, 45 x 15 cm, 30 x 15 cm', 'Max Load': '10 kg per shelf' } }),
    variants: single('WV-SHELF3-WAL', rs(1299), rs(2499), 40, 3500, { color: 'Walnut', colorHex: '#5C4033', title: 'Walnut' }),
    images: ['wall-shelves', 'wall-cabinet'],
    tags: ['wall shelf', 'storage', 'decor'],
    searchKeywords: ['wall shelf', 'floating shelves', 'wall mounted shelf', 'book shelf', 'wall decor'],
    warranty: null,
    countryOfOrigin: 'India',
    manufacturerDetails: WOODVALE_MFR,
    returnWindowDays: 7,
  },
];
