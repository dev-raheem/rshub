import type { SeedProduct } from '../types.js';
import { colourVariants, paragraphs, rs, single, specs } from './helpers.js';

const VOLTIX_MFR = 'Voltix Electronics Pvt. Ltd., Plot 22, Sector 63, Noida, Uttar Pradesh 201301 (fictional demo manufacturer)';
const ORBIQ_MFR = 'Orbiq Mobility India Pvt. Ltd., SIPCOT Industrial Park, Sriperumbudur, Tamil Nadu 602105 (fictional demo manufacturer)';
const KRYTOS_MFR = 'Krytos Computing India LLP, Electronic City Phase 1, Bengaluru, Karnataka 560100 (fictional demo manufacturer)';
const ECHORA_MFR = 'Echora Audio Pvt. Ltd., Peenya Industrial Area, Bengaluru, Karnataka 560058 (fictional demo manufacturer)';

export const ELECTRONICS_PRODUCTS: SeedProduct[] = [
  // ───────────────────────────── mobiles ─────────────────────────────
  {
    slug: 'voltix-nova-5g',
    title: 'Voltix Nova 5G (8 GB RAM, 128 GB) - Midnight Black',
    category: 'mobiles',
    brand: 'voltix',
    seller: 'technest',
    review: 'phone',
    isFeatured: true,
    description: paragraphs(
      `The Voltix Nova 5G is the everyday smartphone that simply gets everything right. A 6.67-inch 120 Hz AMOLED display
       makes scrolling feel effortless and stays readable in harsh afternoon sunlight thanks to 1,800 nits of peak
       brightness. Under the hood, a 6 nm octa-core processor and 8 GB of LPDDR4X RAM keep social apps, UPI payments and
       casual games running smoothly, while 5G on all major Indian bands means you are ready for faster networks in your
       city.`,
      `The 50 MP main camera with optical image stabilisation captures sharp, true-to-life photos in daylight and
       surprisingly clean shots at night, and the 16 MP front camera is tuned for natural skin tones on video calls.
       A 5,500 mAh battery comfortably lasts a full day of heavy use, and 45 W fast charging takes it from empty to
       70 percent in about 30 minutes.`,
      `Voltix OS 3 is clean, ad-free and comes with three years of OS upgrades and four years of security patches. In the
       box: handset, 45 W charger, USB Type-C cable, transparent protective case, SIM ejector tool and quick start guide.`,
    ),
    highlights: [
      '6.67" FHD+ AMOLED display, 120 Hz refresh rate, 1,800 nits peak brightness',
      '50 MP OIS main camera + 8 MP ultra-wide, 16 MP selfie camera',
      '6 nm octa-core processor with 8 GB RAM and up to 256 GB storage',
      '5,500 mAh battery with 45 W fast charging (charger in the box)',
      'Dual 5G SIM, 3 years of OS upgrades and 4 years of security updates',
    ],
    specifications: specs({
      General: { 'Model Name': 'Nova 5G', Colour: 'Midnight Black / Glacier Blue', 'SIM Type': 'Dual SIM (Nano + Nano), dual standby', 'In the Box': 'Handset, 45 W charger, Type-C cable, case, SIM tool' },
      Display: { 'Screen Size': '6.67 inch (16.94 cm)', Resolution: '2400 x 1080 pixels', Type: 'AMOLED, 120 Hz', 'Peak Brightness': '1,800 nits' },
      Performance: { Processor: '6 nm octa-core, up to 2.4 GHz', RAM: '8 GB LPDDR4X', Storage: '128 GB / 256 GB UFS 2.2', 'Operating System': 'Voltix OS 3' },
      Camera: { 'Rear Camera': '50 MP (OIS) + 8 MP ultra-wide', 'Front Camera': '16 MP', Video: '4K at 30 fps' },
      Battery: { Capacity: '5,500 mAh', Charging: '45 W wired fast charging' },
      Connectivity: { Network: '5G / 4G LTE', 'Wi-Fi': 'Wi-Fi 5 dual band', Bluetooth: '5.3', Ports: 'USB Type-C, 3.5 mm audio jack' },
    }),
    variants: [
      { sku: 'VLX-NOVA5G-8-128-BLK', title: '8 GB RAM · 128 GB · Midnight Black', color: 'Midnight Black', colorHex: '#1C1C1E', attributes: { ram: '8 GB', storage: '128 GB' }, pricePaise: rs(17999), mrpPaise: rs(22999), stock: 38, weightGrams: 450 },
      { sku: 'VLX-NOVA5G-8-256-BLK', title: '8 GB RAM · 256 GB · Midnight Black', color: 'Midnight Black', colorHex: '#1C1C1E', attributes: { ram: '8 GB', storage: '256 GB' }, pricePaise: rs(19999), mrpPaise: rs(24999), stock: 24, weightGrams: 450 },
      { sku: 'VLX-NOVA5G-8-128-BLU', title: '8 GB RAM · 128 GB · Glacier Blue', color: 'Glacier Blue', colorHex: '#9EC9E2', attributes: { ram: '8 GB', storage: '128 GB' }, pricePaise: rs(17999), mrpPaise: rs(22999), stock: 30, weightGrams: 450 },
      { sku: 'VLX-NOVA5G-8-256-BLU', title: '8 GB RAM · 256 GB · Glacier Blue', color: 'Glacier Blue', colorHex: '#9EC9E2', attributes: { ram: '8 GB', storage: '256 GB' }, pricePaise: rs(19999), mrpPaise: rs(24999), stock: 16, weightGrams: 450 },
    ],
    images: ['phone-dark-lockscreen', 'phone-hand-camera', 'phone-front-white'],
    tags: ['5g', 'smartphone', 'amoled', 'fast charging', 'under 20000'],
    searchKeywords: ['voltix nova', 'nova 5g', 'mobile phone', '5g phone', 'smartphone under 20000', 'amoled phone', '8gb ram phone'],
    warranty: '1 year manufacturer warranty on the device and 6 months on in-box accessories',
    countryOfOrigin: 'India',
    manufacturerDetails: VOLTIX_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'voltix-nova-pro-5g',
    title: 'Voltix Nova Pro 5G (12 GB RAM, 256 GB) - Sunset Red',
    category: 'mobiles',
    brand: 'voltix',
    seller: 'technest',
    review: 'phone',
    isFeatured: true,
    description: paragraphs(
      `The Nova Pro 5G takes everything people love about the Nova series and adds flagship-grade cameras and a curved
       6.78-inch 1.5K AMOLED display with 144 Hz refresh. The 4 nm octa-core chipset with 12 GB of LPDDR5 RAM handles
       multitasking, 4K video editing and high-frame-rate gaming without breaking a sweat, and a vapour-chamber cooling
       system keeps it comfortable to hold during long sessions.`,
      `Photography is where the Nova Pro shines: a 50 MP main sensor with a large 1/1.56-inch format, a 50 MP 2.5x
       portrait telephoto and a 12 MP ultra-wide cover every situation, from street food at night to family portraits.
       The 5,000 mAh battery supports 80 W wired and 15 W wireless charging, and an IP65 rating protects against dust and
       monsoon splashes.`,
      `Voltix OS 3 ships with four years of OS upgrades and five years of security patches. In the box: handset, 80 W
       charger, USB Type-C cable, premium vegan-leather case and quick start guide.`,
    ),
    highlights: [
      '6.78" curved 1.5K AMOLED display with 144 Hz refresh and HDR10+',
      '50 MP main + 50 MP 2.5x telephoto + 12 MP ultra-wide cameras',
      '4 nm flagship-class processor, 12 GB LPDDR5 RAM, 256 GB UFS 4.0 storage',
      '5,000 mAh battery with 80 W wired and 15 W wireless charging',
      'IP65 dust and splash resistance, in-display fingerprint sensor',
    ],
    specifications: specs({
      General: { 'Model Name': 'Nova Pro 5G', Colour: 'Sunset Red / Graphite Grey', 'SIM Type': 'Dual SIM (Nano + eSIM)', 'In the Box': 'Handset, 80 W charger, Type-C cable, case' },
      Display: { 'Screen Size': '6.78 inch (17.22 cm)', Resolution: '2780 x 1264 pixels', Type: 'Curved AMOLED, 144 Hz, HDR10+' },
      Performance: { Processor: '4 nm octa-core, up to 3.2 GHz', RAM: '12 GB LPDDR5', Storage: '256 GB UFS 4.0', 'Operating System': 'Voltix OS 3' },
      Camera: { 'Rear Camera': '50 MP main (OIS) + 50 MP telephoto + 12 MP ultra-wide', 'Front Camera': '32 MP', Video: '4K at 60 fps' },
      Battery: { Capacity: '5,000 mAh', Charging: '80 W wired, 15 W wireless' },
      Build: { Protection: 'IP65', Weight: '192 g' },
    }),
    variants: [
      { sku: 'VLX-NOVAPRO-12-256-RED', title: '12 GB RAM · 256 GB · Sunset Red', color: 'Sunset Red', colorHex: '#C2362B', attributes: { ram: '12 GB', storage: '256 GB' }, pricePaise: rs(29999), mrpPaise: rs(36999), stock: 22, weightGrams: 480 },
      { sku: 'VLX-NOVAPRO-12-256-GRY', title: '12 GB RAM · 256 GB · Graphite Grey', color: 'Graphite Grey', colorHex: '#3A3B3F', attributes: { ram: '12 GB', storage: '256 GB' }, pricePaise: rs(29999), mrpPaise: rs(36999), stock: 18, weightGrams: 480 },
    ],
    images: ['phone-red-wallpaper', 'phone-dark-angle', 'phone-hand-neon'],
    tags: ['5g', 'flagship', 'camera phone', 'wireless charging'],
    searchKeywords: ['voltix nova pro', 'camera phone', 'flagship phone', '12gb ram mobile', 'curved display phone', 'wireless charging phone'],
    warranty: '1 year manufacturer warranty on the device and 6 months on in-box accessories',
    countryOfOrigin: 'India',
    manufacturerDetails: VOLTIX_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'orbiq-z12-5g',
    title: 'Orbiq Z12 5G (6 GB RAM, 128 GB) - Pearl White',
    category: 'mobiles',
    brand: 'orbiq',
    seller: 'technest',
    review: 'phone',
    description: paragraphs(
      `The Orbiq Z12 5G is a dependable mid-range phone for students and first-time smartphone buyers who want 5G without
       compromise. Its 6.6-inch 90 Hz display is bright and colourful, the 6 nm processor keeps everyday apps snappy and
       the clean Orbiq UI 6 has no pre-installed games or lock-screen ads.`,
      `A 6,000 mAh battery easily stretches to two days of moderate use, and 33 W charging tops it up quickly. The 50 MP
       AI dual camera takes crisp daylight photos and the 8 MP selfie camera works well for video calls. You also get a
       side-mounted fingerprint sensor, expandable storage up to 1 TB and a 3.5 mm headphone jack.`,
      `In the box: handset, 33 W charger, USB Type-C cable, protective case and SIM ejector tool. Orbiq promises two OS
       upgrades and three years of security patches.`,
    ),
    highlights: [
      '6.6" FHD+ 90 Hz display with Eye Comfort mode',
      '6 nm 5G processor with up to 8 GB RAM (+8 GB virtual RAM)',
      '6,000 mAh battery with 33 W fast charging',
      '50 MP AI dual camera, 8 MP selfie camera',
      'Expandable storage up to 1 TB, side fingerprint sensor',
    ],
    specifications: specs({
      General: { 'Model Name': 'Z12 5G', Colour: 'Pearl White / Ocean Green', 'SIM Type': 'Dual SIM (Nano + Nano) + microSD' },
      Display: { 'Screen Size': '6.6 inch (16.76 cm)', Resolution: '2408 x 1080 pixels', Type: 'IPS LCD, 90 Hz' },
      Performance: { Processor: '6 nm octa-core, up to 2.2 GHz', RAM: '6 GB / 8 GB LPDDR4X', Storage: '128 GB, expandable to 1 TB', 'Operating System': 'Orbiq UI 6' },
      Camera: { 'Rear Camera': '50 MP + 2 MP depth', 'Front Camera': '8 MP' },
      Battery: { Capacity: '6,000 mAh', Charging: '33 W fast charging' },
    }),
    variants: [
      { sku: 'ORB-Z12-6-128-WHT', title: '6 GB RAM · 128 GB · Pearl White', color: 'Pearl White', colorHex: '#F2F0EB', attributes: { ram: '6 GB', storage: '128 GB' }, pricePaise: rs(13499), mrpPaise: rs(16999), stock: 34, weightGrams: 460 },
      { sku: 'ORB-Z12-8-128-WHT', title: '8 GB RAM · 128 GB · Pearl White', color: 'Pearl White', colorHex: '#F2F0EB', attributes: { ram: '8 GB', storage: '128 GB' }, pricePaise: rs(14999), mrpPaise: rs(18499), stock: 26, weightGrams: 460 },
      { sku: 'ORB-Z12-6-128-GRN', title: '6 GB RAM · 128 GB · Ocean Green', color: 'Ocean Green', colorHex: '#2F6F62', attributes: { ram: '6 GB', storage: '128 GB' }, pricePaise: rs(13499), mrpPaise: rs(16999), stock: 21, weightGrams: 460 },
    ],
    images: ['phone-android-front', 'phone-hand-android', 'phone-pair-white'],
    tags: ['5g', 'budget', 'big battery', 'under 15000'],
    searchKeywords: ['orbiq z12', 'budget 5g phone', 'phone under 15000', '6000 mah phone', 'student phone'],
    warranty: '1 year manufacturer warranty on the device and 6 months on accessories',
    countryOfOrigin: 'India',
    manufacturerDetails: ORBIQ_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'orbiq-z9-lite-5g',
    title: 'Orbiq Z9 Lite 5G (4 GB RAM, 64 GB) - Midnight Navy',
    category: 'mobiles',
    brand: 'orbiq',
    seller: 'technest',
    review: 'phone',
    lowStockThreshold: 5,
    description: paragraphs(
      `Affordable 5G finally feels premium with the Orbiq Z9 Lite. It has a slim 8.2 mm body, a 6.56-inch HD+ display with
       90 Hz smoothness and a reliable 5,000 mAh battery that keeps calls, WhatsApp and YouTube going all day. It is an
       excellent first smartphone for parents, a backup phone for travel, or a second phone for work calls.`,
      `The 13 MP rear camera with portrait mode and the 5 MP front camera cover everyday moments. Face unlock and a
       side-mounted fingerprint sensor keep it secure, and the dedicated microSD slot lets you add up to 1 TB of storage
       for photos and offline videos.`,
    ),
    highlights: [
      'Affordable 5G with dual 5G SIM support',
      '6.56" HD+ 90 Hz display, slim 8.2 mm design',
      '5,000 mAh battery with 18 W charging',
      '13 MP rear camera with portrait mode',
      'Dedicated microSD slot (up to 1 TB)',
    ],
    specifications: specs({
      General: { 'Model Name': 'Z9 Lite 5G', Colour: 'Midnight Navy', 'SIM Type': 'Dual SIM + dedicated microSD' },
      Display: { 'Screen Size': '6.56 inch (16.66 cm)', Resolution: '1612 x 720 pixels', 'Refresh Rate': '90 Hz' },
      Performance: { Processor: '7 nm octa-core, up to 2.2 GHz', RAM: '4 GB (+4 GB virtual)', Storage: '64 GB / 128 GB' },
      Camera: { 'Rear Camera': '13 MP + 0.08 MP', 'Front Camera': '5 MP' },
      Battery: { Capacity: '5,000 mAh', Charging: '18 W' },
    }),
    variants: [
      { sku: 'ORB-Z9L-4-64-NVY', title: '4 GB RAM · 64 GB', color: 'Midnight Navy', colorHex: '#1F2A44', attributes: { ram: '4 GB', storage: '64 GB' }, pricePaise: rs(9499), mrpPaise: rs(11999), stock: 3, weightGrams: 420 },
      { sku: 'ORB-Z9L-4-128-NVY', title: '4 GB RAM · 128 GB', color: 'Midnight Navy', colorHex: '#1F2A44', attributes: { ram: '4 GB', storage: '128 GB' }, pricePaise: rs(10499), mrpPaise: rs(12999), stock: 2, weightGrams: 420 },
    ],
    images: ['phone-front-wood', 'phone-float-lake'],
    tags: ['5g', 'budget', 'under 10000'],
    searchKeywords: ['orbiq z9 lite', 'cheapest 5g phone', 'phone under 10000', 'basic smartphone'],
    warranty: '1 year manufacturer warranty',
    countryOfOrigin: 'India',
    manufacturerDetails: ORBIQ_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'krytos-k1-gaming-phone',
    title: 'Krytos K1 Gaming Phone 5G (12 GB RAM, 256 GB) - Phantom Black',
    category: 'mobiles',
    brand: 'krytos',
    seller: 'technest',
    review: 'phone',
    description: paragraphs(
      `Built for players who take mobile gaming seriously, the Krytos K1 pairs a 4 nm flagship processor with a 6.78-inch
       165 Hz AMOLED display and 720 Hz touch sampling for instant response. A large vapour chamber and graphite layers
       keep frame rates stable through long ranked matches, while the dedicated game mode blocks notifications and calls
       on demand.`,
      `Pressure-sensitive shoulder triggers, stereo speakers and an X-axis haptic motor make games feel immersive. The
       5,500 mAh battery supports 120 W charging (full in about 22 minutes) and bypass charging so the phone stays cool
       while you play plugged in. Outside of games, the 50 MP camera and clean Krytos UI make it a great all-rounder.`,
      `In the box: phone, 120 W charger, Type-C to Type-C cable, cooling-friendly case and sticker sheet.`,
    ),
    highlights: [
      '6.78" 165 Hz AMOLED display with 720 Hz touch sampling',
      '4 nm flagship processor with vapour-chamber cooling',
      'Pressure-sensitive shoulder triggers and stereo speakers',
      '5,500 mAh battery with 120 W charging and bypass charging',
      '50 MP OIS main camera, 4K video',
    ],
    specifications: specs({
      General: { 'Model Name': 'K1', Colour: 'Phantom Black', 'SIM Type': 'Dual SIM (Nano + Nano)' },
      Display: { 'Screen Size': '6.78 inch (17.22 cm)', 'Refresh Rate': '165 Hz', 'Touch Sampling': '720 Hz' },
      Performance: { Processor: '4 nm octa-core, up to 3.3 GHz', RAM: '12 GB / 16 GB LPDDR5X', Storage: '256 GB / 512 GB UFS 4.0', Cooling: 'Vapour chamber, 5,200 mm²' },
      Battery: { Capacity: '5,500 mAh', Charging: '120 W wired, bypass charging' },
      Gaming: { Triggers: 'Pressure-sensitive shoulder triggers', Haptics: 'X-axis linear motor' },
    }),
    variants: [
      { sku: 'KRY-K1-12-256-BLK', title: '12 GB RAM · 256 GB', color: 'Phantom Black', colorHex: '#111111', attributes: { ram: '12 GB', storage: '256 GB' }, pricePaise: rs(34999), mrpPaise: rs(42999), stock: 14, weightGrams: 520 },
      { sku: 'KRY-K1-16-512-BLK', title: '16 GB RAM · 512 GB', color: 'Phantom Black', colorHex: '#111111', attributes: { ram: '16 GB', storage: '512 GB' }, pricePaise: rs(39999), mrpPaise: rs(47999), stock: 9, weightGrams: 520 },
    ],
    images: ['phone-hand-home', 'phone-flatlay-laptop', 'phone-wood-earbuds'],
    tags: ['5g', 'gaming phone', '165hz', '120w charging'],
    searchKeywords: ['krytos k1', 'gaming mobile', '165hz phone', 'fast charging phone'],
    warranty: '1 year manufacturer warranty',
    countryOfOrigin: 'India',
    manufacturerDetails: KRYTOS_MFR,
    returnWindowDays: 7,
  },

  // ───────────────────────────── electronics (audio, TV, charging) ─────────────────────────────
  {
    slug: 'echora-pulse-anc-headphones',
    title: 'Echora Pulse ANC Wireless Over-Ear Headphones with 50-Hour Battery - Midnight Black',
    category: 'electronics',
    brand: 'echora',
    seller: 'gadgetgully',
    review: 'audio',
    isFeatured: true,
    description: paragraphs(
      `Shut out the traffic, the office chatter and the aeroplane hum. Echora Pulse uses hybrid active noise cancellation
       with four microphones to cut up to 42 dB of background noise, so your music, podcasts and calls come through
       clearly. Custom 40 mm drivers deliver deep, controlled bass with clear vocals, and the Echora app lets you tune the
       sound with a 10-band equaliser.`,
      `Memory-foam ear cushions and a lightweight 250 g frame make them comfortable for long workdays and flights. You get
       up to 50 hours of playback with ANC off (35 hours with ANC on), and a 10-minute charge adds 5 hours. Multipoint
       Bluetooth 5.3 lets you stay connected to your laptop and phone at the same time.`,
      `In the box: headphones, travel case, USB Type-C charging cable and 3.5 mm audio cable for wired listening.`,
    ),
    highlights: [
      'Hybrid active noise cancellation up to 42 dB with transparency mode',
      '40 mm dynamic drivers, app EQ and spatial audio',
      'Up to 50 hours of playback; 10-minute charge for 5 hours',
      'Bluetooth 5.3 multipoint: connect phone and laptop together',
      'Memory-foam cushions, foldable design with travel case',
    ],
    specifications: specs({
      General: { Type: 'Over-ear, wireless', Colour: 'Midnight Black', 'In the Box': 'Headphones, case, Type-C cable, 3.5 mm cable' },
      Audio: { Driver: '40 mm dynamic', 'Frequency Response': '20 Hz – 20 kHz', 'Noise Cancellation': 'Hybrid ANC, up to 42 dB' },
      Connectivity: { Bluetooth: '5.3, multipoint', Codecs: 'SBC, AAC and a high-resolution codec', Range: '10 m' },
      Battery: { Playback: 'Up to 50 h (ANC off), 35 h (ANC on)', Charging: 'USB Type-C, 10 min = 5 h' },
    }),
    variants: single('ECH-PULSE-ANC-BLK', rs(5999), rs(9999), 46, 600, { color: 'Midnight Black', colorHex: '#16161A', title: 'Midnight Black' }),
    images: ['headphones-black', 'headphones-yellow', 'headphones-closeup'],
    tags: ['anc', 'wireless headphones', 'bluetooth', 'over-ear'],
    searchKeywords: ['echora pulse', 'noise cancelling headphones', 'bluetooth headphones', 'anc headphones', 'headphones for travel'],
    warranty: '1 year manufacturer warranty',
    countryOfOrigin: 'India',
    manufacturerDetails: ECHORA_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'echora-studio-wired-headphones',
    title: 'Echora Studio M2 Wired Monitor Headphones with Detachable Cable',
    category: 'electronics',
    brand: 'echora',
    seller: 'gadgetgully',
    review: 'audio',
    description: paragraphs(
      `Echora Studio M2 headphones are tuned flat and honest for home studios, podcasting, video editing and critical
       listening. The 45 mm neodymium drivers reproduce every layer of a mix accurately, so what you hear is what your
       audience will hear. Closed-back ear cups give good passive isolation for recording without click-track bleed.`,
      `The headband and swivelling cups fold flat for your bag, and the soft protein-leather pads are replaceable. Two
       detachable cables are included (a 3 m coiled cable for the studio and a 1.2 m straight cable for phones and
       laptops), along with a 6.35 mm screw-on adapter for audio interfaces and amplifiers.`,
    ),
    highlights: [
      'Flat, accurate tuning for mixing, editing and podcasting',
      '45 mm neodymium drivers, closed-back design',
      'Detachable coiled 3 m and straight 1.2 m cables',
      'Swivelling, foldable ear cups with replaceable pads',
      '6.35 mm adapter included for interfaces and amps',
    ],
    specifications: specs({
      General: { Type: 'Over-ear, closed-back, wired', 'In the Box': 'Headphones, 2 cables, 6.35 mm adapter, pouch' },
      Audio: { Driver: '45 mm neodymium', Impedance: '38 ohms', Sensitivity: '99 dB', 'Frequency Response': '15 Hz – 28 kHz' },
    }),
    variants: single('ECH-STUDIO-M2', rs(2499), rs(3999), 32, 550, { color: 'Black', colorHex: '#111111', title: 'Black' }),
    images: ['headphones-wired', 'headphones-closeup'],
    tags: ['wired headphones', 'studio', 'podcast'],
    searchKeywords: ['studio headphones', 'monitor headphones', 'wired headphones for editing', 'podcast headphones'],
    warranty: '1 year manufacturer warranty',
    countryOfOrigin: 'India',
    manufacturerDetails: ECHORA_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'echora-buds-air-tws',
    title: 'Echora Buds Air True Wireless Earbuds with ENC Mic and 40-Hour Playback',
    category: 'electronics',
    brand: 'echora',
    seller: 'gadgetgully',
    review: 'audio',
    description: paragraphs(
      `Echora Buds Air are lightweight true-wireless earbuds that sit comfortably all day, whether you are on the metro,
       at the gym or on back-to-back calls. 10 mm drivers deliver punchy bass and clear vocals, and quad-mic environmental
       noise cancellation (ENC) makes sure people hear your voice, not the traffic around you.`,
      `The pocket-size case holds three extra charges for up to 40 hours of total playback, and a 10-minute charge gives
       you two hours of music. Low-latency game mode, IPX5 sweat resistance and instant pairing with your phone round
       out a great everyday pair.`,
    ),
    highlights: [
      'Up to 40 hours total playback with the charging case',
      'Quad-mic ENC for clear calls',
      '10 mm drivers with bass boost',
      '50 ms low-latency game mode',
      'IPX5 sweat and splash resistance',
    ],
    specifications: specs({
      General: { Type: 'True wireless in-ear', Colour: 'Matte Black', 'In the Box': 'Earbuds, charging case, 3 ear-tip sizes, Type-C cable' },
      Audio: { Driver: '10 mm dynamic', 'Noise Reduction': 'ENC for calls' },
      Battery: { Earbuds: '8 h', 'With Case': '40 h', 'Quick Charge': '10 min = 2 h' },
      Build: { 'Water Resistance': 'IPX5', Bluetooth: '5.3' },
    }),
    variants: single('ECH-BUDSAIR-BLK', rs(1999), rs(4499), 64, 200, { color: 'Matte Black', colorHex: '#1A1A1A', title: 'Matte Black' }),
    images: ['earbuds-red', 'desk-gadgets'],
    tags: ['tws', 'earbuds', 'bluetooth', 'under 2000'],
    searchKeywords: ['echora buds', 'wireless earbuds', 'tws earbuds', 'bluetooth earphones', 'earbuds under 2000'],
    warranty: '1 year manufacturer warranty',
    countryOfOrigin: 'India',
    manufacturerDetails: ECHORA_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'echora-studio-bookshelf-speakers',
    title: 'Echora Studio 2.0 Active Bookshelf Speakers with Bluetooth, Optical and AUX (60 W)',
    category: 'electronics',
    brand: 'echora',
    seller: 'gadgetgully',
    review: 'audio',
    description: paragraphs(
      `Turn your desk or living room into a proper listening space. The Echora Studio 2.0 bookshelf pair uses 4-inch
       woven-glass-fibre woofers and 1-inch silk-dome tweeters in real wood cabinets, with 60 W RMS of built-in
       amplification. The result is warm, room-filling sound with crisp highs that makes vinyl, streaming music and
       movies sound wonderful.`,
      `Connect your TV with the optical input, your turntable or laptop with AUX, and your phone over Bluetooth 5.3. Bass
       and treble knobs on the back panel let you tune the speakers to your room, and the included remote controls
       volume and input selection from the sofa.`,
    ),
    highlights: [
      '60 W RMS active speakers with built-in amplifier',
      '4" woofers and 1" silk-dome tweeters in wooden cabinets',
      'Bluetooth 5.3, optical, RCA/AUX inputs',
      'Bass and treble controls, remote included',
      'Perfect for desks, TVs and turntables',
    ],
    specifications: specs({
      General: { Configuration: '2.0 stereo (pair)', 'Cabinet Material': 'MDF wood with vinyl finish', 'In the Box': '2 speakers, speaker cable, remote, power cord, optical cable' },
      Audio: { 'Output Power': '60 W RMS (2 x 30 W)', Woofer: '4 inch', Tweeter: '1 inch silk dome', 'Frequency Response': '55 Hz – 20 kHz' },
      Connectivity: { Inputs: 'Bluetooth 5.3, optical, RCA, 3.5 mm AUX' },
      Dimensions: { 'Each Speaker': '15 x 24 x 18 cm', Weight: '5.2 kg (pair)' },
    }),
    variants: single('ECH-STUDIO20-WAL', rs(8999), rs(12999), 18, 6200, { color: 'Walnut', colorHex: '#5C4033', title: 'Walnut' }),
    images: ['speaker-bookshelf', 'speaker-black-stand'],
    tags: ['speakers', 'bookshelf', 'bluetooth speaker', 'home audio'],
    searchKeywords: ['bookshelf speakers', 'speakers for tv', 'bluetooth speakers for home', 'echora studio'],
    warranty: '1 year manufacturer warranty',
    countryOfOrigin: 'India',
    manufacturerDetails: ECHORA_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'voltix-4k-smart-tv',
    title: 'Voltix 108 cm (43 inch) 4K Ultra HD Smart LED TV with HDR10 and 30 W Speakers',
    category: 'electronics',
    brand: 'voltix',
    seller: 'technest',
    review: 'electronics',
    isFeatured: true,
    description: paragraphs(
      `Bring the cinema home with the Voltix 4K Smart TV. The 4K Ultra HD panel with HDR10 and a wide colour gamut shows
       cricket, films and web series with lifelike colour and sharp detail, while MEMC motion smoothing keeps fast action
       clear. The bezel-less metal design looks great on a wall or the included table stand.`,
      `Voltix Smart Hub gives you all the popular streaming apps, live TV and a universal search across apps, and
       built-in casting lets you mirror your phone in one tap. Two 15 W speakers with virtual surround fill a living
       room easily, and you get three HDMI ports (one with eARC), two USB ports, dual-band Wi-Fi and Bluetooth for
       wireless headphones.`,
      `Free standard installation is arranged by the seller within 48 hours of delivery in major cities. In the box: TV,
       remote with voice search, batteries, table stand, wall-mount bracket and user manual.`,
    ),
    highlights: [
      '4K Ultra HD (3840 x 2160) panel with HDR10 and MEMC',
      'Voltix Smart Hub with popular streaming apps and voice remote',
      '30 W speakers with virtual surround sound',
      '3 HDMI (1 eARC), 2 USB, dual-band Wi-Fi, Bluetooth 5.0',
      'Bezel-less metal design; wall mount included',
    ],
    specifications: specs({
      General: { 'Screen Size': '108 cm (43 inch) / 139 cm (55 inch)', 'In the Box': 'TV, voice remote, batteries, stand, wall mount, manual' },
      Display: { Resolution: '3840 x 2160 (4K UHD)', HDR: 'HDR10, HLG', 'Refresh Rate': '60 Hz with MEMC' },
      Audio: { Output: '30 W (2 x 15 W)', 'Sound Modes': 'Standard, Movie, Music, Sports' },
      Smart: { Platform: 'Voltix Smart Hub', 'Voice Assistant': 'Built-in voice search', Casting: 'Built-in screen casting' },
      Connectivity: { HDMI: '3 (1 eARC)', USB: '2', 'Wi-Fi': 'Dual band 2.4/5 GHz', Bluetooth: '5.0' },
    }),
    variants: [
      { sku: 'VLX-TV4K-43', title: '43 inch', size: '43 inch', pricePaise: rs(26999), mrpPaise: rs(39999), stock: 12, weightGrams: 9800 },
      { sku: 'VLX-TV4K-55', title: '55 inch', size: '55 inch', pricePaise: rs(38999), mrpPaise: rs(54999), stock: 7, weightGrams: 15500 },
    ],
    images: ['tv-living-room', 'tv-dark-room'],
    tags: ['smart tv', '4k', 'led tv', 'hdr'],
    searchKeywords: ['voltix tv', '43 inch tv', '55 inch tv', '4k smart tv', 'led tv', 'television'],
    warranty: '1 year comprehensive warranty plus 1 additional year on the panel',
    countryOfOrigin: 'India',
    manufacturerDetails: VOLTIX_MFR,
    returnWindowDays: 10,
  },
  {
    slug: 'voltix-magdock-wireless-charger',
    title: 'Voltix MagDock 15W Magnetic Wireless Charger with 20W USB-C Adapter',
    category: 'electronics',
    brand: 'voltix',
    seller: 'technest',
    review: 'electronics',
    description: paragraphs(
      `Drop your phone on the MagDock and it snaps into place and starts charging. The magnetic alignment ring keeps the
       coils perfectly lined up for efficient 15 W charging on compatible phones, and the slim aluminium puck works
       through most cases up to 5 mm thick.`,
      `Unlike most wireless chargers, the MagDock comes with the right power adapter in the box: a compact 20 W USB-C
       charger with surge protection. Foreign-object detection, temperature control and over-voltage protection keep your
       phone safe overnight, and the soft LED ring dims automatically at night.`,
    ),
    highlights: [
      '15 W fast wireless charging with magnetic alignment',
      '20 W USB-C power adapter included',
      'Works through cases up to 5 mm',
      'Foreign-object, temperature and surge protection',
      'Slim aluminium design with 1 m braided cable',
    ],
    specifications: specs({
      General: { Type: 'Magnetic wireless charging pad', 'In the Box': 'MagDock pad with 1 m cable, 20 W adapter, manual' },
      Charging: { Output: 'Up to 15 W wireless', Adapter: '20 W USB-C PD', Protection: 'FOD, over-temperature, over-voltage' },
    }),
    variants: single('VLX-MAGDOCK-15W', rs(1299), rs(2499), 70, 250, { color: 'Silver', colorHex: '#C0C4C8', title: 'Silver' }),
    images: ['charger-wireless', 'charger-brick'],
    tags: ['wireless charger', 'fast charging', 'accessories'],
    searchKeywords: ['wireless charger', 'magnetic charger', 'phone charger', '20w adapter', 'charging pad'],
    warranty: '6 months manufacturer warranty',
    countryOfOrigin: 'India',
    manufacturerDetails: VOLTIX_MFR,
    returnWindowDays: 7,
  },

  // ───────────────────────────── laptops ─────────────────────────────
  {
    slug: 'voltix-airbook-14',
    title: 'Voltix AirBook 14 Thin & Light Laptop (16 GB RAM, 512 GB SSD, 14" 2.2K Display) - Space Grey',
    category: 'laptops',
    brand: 'voltix',
    seller: 'technest',
    review: 'laptop',
    isFeatured: true,
    isCodAvailable: false,
    description: paragraphs(
      `At just 1.29 kg and 15.9 mm thin, the Voltix AirBook 14 is the laptop you will happily carry every single day. Its
       all-aluminium unibody feels premium and sturdy, and the 14-inch 2.2K display with a 16:10 aspect ratio shows more
       of your documents and spreadsheets with crisp, colour-accurate detail.`,
      `A 10-core efficient processor and 16 GB of dual-channel memory make light work of office suites, browser tabs,
       video calls and photo editing, and the fast 512 GB NVMe SSD boots in seconds. The 70 Wh battery lasts up to 14
       hours of web browsing, and 65 W USB-C charging gets you to 50 percent in 30 minutes.`,
      `A backlit keyboard with 1.5 mm key travel, a large glass touchpad, a 1080p webcam with privacy shutter and a
       fingerprint reader complete the package. Ports: 2 x USB-C (charging and display), 1 x USB-A, HDMI and a 3.5 mm
       audio jack.`,
    ),
    highlights: [
      '1.29 kg all-aluminium design, 15.9 mm thin',
      '14" 2.2K (2240 x 1400) IPS display, 100% sRGB',
      '10-core processor, 16 GB LPDDR5 RAM, 512 GB NVMe SSD',
      'Up to 14 hours battery with 65 W USB-C fast charging',
      'Backlit keyboard, 1080p webcam with privacy shutter, fingerprint reader',
    ],
    specifications: specs({
      General: { 'Model Name': 'AirBook 14', Colour: 'Space Grey', 'Operating System': 'Licensed desktop OS, pre-installed', 'In the Box': 'Laptop, 65 W USB-C adapter, manual' },
      Processor: { Processor: '10-core mobile processor, up to 4.6 GHz', Graphics: 'Integrated graphics' },
      Memory: { RAM: '16 GB LPDDR5 (dual channel)', Storage: '512 GB / 1 TB PCIe NVMe SSD' },
      Display: { Size: '14 inch (35.56 cm)', Resolution: '2240 x 1400 (2.2K)', Panel: 'IPS, 400 nits, 100% sRGB' },
      Ports: { 'USB-C': '2 (Power Delivery, DisplayPort)', 'USB-A': '1 x USB 3.2', Other: 'HDMI 1.4, 3.5 mm combo jack' },
      Battery: { Capacity: '70 Wh', 'Battery Life': 'Up to 14 hours' },
      Dimensions: { Weight: '1.29 kg', Thickness: '15.9 mm' },
    }),
    variants: [
      { sku: 'VLX-AIRBOOK14-16-512', title: '16 GB RAM · 512 GB SSD', attributes: { ram: '16 GB', storage: '512 GB SSD' }, pricePaise: rs(54990), mrpPaise: rs(69990), stock: 15, weightGrams: 2200 },
      { sku: 'VLX-AIRBOOK14-16-1TB', title: '16 GB RAM · 1 TB SSD', attributes: { ram: '16 GB', storage: '1 TB SSD' }, pricePaise: rs(62990), mrpPaise: rs(77990), stock: 8, weightGrams: 2200 },
    ],
    images: ['laptop-silver-white', 'laptop-table-wood', 'laptop-cafe'],
    tags: ['thin and light', 'laptop', 'office', 'student'],
    searchKeywords: ['voltix airbook', 'thin laptop', 'laptop for office', '16gb laptop', 'lightweight laptop', 'laptop under 60000'],
    warranty: '1 year onsite manufacturer warranty',
    countryOfOrigin: 'China',
    manufacturerDetails: VOLTIX_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'krytos-raptor-15-gaming-laptop',
    title: 'Krytos Raptor 15 Gaming Laptop (16 GB RAM, 1 TB SSD, 8 GB Graphics, 15.6" 165 Hz)',
    category: 'laptops',
    brand: 'krytos',
    seller: 'technest',
    review: 'laptop',
    isFeatured: true,
    isCodAvailable: false,
    description: paragraphs(
      `The Krytos Raptor 15 is a no-compromise gaming laptop for AAA titles, competitive shooters and creative work. A
       14-core high-performance processor and 8 GB dedicated graphics with ray tracing push high frame rates on the
       15.6-inch QHD 165 Hz display, with 3 ms response and adaptive sync for tear-free gameplay.`,
      `Krytos Cryo cooling uses dual fans, five heat pipes and a liquid-metal compound on the CPU to keep temperatures in
       check under sustained load, and you can switch between Silent, Balanced and Turbo modes from the keyboard. The
       per-key RGB keyboard has 1.7 mm travel and anti-ghosting, and the 90 Wh battery is among the largest allowed on
       flights.`,
      `Upgrade-friendly: two SODIMM slots (up to 64 GB) and a spare M.2 slot for a second SSD. Ports include USB-C with
       DisplayPort, three USB-A, HDMI 2.1, 2.5 Gb Ethernet and Wi-Fi 6E.`,
    ),
    highlights: [
      '15.6" QHD 165 Hz display, 3 ms, 100% DCI-P3',
      '14-core processor with 8 GB GDDR6 dedicated graphics',
      '16 GB DDR5 RAM (upgradeable to 64 GB), 1 TB NVMe SSD',
      'Cryo cooling with dual fans and five heat pipes',
      'Per-key RGB keyboard, Wi-Fi 6E, 2.5 Gb Ethernet, HDMI 2.1',
    ],
    specifications: specs({
      General: { 'Model Name': 'Raptor 15', Colour: 'Eclipse Black', 'Operating System': 'Licensed desktop OS, pre-installed', 'In the Box': 'Laptop, 240 W adapter, manual' },
      Processor: { Processor: '14-core high-performance processor, up to 5.0 GHz', Graphics: '8 GB GDDR6 dedicated, ray tracing' },
      Memory: { RAM: '16 GB DDR5-5600 (2 x 8 GB, up to 64 GB)', Storage: '1 TB PCIe Gen4 NVMe SSD + free M.2 slot' },
      Display: { Size: '15.6 inch (39.62 cm)', Resolution: '2560 x 1440 (QHD)', 'Refresh Rate': '165 Hz, 3 ms' },
      Connectivity: { 'Wi-Fi': 'Wi-Fi 6E', Ethernet: '2.5 Gb', Ports: 'USB-C (DP), 3 x USB-A, HDMI 2.1, audio jack' },
      Battery: { Capacity: '90 Wh', Adapter: '240 W' },
      Dimensions: { Weight: '2.3 kg' },
    }),
    variants: single('KRY-RAPTOR15-16-1TB', rs(89990), rs(119990), 9, 4200, { title: '16 GB RAM · 1 TB SSD', attributes: { ram: '16 GB', storage: '1 TB SSD', graphics: '8 GB' } }),
    images: ['laptop-keyboard-rgb', 'laptop-half-open', 'laptop-keyboard-glow'],
    tags: ['gaming laptop', 'rgb', '165hz', 'ddr5'],
    searchKeywords: ['krytos raptor', 'gaming laptop', 'laptop for gaming', '165hz laptop', 'laptop for video editing'],
    warranty: '2 years onsite manufacturer warranty',
    countryOfOrigin: 'China',
    manufacturerDetails: KRYTOS_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'voltix-probook-16-creator',
    title: 'Voltix ProBook 16 Creator Laptop (32 GB RAM, 1 TB SSD, 16" 3.2K OLED)',
    category: 'laptops',
    brand: 'voltix',
    seller: 'technest',
    review: 'laptop',
    isCodAvailable: false,
    lowStockThreshold: 3,
    description: paragraphs(
      `Designed for photographers, video editors and designers, the Voltix ProBook 16 Creator combines a factory-calibrated
       16-inch 3.2K OLED display (100 percent DCI-P3, Delta E < 1) with workstation-class performance. Colours are exactly
       what your clients will see, and the 120 Hz refresh rate makes timeline scrubbing silky smooth.`,
      `A 16-core processor, 32 GB of LPDDR5X memory and 6 GB of dedicated creator graphics handle 4K multicam edits, RAW
       photo batches and 3D renders. The 1 TB PCIe Gen4 SSD reads at over 7,000 MB/s, and the full-size SD express card
       reader imports footage straight from your camera.`,
      `A precision glass touchpad, a dial-compatible stylus surface, 40 Gbps USB-C ports and a 100 W USB-C
       charger make this the most capable Voltix laptop yet.`,
    ),
    highlights: [
      '16" 3.2K 120 Hz OLED, 100% DCI-P3, factory calibrated',
      '16-core processor with 6 GB creator graphics',
      '32 GB LPDDR5X RAM, 1 TB Gen4 NVMe SSD',
      'SD Express card reader and 2 x 40 Gbps USB-C ports',
      '1.8 kg aluminium chassis, 18-hour video playback',
    ],
    specifications: specs({
      General: { 'Model Name': 'ProBook 16 Creator', Colour: 'Lunar Silver', 'Operating System': 'Licensed desktop OS (Pro edition), pre-installed' },
      Processor: { Processor: '16-core processor, up to 5.1 GHz', Graphics: '6 GB dedicated creator graphics' },
      Memory: { RAM: '32 GB LPDDR5X', Storage: '1 TB PCIe Gen4 NVMe SSD' },
      Display: { Size: '16 inch (40.64 cm)', Resolution: '3200 x 2000 (3.2K)', Panel: 'OLED, 120 Hz, 100% DCI-P3' },
      Battery: { Capacity: '84 Wh', Adapter: '100 W USB-C' },
    }),
    variants: single('VLX-PROBOOK16-32-1TB', rs(124990), rs(149990), 2, 3400, { title: '32 GB RAM · 1 TB SSD', attributes: { ram: '32 GB', storage: '1 TB SSD' } }),
    images: ['laptop-front-mist', 'laptop-code'],
    tags: ['creator laptop', 'oled', 'video editing', 'workstation'],
    searchKeywords: ['voltix probook', 'oled laptop', 'laptop for video editing', 'laptop for designers', '32gb laptop'],
    warranty: '2 years onsite manufacturer warranty with accidental damage protection',
    countryOfOrigin: 'China',
    manufacturerDetails: VOLTIX_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'krytos-scholar-14',
    title: 'Krytos Scholar 14 Student Laptop (8 GB RAM, 512 GB SSD, 14" Full HD)',
    category: 'laptops',
    brand: 'krytos',
    seller: 'technest',
    review: 'laptop',
    description: paragraphs(
      `The Krytos Scholar 14 is built for online classes, assignments and coding practice. An efficient 8-core processor
       with 8 GB RAM runs browsers, office apps and IDEs comfortably, and the 512 GB SSD means fast boot-ups and plenty of
       room for projects. The 14-inch Full HD anti-glare display is easy on the eyes during long study sessions.`,
      `The spill-resistant keyboard, a 180-degree lay-flat hinge and a reinforced chassis are designed to survive hostel
       life and daily commutes. You get up to 10 hours of battery, a 720p webcam with dual microphones and Wi-Fi 6 for
       reliable connections.`,
    ),
    highlights: [
      '14" Full HD anti-glare IPS display',
      '8-core processor, 8 GB RAM, 512 GB SSD',
      'Up to 10 hours battery with USB-C charging',
      'Spill-resistant keyboard and 180° hinge',
      'Wi-Fi 6, 1.4 kg lightweight build',
    ],
    specifications: specs({
      General: { 'Model Name': 'Scholar 14', Colour: 'Arctic Grey', 'Operating System': 'Licensed desktop OS, pre-installed' },
      Processor: { Processor: '8-core mobile processor, up to 4.3 GHz', Graphics: 'Integrated' },
      Memory: { RAM: '8 GB DDR4 (upgradeable to 16 GB)', Storage: '512 GB NVMe SSD' },
      Display: { Size: '14 inch (35.56 cm)', Resolution: '1920 x 1080', Panel: 'IPS anti-glare, 250 nits' },
      Battery: { 'Battery Life': 'Up to 10 hours', Adapter: '45 W USB-C' },
    }),
    variants: single('KRY-SCHOLAR14-8-512', rs(32990), rs(44990), 20, 2000, { title: '8 GB RAM · 512 GB SSD', attributes: { ram: '8 GB', storage: '512 GB SSD' } }),
    images: ['laptop-desk-plant', 'home-office-green'],
    tags: ['student laptop', 'budget laptop', 'online classes'],
    searchKeywords: ['krytos scholar', 'laptop for students', 'laptop under 35000', 'budget laptop', 'college laptop'],
    warranty: '1 year onsite manufacturer warranty',
    countryOfOrigin: 'China',
    manufacturerDetails: KRYTOS_MFR,
    returnWindowDays: 7,
  },

  // ───────────────────────────── computers & peripherals ─────────────────────────────
  {
    slug: 'krytos-clicky75-mechanical-keyboard',
    title: 'Krytos Clicky75 Wireless Mechanical Keyboard, Hot-Swappable, 75% Layout with RGB',
    category: 'computers',
    brand: 'krytos',
    seller: 'technest',
    review: 'computer',
    description: paragraphs(
      `The Clicky75 packs a full function row and arrow keys into a compact 75 percent layout, freeing up desk space for
       your mouse. Pre-lubed switches sit on a gasket-mounted plate with sound-dampening foam, giving a soft, satisfying,
       "thocky" typing feel that you will love for coding, writing and gaming.`,
      `Connect over 2.4 GHz wireless (1 ms latency), Bluetooth to up to three devices, or a USB-C cable. The 4,000 mAh
       battery lasts up to 200 hours with backlight off. Hot-swappable sockets let you change switches without soldering,
       and the double-shot PBT keycaps will not shine or fade.`,
    ),
    highlights: [
      'Compact 75% layout with knob and function row',
      'Pre-lubed switches, gasket mount, sound-dampening foam',
      'Tri-mode: 2.4 GHz, Bluetooth (3 devices), USB-C wired',
      'Hot-swappable sockets and double-shot PBT keycaps',
      'Per-key RGB with up to 200 hours battery life',
    ],
    specifications: specs({
      General: { Layout: '75% (82 keys + knob)', Compatibility: 'All major desktop and mobile operating systems', 'In the Box': 'Keyboard, 2.4 GHz receiver, USB-C cable, keycap puller, switch puller' },
      Switches: { Options: 'Red linear / Brown tactile', 'Hot-swap': '3-pin and 5-pin' },
      Battery: { Capacity: '4,000 mAh', 'Battery Life': 'Up to 200 h (RGB off)' },
    }),
    variants: [
      { sku: 'KRY-CLICKY75-RED', title: 'Red Linear Switches', attributes: { switch: 'Red Linear' }, pricePaise: rs(4499), mrpPaise: rs(6999), stock: 28, weightGrams: 1100 },
      { sku: 'KRY-CLICKY75-BRN', title: 'Brown Tactile Switches', attributes: { switch: 'Brown Tactile' }, pricePaise: rs(4499), mrpPaise: rs(6999), stock: 19, weightGrams: 1100 },
    ],
    images: ['keyboard-compact', 'keycaps-colour', 'keyboard-backlit'],
    tags: ['mechanical keyboard', 'wireless keyboard', 'rgb', 'hot swappable'],
    searchKeywords: ['mechanical keyboard', 'wireless mechanical keyboard', 'gaming keyboard', '75 percent keyboard', 'krytos clicky'],
    warranty: '1 year manufacturer warranty',
    countryOfOrigin: 'China',
    manufacturerDetails: KRYTOS_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'krytos-glide-wireless-mouse',
    title: 'Krytos Glide Silent Wireless Mouse with Dual Mode (Bluetooth + 2.4 GHz)',
    category: 'computers',
    brand: 'krytos',
    seller: 'technest',
    review: 'computer',
    description: paragraphs(
      `Krytos Glide is a comfortable, near-silent mouse for long workdays. Its sculpted shape supports your palm, the
       rubberised side grips stop slipping, and the silent switches cut click noise by 90 percent, perfect for shared
       offices, libraries and late nights.`,
      `Switch between a laptop (Bluetooth) and a desktop (2.4 GHz USB receiver) at the press of a button. The precise
       4,000 DPI sensor works on most surfaces, and a single AA battery lasts up to 18 months.`,
    ),
    highlights: [
      'Silent clicks with 90% less noise',
      'Dual mode: Bluetooth and 2.4 GHz receiver',
      'Adjustable 800 / 1600 / 2400 / 4000 DPI',
      'Up to 18 months on one AA battery',
      'Ergonomic right-handed shape with rubber grips',
    ],
    specifications: specs({
      General: { Connectivity: 'Bluetooth 5.0 + 2.4 GHz USB receiver', Buttons: '6', 'In the Box': 'Mouse, USB receiver, AA battery' },
      Sensor: { Type: 'Optical', DPI: '800–4000' },
    }),
    variants: colourVariants({ sku: 'KRY-GLIDE', colours: [{ name: 'Charcoal Black', hex: '#222222', code: 'BLK' }, { name: 'Silver', hex: '#C9CCD1', code: 'SLV' }], pricePaise: rs(899), mrpPaise: rs(1799), stock: [55, 30], weightGrams: 180 }),
    images: ['mouse-black', 'mouse-silver'],
    tags: ['wireless mouse', 'silent mouse', 'bluetooth mouse'],
    searchKeywords: ['wireless mouse', 'silent mouse', 'bluetooth mouse', 'mouse for laptop', 'krytos glide'],
    warranty: '1 year manufacturer warranty',
    countryOfOrigin: 'China',
    manufacturerDetails: KRYTOS_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'krytos-view-27-qhd-monitor',
    title: 'Krytos View 27" QHD 165 Hz IPS Gaming Monitor with Height-Adjustable Stand',
    category: 'computers',
    brand: 'krytos',
    seller: 'technest',
    review: 'computer',
    isFeatured: true,
    description: paragraphs(
      `Sharp enough for work and fast enough for play, the Krytos View 27 combines a 27-inch QHD (2560 x 1440) IPS panel
       with a 165 Hz refresh rate and 1 ms response time. Text is crisp, spreadsheets fit more columns, and fast games
       look fluid with adaptive sync eliminating tearing.`,
      `The panel covers 95 percent of DCI-P3 with HDR400 support, so photos and movies pop. The ergonomic stand adjusts
       for height, tilt, swivel and pivot, and the monitor is VESA-mount compatible. Connect with DisplayPort 1.4, two HDMI
       2.0 ports or USB-C with 65 W charging for a one-cable laptop setup.`,
    ),
    highlights: [
      '27" QHD (2560 x 1440) IPS panel, 165 Hz, 1 ms',
      '95% DCI-P3, HDR400, adaptive sync',
      'USB-C with 65 W power delivery, DP 1.4, 2 x HDMI',
      'Height, tilt, swivel and pivot adjustable stand',
      'Flicker-free with low blue light mode',
    ],
    specifications: specs({
      Display: { Size: '27 inch (68.58 cm)', Resolution: '2560 x 1440', Panel: 'IPS', 'Refresh Rate': '165 Hz', 'Response Time': '1 ms (MPRT)', HDR: 'HDR400' },
      Connectivity: { Ports: 'DisplayPort 1.4, 2 x HDMI 2.0, USB-C (65 W PD), audio out' },
      Ergonomics: { Stand: 'Height 130 mm, tilt, swivel, pivot', VESA: '100 x 100 mm' },
    }),
    variants: single('KRY-VIEW27-QHD', rs(18999), rs(27999), 16, 7800),
    images: ['desk-monitor-setup', 'monitor-white', 'desk-setup-gaming'],
    tags: ['monitor', 'gaming monitor', 'qhd', '165hz', 'usb-c monitor'],
    searchKeywords: ['27 inch monitor', 'qhd monitor', 'gaming monitor', '165hz monitor', 'usb c monitor', 'krytos view'],
    warranty: '3 years manufacturer warranty with zero bright-dot guarantee',
    countryOfOrigin: 'China',
    manufacturerDetails: KRYTOS_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'krytos-forge-gaming-desktop',
    title: 'Krytos Forge Gaming Desktop PC (8-Core, 32 GB RAM, 1 TB SSD, 12 GB Graphics)',
    category: 'computers',
    brand: 'krytos',
    seller: 'technest',
    review: 'computer',
    isCodAvailable: false,
    lowStockThreshold: 3,
    description: paragraphs(
      `The Krytos Forge is a ready-to-play gaming and streaming PC assembled and stress-tested in Bengaluru. An 8-core,
       16-thread desktop processor and 12 GB of dedicated graphics run modern games at high settings in 1440p, while 32 GB
       of DDR5 memory lets you stream, record and keep your browser open at the same time.`,
      `A tempered-glass mid-tower with three ARGB intake fans and a 240 mm liquid cooler keeps everything quiet and cool.
       Cable management is done for you, and every component is a standard part, so upgrading later is simple. The 750 W
       Gold-rated power supply leaves headroom for future graphics cards.`,
      `Each Forge ships with drivers installed, a 24-hour burn-in report and lifetime technical support from Krytos.`,
    ),
    highlights: [
      '8-core / 16-thread desktop processor with 240 mm liquid cooler',
      '12 GB GDDR6 graphics for high-settings 1440p gaming',
      '32 GB DDR5-6000 RAM and 1 TB Gen4 NVMe SSD',
      '750 W Gold-rated PSU, tempered-glass ARGB case',
      'Assembled and 24-hour stress-tested, lifetime tech support',
    ],
    specifications: specs({
      General: { 'Form Factor': 'Mid-tower ATX', 'Operating System': 'Licensed desktop OS, pre-installed', 'In the Box': 'Desktop, power cable, accessories box, burn-in report' },
      Processor: { CPU: '8-core / 16-thread, up to 5.4 GHz', Cooler: '240 mm AIO liquid cooler' },
      Graphics: { GPU: '12 GB GDDR6 dedicated' },
      Memory: { RAM: '32 GB DDR5-6000 (2 x 16 GB)', Storage: '1 TB PCIe Gen4 NVMe SSD' },
      Power: { PSU: '750 W Gold-rated efficiency, semi-modular' },
    }),
    variants: single('KRY-FORGE-8C-32-1TB', rs(109990), rs(129990), 3, 14000),
    images: ['pc-cabinet-fans', 'gpu-pair', 'cpu-chip'],
    tags: ['gaming pc', 'desktop', 'ddr5', 'liquid cooling'],
    searchKeywords: ['gaming pc', 'gaming desktop', 'prebuilt pc', 'streaming pc', 'krytos forge'],
    warranty: '3 years manufacturer warranty on parts with pick-up service',
    countryOfOrigin: 'India',
    manufacturerDetails: KRYTOS_MFR,
    returnWindowDays: 7,
  },
  {
    slug: 'orbiq-tab-11-stylus',
    title: 'Orbiq Tab 11 (8 GB RAM, 128 GB, Wi-Fi) with Stylus - Slate Grey',
    category: 'computers',
    brand: 'orbiq',
    seller: 'technest',
    review: 'computer',
    description: paragraphs(
      `The Orbiq Tab 11 is a versatile tablet for note-taking, sketching, streaming and online classes. The 11-inch 2.5K
       display with 120 Hz refresh makes handwriting feel natural with the included pressure-sensitive stylus, and quad
       speakers make movies sound big.`,
      `An 8,000 mAh battery lasts up to 14 hours of video, and the slim aluminium body weighs only 490 g. Split-screen
       multitasking and a desktop mode with keyboard support make it a lightweight laptop alternative.`,
    ),
    highlights: [
      '11" 2.5K 120 Hz display',
      'Pressure-sensitive stylus included',
      '8 GB RAM, 128 GB storage, microSD up to 1 TB',
      '8,000 mAh battery, 33 W charging',
      'Quad speakers, 490 g aluminium body',
    ],
    specifications: specs({
      General: { Colour: 'Slate Grey', Connectivity: 'Wi-Fi 6, Bluetooth 5.2', 'In the Box': 'Tablet, stylus, 33 W charger, Type-C cable' },
      Display: { Size: '11 inch (27.94 cm)', Resolution: '2560 x 1600', 'Refresh Rate': '120 Hz' },
      Performance: { RAM: '8 GB', Storage: '128 GB, expandable' },
      Battery: { Capacity: '8,000 mAh', Charging: '33 W' },
    }),
    variants: single('ORB-TAB11-8-128', rs(19999), rs(26999), 0, 1100, { title: '8 GB RAM · 128 GB · Wi-Fi', attributes: { ram: '8 GB', storage: '128 GB' } }),
    images: ['tablet-pencil'],
    tags: ['tablet', 'stylus', 'note taking'],
    searchKeywords: ['orbiq tab', 'android tablet', 'tablet with pen', 'tablet for students', 'drawing tablet'],
    warranty: '1 year manufacturer warranty',
    countryOfOrigin: 'India',
    manufacturerDetails: ORBIQ_MFR,
    returnWindowDays: 7,
  },
];
