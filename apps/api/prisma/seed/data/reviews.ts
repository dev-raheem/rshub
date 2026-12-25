import type { ReviewGroup } from './types.js';

/** Review copy for verified-purchase demo reviews, by product type and sentiment. */
export interface ReviewText {
  title: string;
  body: string;
}

export interface ReviewPool {
  positive: ReviewText[];
  mixed: ReviewText[];
  negative: ReviewText[];
}

const GENERIC: ReviewPool = {
  positive: [
    { title: 'Value for money', body: 'Exactly as described and the quality is better than I expected at this price. Delivery was on time and the packaging was neat.' },
    { title: 'Happy with the purchase', body: 'Good product, well packed and delivered a day early. Would buy from this seller again.' },
    { title: 'Recommended', body: 'Using it for a few weeks now and no complaints at all. Worth every rupee.' },
  ],
  mixed: [{ title: 'Decent, not perfect', body: 'Product is okay for the price. A couple of small things could be better but overall it does the job.' }],
  negative: [{ title: 'Expected more', body: 'Quality did not match the photos for me. Customer support responded quickly though.' }],
};

export const REVIEW_POOLS: Record<ReviewGroup, ReviewPool> = {
  phone: {
    positive: [
      { title: 'Superb display and battery', body: 'The AMOLED screen is bright even outdoors and the battery easily lasts a full day with heavy WhatsApp and YouTube use. Charging is really fast.' },
      { title: 'Best phone in this budget', body: 'Smooth performance, clean software without ads and the camera is very good in daylight. Night shots are decent too.' },
      { title: 'Great upgrade', body: 'Upgraded from a 4-year-old phone and the difference is huge. 5G works well in my area and calls are clear.' },
      { title: 'Camera is impressive', body: 'Portrait mode and the main camera take lovely photos of my kids. Video stabilisation works well while walking.' },
    ],
    mixed: [{ title: 'Good phone, average low-light camera', body: 'Performance and battery are great, but low-light photos are a little soft. Gets slightly warm while gaming.' }],
    negative: [{ title: 'Heating while charging', body: 'Phone gets warm during fast charging and the speaker could be louder. Otherwise fine.' }],
  },
  audio: {
    positive: [
      { title: 'Rich, balanced sound', body: 'Bass is punchy without overpowering the vocals. Noise cancellation works brilliantly on my daily metro ride.' },
      { title: 'Comfortable for hours', body: 'I wear them for 6–7 hours of work calls and they never hurt. Mic quality is clear according to my colleagues.' },
      { title: 'Battery lasts forever', body: 'Charged once a week and still going. Pairing with laptop and phone together is super handy.' },
    ],
    mixed: [{ title: 'Good sound, app needs work', body: 'Sound quality is very good for the price, but the companion app could be more polished.' }],
    negative: [{ title: 'Fit is not great for me', body: 'Sound is fine but the fit is loose for my ears even with the smaller tips.' }],
  },
  electronics: {
    positive: [
      { title: 'Excellent quality', body: 'Picture and build quality are excellent. Setup took ten minutes and the installation team was on time.' },
      { title: 'Works perfectly', body: 'Does exactly what it promises. Feels premium and the seller packed it very securely.' },
      { title: 'Great value', body: 'Compared several options and this gave the best features for the price. Very satisfied.' },
    ],
    mixed: [{ title: 'Good, minor issues', body: 'Overall good, but the remote feels a bit cheap compared to the product itself.' }],
    negative: [{ title: 'Took long to deliver', body: 'Product is fine but delivery took longer than the estimate shown.' }],
  },
  laptop: {
    positive: [
      { title: 'Light and fast', body: 'Carry it to office daily and barely notice the weight. Boots in seconds and handles 30+ Chrome tabs easily.' },
      { title: 'Perfect for coding and college', body: 'Keyboard is comfortable for long typing sessions and the battery lasts through my lectures.' },
      { title: 'Beast for gaming', body: 'Runs every game I play at high settings. Thermals are well managed in Balanced mode.' },
    ],
    mixed: [{ title: 'Great machine, average speakers', body: 'Performance and screen are excellent, but the speakers are just okay. Use headphones.' }],
    negative: [{ title: 'Fan noise under load', body: 'Fans get loud during heavy tasks. Everything else is good.' }],
  },
  computer: {
    positive: [
      { title: 'Upgraded my desk setup', body: 'Build quality is solid and it works flawlessly with both my laptop and desktop.' },
      { title: 'Feels premium', body: 'Typing feel is fantastic and the wireless connection never drops. Battery lasts weeks.' },
      { title: 'Crisp and smooth', body: 'Text is razor sharp and gaming at high refresh rate is buttery smooth. The stand is very sturdy.' },
    ],
    mixed: [{ title: 'Good but software is basic', body: 'Hardware is great, the configuration software is a bit basic.' }],
    negative: [{ title: 'Packaging could be better', body: 'Box was slightly dented on arrival, though the product works fine.' }],
  },
  apparel: {
    positive: [
      { title: 'Fits perfectly', body: 'Ordered my usual size and it fits just right. Fabric is soft and breathable, perfect for summer.' },
      { title: 'Colour did not fade', body: 'Washed it five times already and the colour and shape are still like new.' },
      { title: 'Looks premium', body: 'The stitching and fabric feel much more expensive than the price. Got compliments at office.' },
      { title: 'Comfortable all day', body: 'Wore it for a full day of travel and it stayed comfortable and wrinkle-free.' },
    ],
    mixed: [{ title: 'Nice, runs slightly large', body: 'Good quality fabric but it runs a little large. Consider ordering one size down.' }],
    negative: [{ title: 'Size issue', body: 'Fabric is good but the fit was tight around the shoulders for me. Exchanged for a bigger size.' }],
  },
  ethnic: {
    positive: [
      { title: 'Absolutely beautiful', body: 'Wore it for my cousin\'s wedding and got so many compliments. The work is even prettier in person.' },
      { title: 'Lovely craftsmanship', body: 'The embroidery is neat and detailed. Fabric drapes beautifully and is comfortable for long functions.' },
      { title: 'Perfect for festivals', body: 'Colour is rich and exactly as shown. Packed lovingly in a cloth pouch, great for gifting too.' },
    ],
    mixed: [{ title: 'Pretty but needs ironing', body: 'Design is beautiful, but it creases easily. Needs a good press before wearing.' }],
    negative: [{ title: 'Colour slightly different', body: 'Shade is a bit darker than the photos. Quality is okay.' }],
  },
  kids: {
    positive: [
      { title: 'Soft and comfy for my son', body: 'Super soft fabric and no tags to scratch. My son wants to wear them every day.' },
      { title: 'Survives the washing machine', body: 'After many washes they still look new. Great value for a pack.' },
      { title: 'Adorable', body: 'So cute on my daughter and the size guide was accurate.' },
    ],
    mixed: [{ title: 'Good, slightly small', body: 'Quality is lovely but it runs a little small. Buy one size up for growing kids.' }],
    negative: [{ title: 'Thread came loose', body: 'A seam came loose after a few washes. The seller offered a replacement quickly.' }],
  },
  shoes: {
    positive: [
      { title: 'Super comfortable', body: 'Walked 10 km on day one with no blisters. Cushioning is great and they are very light.' },
      { title: 'True to size', body: 'Ordered my regular UK size and they fit perfectly. Look even better in person.' },
      { title: 'Great for daily wear', body: 'Wearing them to office every day for a month now. Sole grip is good even on wet floors.' },
    ],
    mixed: [{ title: 'Good look, needs breaking in', body: 'Looks smart but took a week to break in. Comfortable now.' }],
    negative: [{ title: 'Slightly narrow', body: 'Fit is narrow for wide feet. Quality otherwise seems fine.' }],
  },
  watch: {
    positive: [
      { title: 'Elegant and classy', body: 'Looks far more expensive than it is. The strap is comfortable and the dial is beautiful.' },
      { title: 'Feature packed', body: 'Health tracking is accurate compared to my oximeter and the calling feature works well in the car.' },
      { title: 'Great gift', body: 'Bought it as an anniversary gift and my husband loves it. Lovely box packaging.' },
    ],
    mixed: [{ title: 'Good, battery could be better', body: 'Display is bright and features are good, but always-on display drains the battery faster.' }],
    negative: [{ title: 'Strap quality average', body: 'Watch is nice but the strap feels cheap. Replaced it with a better one.' }],
  },
  bag: {
    positive: [
      { title: 'Spacious and sturdy', body: 'Fits my 15.6" laptop, charger, lunch box and a jacket easily. Survived heavy rain without any water getting in.' },
      { title: 'Perfect travel companion', body: 'Took it on a week-long trip. Wheels are smooth and it fits in the cabin overhead easily.' },
      { title: 'Looks classy', body: 'Structured and elegant, and the sling strap is very handy. Gets lots of compliments.' },
    ],
    mixed: [{ title: 'Good, zips are stiff', body: 'Good capacity and comfortable straps, but the zips were stiff initially.' }],
    negative: [{ title: 'Smaller than expected', body: 'Capacity is smaller than I imagined. Check the dimensions carefully.' }],
  },
  jewellery: {
    positive: [
      { title: 'Stunning piece', body: 'The detailing is gorgeous and it looks like real gold. Wore it with a silk saree for Diwali.' },
      { title: 'Lightweight and pretty', body: 'Very light and comfortable to wear all day. Did not irritate my sensitive skin.' },
      { title: 'Beautiful gift', body: 'Bought it for my mother and she loved it. Came in a lovely gift box.' },
    ],
    mixed: [{ title: 'Nice but a bit small', body: 'Pretty design but smaller than it looks in the photos.' }],
    negative: [{ title: 'Clasp is weak', body: 'The clasp feels flimsy. Looks nice otherwise.' }],
  },
  accessory: {
    positive: [
      { title: 'Excellent quality leather', body: 'Leather feels genuine and the stitching is neat. Slim enough for my front pocket.' },
      { title: 'Stylish and useful', body: 'Looks great and does exactly what I needed. Good value.' },
      { title: 'Perfect gift', body: 'Gifted to my brother and he uses it every day.' },
    ],
    mixed: [{ title: 'Okay for the price', body: 'Decent product for the price, though the finish could be better.' }],
    negative: [{ title: 'Not my style', body: 'Looked different from the photos for me. Quality is acceptable.' }],
  },
  grocery: {
    positive: [
      { title: 'Fresh and authentic', body: 'Tastes fresh and pure, just like what we used to get from the village. Packaging was intact.' },
      { title: 'Excellent aroma', body: 'Lovely aroma and taste. My mother approves, which says everything!' },
      { title: 'Will reorder', body: 'Quality is consistent and the price is better than my local store. Monthly order now.' },
    ],
    mixed: [{ title: 'Good, slightly pricey', body: 'Quality is very good, but a little more expensive than regular brands.' }],
    negative: [{ title: 'Pack was damaged', body: 'The outer pack was torn on arrival. Seller refunded quickly.' }],
  },
  kitchen: {
    positive: [
      { title: 'Cooks evenly', body: 'Heats evenly and food does not stick at all. Cleaning takes seconds.' },
      { title: 'Sturdy and powerful', body: 'Grinds idli batter and masalas perfectly. Very sturdy jars and no leakage.' },
      { title: 'Beautiful and practical', body: 'Looks lovely on the dining table and is easy to clean. Great quality for the price.' },
    ],
    mixed: [{ title: 'Good but heavy', body: 'Excellent quality but quite heavy to handle every day.' }],
    negative: [{ title: 'Noisy', body: 'Works fine but is louder than my old one.' }],
  },
  furniture: {
    positive: [
      { title: 'Looks premium in my living room', body: 'Colour and finish are exactly as shown. Very comfortable and the assembly took only 15 minutes.' },
      { title: 'My back thanks me', body: 'Lumbar support and adjustable armrests make long workdays so much easier.' },
      { title: 'Solid and well made', body: 'Sturdy, good quality wood and easy to assemble with the instructions.' },
    ],
    mixed: [{ title: 'Nice, assembly was tricky', body: 'Looks good, but a couple of holes were slightly misaligned during assembly.' }],
    negative: [{ title: 'Delivery delayed', body: 'Product is good but delivery took a week longer than promised.' }],
  },
  beauty: {
    positive: [
      { title: 'Visible glow in two weeks', body: 'My skin looks brighter and my dark spots have faded. Lightweight and no breakouts.' },
      { title: 'Lovely texture', body: 'Absorbs quickly, not sticky at all and works well under sunscreen.' },
      { title: 'Long lasting', body: 'Stays on through lunch and does not dry my lips. The shade is perfect for Indian skin.' },
    ],
    mixed: [{ title: 'Good but small quantity', body: 'Works well but finishes quickly for the price.' }],
    negative: [{ title: 'Did not suit me', body: 'Caused slight irritation on my sensitive skin. Patch test first.' }],
  },
  sports: {
    positive: [
      { title: 'Great pickup and balance', body: 'Light pickup and the sweet spot is big. Hitting good shots in nets already.' },
      { title: 'Match quality', body: 'Holds shape and air well after weeks of weekend games. Good grip on turf.' },
      { title: 'Smooth ride', body: 'Gears shift smoothly and the disc brakes are reassuring in traffic. Assembly was simple.' },
    ],
    mixed: [{ title: 'Good, needs adjustment', body: 'Nice product, but needed a small adjustment at a local shop.' }],
    negative: [{ title: 'Heavier than expected', body: 'A bit heavier than I expected. Quality seems fine.' }],
  },
  fitness: {
    positive: [
      { title: 'Perfect for home workouts', body: 'Great grip, no slipping even during sweaty sessions. Thick enough for my knees.' },
      { title: 'Solid build', body: 'Quality is excellent and they do not roll around. Perfect for my home gym corner.' },
      { title: 'Value for money', body: 'Good quality for the price and very handy for daily workouts.' },
    ],
    mixed: [{ title: 'Good, had a smell initially', body: 'Works well but had a mild smell for the first couple of days.' }],
    negative: [{ title: 'Average quality', body: 'Does the job but feels a bit flimsy.' }],
  },
  book: {
    positive: [
      { title: 'Could not put it down', body: 'Beautifully written and so moving. Finished it in two evenings.' },
      { title: 'Extremely practical', body: 'Clear, actionable advice. The study plans helped me prepare for my interviews.' },
      { title: 'My kids love it', body: 'Lovely illustrations and stories. Bedtime reading has become our favourite time.' },
    ],
    mixed: [{ title: 'Good read, slow start', body: 'Starts slowly but picks up nicely in the second half.' }],
    negative: [{ title: 'Print quality average', body: 'Content is good, but a few pages had faint printing.' }],
  },
  toy: {
    positive: [
      { title: 'Hours of fun', body: 'My 4-year-old plays with it every day. Well finished with no sharp edges.' },
      { title: 'So soft and cuddly', body: 'Super soft and well stitched. My daughter sleeps with it every night.' },
      { title: 'Great family game', body: 'We play every weekend now. Good quality pieces and board.' },
    ],
    mixed: [{ title: 'Nice, a bit small', body: 'Good quality but smaller than I expected from the photos.' }],
    negative: [{ title: 'Paint chipped', body: 'A little paint chipped on one piece after a week.' }],
  },
  auto: {
    positive: [
      { title: 'Rock solid on bad roads', body: 'Phone does not move even over speed breakers. Easy to install.' },
      { title: 'Lifesaver on a road trip', body: 'Used it on a highway when a tyre was low. Auto cut-off works perfectly.' },
      { title: 'Car looks brand new', body: 'Foam is thick and the wax gives a great shine. Microfibre cloths are excellent.' },
    ],
    mixed: [{ title: 'Works, a bit noisy', body: 'Does the job but is quite noisy while running.' }],
    negative: [{ title: 'Cable too short', body: 'Cable does not reach the rear tyres of my SUV easily.' }],
  },
};

export function reviewPool(group: ReviewGroup): ReviewPool {
  const pool = REVIEW_POOLS[group];
  return {
    positive: [...pool.positive, ...GENERIC.positive],
    mixed: [...pool.mixed, ...GENERIC.mixed],
    negative: [...pool.negative, ...GENERIC.negative],
  };
}
