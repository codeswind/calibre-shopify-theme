# Calibre: a Shopify theme for a mechanical watch boutique

Calibre is an Online Store 2.0 theme for **Atelier Halvard**, a fictional maker of hand-built mechanical watches. It started from Shopify's [Skeleton theme](https://github.com/Shopify/skeleton-theme), and every section a shopper sees was designed and written for this brand.

It's a portfolio project. The aim was to show what a premium, custom Shopify build involves: interactive watch-specific tools, merchant-editable sections, and accessible, dependency-free JavaScript. It follows an earlier theme, [Snowline](https://github.com/codeswind/snowline-shopify-theme), built for a snowboard shop.

![Homepage with a live watch set to the visitor's local time](docs/screenshots/home.jpg)

## Demo

The store is a Shopify development store, so it sits behind a password. This short walkthrough shows it in use: the live watch, filtering by movement, choosing a strap, a caseback engraving preview, the wrist-fit check and the cart drawer.

![Walkthrough: live watch, movement filter, strap choice, engraving preview, wrist fit and cart drawer](docs/demo.gif)

## Highlights

| Product page | On a phone |
|---|---|
| ![Product page with spec highlights, strap options and caseback engraving](docs/screenshots/product.jpg) | ![The same product page at 390 px](docs/screenshots/mobile-product.jpg) |

**A live watch in the hero.** The homepage watch is drawn in SVG and keeps real time: 8 beats a second like a 28,800 vph movement, with the date window showing today's date. On load the hands sweep to the current time instead of jumping, the watch pauses when scrolled out of view, and reduced-motion users get a once-a-minute update without the seconds hand.

**Wrist fit and size guide.** Shoppers enter their wrist size and see the watch drawn to scale on their wrist, with a plain-language verdict based on lug-to-lug length, which matters more than case diameter. The size guide page reuses the same component, so you can try every case size on the same wrist.

![Size guide: choosing a case size redraws the watch on your wrist](docs/screenshots/size-guide.jpg)

**Compare up to three watches.** A compare tray follows you around the shop. The comparison fetches each watch's specs column from the server (Section Rendering API) and can hide the rows where every watch is the same.

![Comparing three watches side by side; dots mark the specs that differ](docs/screenshots/compare.jpg)

**Caseback engraving.** Up to 24 characters with a live circular preview in Roman or Italic, saved on the cart line as line item properties.

**Movement explorer.** Hotspots on a macro photo of a movement explain each part. They're real buttons, so they work with a keyboard and with screen readers.

**Shopping extras.** A wishlist with a header count that stays in sync across tabs, recently viewed products, "notify me when it's back" on sold-out variants, gift presentation and a gift message in the cart, and structured data for products and FAQs.

**Collection pages.** A photo banner, editorial tiles placed between products, and tag-based filters grouped into Movement, Case and Complication.

![Atelier page: page hero, process steps with workshop photos](docs/screenshots/atelier.jpg)

**Every page designed.** Atelier, FAQ, size guide, care and service, contact with boutiques, journal (reading time, tag filters, related articles), a 404 page with a watch stopped at 4:04, and a password page with a launch sign-up. Journal articles without their own image get one of the workshop photos, chosen from the article id so it stays the same everywhere the article appears.

![Journal: lead article with a workshop photo and Craft / Guides tag filters](docs/screenshots/journal.jpg)

| 404 | Password page |
|---|---|
| ![A watch stopped at 4:04](docs/screenshots/not-found.jpg) | ![Opening soon page with email sign-up](docs/screenshots/password.jpg) |

## How it's built

- **Liquid sections and blocks** with schemas, so merchants can rearrange and edit every page in the theme editor. Page layouts are JSON templates (`page.atelier.json`, `page.faq.json` and so on).
- **Web Components, no framework or build step.** Each interactive piece (`live-watch`, `wrist-fit`, `compare-tray`, `product-list`, `wishlist-button`) is a small custom element whose CSS and JS sit next to its Liquid in `{% stylesheet %}` / `{% javascript %}` tags.
- **Server-rendered fragments.** Quick view, compare columns and wishlist cards fetch HTML from Shopify's Section Rendering API (`?section_id=`), so cards look identical everywhere and there's no client-side templating.
- **Specs from metafields, with a fallback.** Watch specs are read from `product.metafields.custom.*` first, then from `spec_<key>:<value>` tags, which is how the demo CSV imports them.
- **Cart AJAX API.** The add-to-cart call nests `properties` correctly; flat `properties[...]` keys in a JSON body are dropped silently by the Cart API.
- **Container queries in the cart.** Cart lines lay themselves out by the width of their list, not the viewport, so the same snippet fits the narrow drawer and the full cart page.
- **Fully translatable.** Every string goes through `locales/en.default.json`, and editor labels through `en.default.schema.json`.
- **Quality checks.** `shopify theme check` passes with 0 errors and 0 warnings. Pages were tested at 1440 px and 390 px with no sideways scrolling.

## Run it

```sh
shopify theme dev --store <your-store>.myshopify.com
```

Then, in the Shopify admin:

1. Import the demo watch catalogue, [`sample-data/calibre-products.csv`](sample-data/), under **Products → Import**. Images download from this repo. If your store has more than one location, set stock afterwards: the [sample data notes](sample-data/README.md) explain why.
2. Create an automated **Watches** collection (product tag is equal to `Watches`).
3. Create the pages (Atelier, FAQ, Size guide, Care, Contact, Wishlist) and give each its matching template.
4. In the **Search & Discovery** app, add a **Tag** filter so the Movement, Case and Complication groups appear.

## Credits

- Starting point: Shopify [Skeleton theme](https://github.com/Shopify/skeleton-theme), see `LICENSE.md`.
- Workshop photography: [Tima Miroshnichenko on Pexels](https://www.pexels.com/photo/hands-fixing-watch-mechanism-8327870/) and other Pexels contributors, under the Pexels licence. The full list is in [`docs/PHOTO-CREDITS.md`](docs/PHOTO-CREDITS.md).
- Product images are original SVG renders of fictional watches, so no real brand appears anywhere.
- Typefaces: Cormorant and Jost, served by Shopify's font library.
