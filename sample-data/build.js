/**
 * node build.js jobs            -> prints render jobs as JSON lines: file<TAB>query
 * node build.js csv [imageBase] -> writes calibre-products.csv (Shopify product import format)
 *
 * imageBase defaults to this repo's theme assets on GitHub, so the CSV imports
 * into any store without hosting the renders yourself.
 *
 * Prices in watches.js are written in USD-like units; the store currency is LKR,
 * so they are multiplied by PRICE_FACTOR and rounded.
 */
const fs = require('fs');
const path = require('path');
const { VENDOR, PRODUCTS } = require('./watches.js');

const PRICE_FACTOR = 300;
const price = (n) => (Math.round((n * PRICE_FACTOR) / 1000) * 1000).toFixed(2);
const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Every purchasable combination with the picture that shows it. */
function variants(p) {
  const names = p.options ? Object.keys(p.options) : [];
  const combos = [];
  if (!names.length) combos.push({});
  else if (names.length === 1) p.options[names[0]].forEach((v) => combos.push({ [names[0]]: v }));
  else p.options[names[0]].forEach((a) => p.options[names[1]].forEach((b) => combos.push({ [names[0]]: a, [names[1]]: b })));

  return combos.map((c) => {
    const dial = c.Dial || p.dial;
    const strap = c.Strap || p.strap || (p.options && p.options.Strap && p.options.Strap[0]);
    let query, alt;
    if (p.accessory === 'strap') {
      query = `view=strap&handle=${p.handle}&strap=${encodeURIComponent(c.Colour)}`;
      alt = `${p.title} in ${c.Colour.replace(' leather', '').toLowerCase()}`;
    } else if (p.accessory === 'roll') {
      query = `view=roll&handle=${p.handle}&colour=${encodeURIComponent(c.Colour)}`;
      alt = `${p.title} in ${c.Colour.toLowerCase()}`;
    } else {
      query = `view=front&handle=${p.handle}&dial=${encodeURIComponent(dial)}&strap=${encodeURIComponent(strap)}`;
      alt = `${p.title} with ${dial.toLowerCase()} dial on ${strap.toLowerCase()}`;
    }
    const file = `demo-${p.handle}-${slug(Object.values(c).join('-') || 'front')}.jpg`;
    let amount = typeof p.price === 'number' ? p.price : p.price[c.Strap];
    return { combo: c, file, query, alt, price: price(amount) };
  });
}

function backImage(p) {
  if (p.accessory) return null;
  const strap = p.strap || (p.options && p.options.Strap && p.options.Strap[0]);
  return {
    file: `demo-${p.handle}-caseback.jpg`,
    query: `view=back&handle=${p.handle}&strap=${encodeURIComponent(strap)}`,
    alt: `${p.title} exhibition caseback showing calibre ${p.specs.calibre}`,
  };
}

/** Specs travel as tags ("spec_power_reserve:72 hours") so a plain CSV import keeps them. */
function tags(p) {
  const t = [p.accessory ? 'Accessories' : 'Watches', p.collection];
  if (p.limited) t.push('Limited edition');
  for (const [k, v] of Object.entries(p.specs)) {
    t.push(`spec_${k}:${v.replace(/(\d),(\d)/g, '$1 $2').replace(/, /g, ' / ')}`);
  }
  if (p.limited) t.push(`spec_edition:${p.limited}`);
  return t.join(', ');
}

const mode = process.argv[2];
if (mode === 'jobs') {
  const seen = new Set();
  for (const p of PRODUCTS) {
    for (const v of [...variants(p), backImage(p)].filter(Boolean)) {
      if (seen.has(v.file)) continue;
      seen.add(v.file);
      console.log(`${v.file}\t${v.query}`);
    }
  }
} else if (mode === 'csv') {
  const base = process.argv[3] || 'https://raw.githubusercontent.com/codeswind/calibre-shopify-theme/main/assets/';
  const cols = ['Handle', 'Title', 'Body (HTML)', 'Vendor', 'Product Category', 'Type', 'Tags', 'Published',
    'Option1 Name', 'Option1 Value', 'Option2 Name', 'Option2 Value', 'Variant SKU', 'Variant Grams',
    'Variant Inventory Tracker', 'Variant Inventory Qty', 'Variant Inventory Policy', 'Variant Fulfillment Service',
    'Variant Price', 'Variant Compare At Price', 'Variant Requires Shipping', 'Variant Taxable',
    'Image Src', 'Image Position', 'Image Alt Text', 'Variant Image', 'Variant Weight Unit', 'SEO Title', 'SEO Description', 'Status'];
  const esc = (v) => (v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const rows = [cols.join(',')];
  const row = (o) => rows.push(cols.map((c) => esc(o[c])).join(','));

  for (const p of PRODUCTS) {
    const vs = variants(p);
    const names = p.options ? Object.keys(p.options) : ['Title'];
    const images = [];
    for (const v of vs) if (!images.find((i) => i.file === v.file)) images.push(v);
    const back = backImage(p);
    if (back) images.splice(1, 0, back);

    vs.forEach((v, i) => {
      const o = { Handle: p.handle };
      if (i === 0) {
        Object.assign(o, {
          Title: p.title, 'Body (HTML)': p.body, Vendor: VENDOR, Type: p.type, Tags: tags(p), Published: 'TRUE',
          'Option1 Name': names[0], 'Option2 Name': names[1] || '', Status: 'active',
          'SEO Title': `${p.title} | ${VENDOR}`,
          'SEO Description': p.body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 155),
        });
      }
      const vals = p.options ? names.map((n) => v.combo[n]) : ['Default Title'];
      Object.assign(o, {
        'Option1 Value': vals[0], 'Option2 Value': vals[1] || '',
        'Variant SKU': `AH-${slug(p.handle).toUpperCase()}-${i + 1}`.slice(0, 40),
        'Variant Grams': p.accessory ? 60 : 140, 'Variant Weight Unit': 'g',
        'Variant Inventory Tracker': 'shopify', 'Variant Inventory Qty': p.inventory || 8,
        'Variant Inventory Policy': 'deny', 'Variant Fulfillment Service': 'manual',
        'Variant Price': v.price, 'Variant Compare At Price': p.compare ? price(p.compare) : '',
        'Variant Requires Shipping': 'TRUE', 'Variant Taxable': 'TRUE',
        'Variant Image': p.options ? base + v.file : '',
      });
      if (images[i]) Object.assign(o, { 'Image Src': base + images[i].file, 'Image Position': i + 1, 'Image Alt Text': images[i].alt });
      row(o);
    });
    for (let i = vs.length; i < images.length; i++) {
      row({ Handle: p.handle, 'Image Src': base + images[i].file, 'Image Position': i + 1, 'Image Alt Text': images[i].alt });
    }
  }
  fs.writeFileSync(path.join(__dirname, 'calibre-products.csv'), rows.join('\n') + '\n');
  console.log(`Wrote ${rows.length - 1} rows for ${PRODUCTS.length} products`);
}
