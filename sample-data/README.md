# Sample data

The demo catalogue: 10 watches and 2 accessories from the fictional Atelier Halvard, with their specs as `spec_<key>:<value>` tags.

| File | What it is |
|---|---|
| `calibre-products.csv` | Ready to import under **Products → Import** in the Shopify admin |
| `watches.js` | The catalogue itself: titles, descriptions, options, prices and specs |
| `build.js` | Turns `watches.js` into the CSV |

## Import

1. In the Shopify admin, go to **Products → Import** and upload `calibre-products.csv`.
2. Product images download from this repository's `assets/` folder on GitHub, so you don't need to host anything.
3. Check the stock afterwards (see below).

## Stock and store locations

Each variant is set to 8 in stock (3 for the limited Squelette 39), in the `Variant Inventory Qty` column.

**Shopify only reads that column when the store has a single location.** Stores with more than one location (Shopify's test data adds a few) import every variant with 0 in stock, so the shop shows "Sold out". In that case, set the quantities under **Products → Inventory**, or export the inventory CSV there, fill in the **On hand** column and import it again.

## Regenerate the CSV

After editing `watches.js`:

```sh
node build.js csv
```

To load images from somewhere else, pass a base URL that ends in `/`:

```sh
node build.js csv https://example.com/images/
```

Prices in `watches.js` are in USD-like units. The demo store sells in Sri Lankan rupees, so `build.js` multiplies them by `PRICE_FACTOR` (300) and rounds to the nearest thousand. Change that constant for a store in another currency.
