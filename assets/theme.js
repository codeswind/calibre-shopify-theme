/**
 * Calibre theme — global behaviour.
 *
 * Architecture: dependency-free Custom Elements. Components never call each
 * other directly; they talk through DOM events on `document`:
 *   - `cart:updated`  detail: { cart, sections }  → drawer, counters, cart page re-render
 *   - `cart:open`                                → cart drawer opens
 * Server HTML is the single source of truth: after every cart or variant
 * change we ask Shopify's Section Rendering API for fresh section markup
 * instead of re-implementing Liquid templates in JavaScript.
 */
(() => {
  const routes = window.Calibre?.routes ?? {};
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ------------------------------------------------------------------ */
  /* Utilities                                                           */
  /* ------------------------------------------------------------------ */

  const parseHtml = (html) => new DOMParser().parseFromString(html, 'text/html');

  /** Replace an element with the matching element from fetched section HTML. */
  function swapFromHtml(html, selector, root = document) {
    const fresh = parseHtml(html).querySelector(selector);
    const current = root.querySelector(selector);
    if (fresh && current) current.replaceWith(fresh);
  }

  /* ------------------------------------------------------------------ */
  /* Cart API                                                            */
  /* ------------------------------------------------------------------ */

  const cartApi = {
    /** Every section that must re-render after a cart change registers itself. */
    get sections() {
      const ids = new Set();
      document.querySelectorAll('[data-cart-section]').forEach((el) => ids.add(el.dataset.cartSection));
      return [...ids];
    },

    async request(url, body) {
      const response = await fetch(`${url}.js`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ ...body, sections: this.sections, sections_url: window.location.pathname }),
      });
      const data = await response.json();
      if (!response.ok || data.status) {
        throw new Error(data.description || data.message || window.Calibre.strings.cartError);
      }
      return data;
    },

    async add(formData) {
      // The JSON endpoint wants properties nested ({ properties: { Engraving } }), unlike a
      // form POST, which understands "properties[Engraving]" keys. Nest them here.
      const body = { properties: {} };
      for (const [key, value] of formData.entries()) {
        const property = key.match(/^properties\[(.+)\]$/);
        if (property) body.properties[property[1]] = value;
        else body[key] = value;
      }
      if (!Object.keys(body.properties).length) delete body.properties;
      body.quantity = Number(body.quantity || 1);
      if (!body.selling_plan) delete body.selling_plan;
      const added = await this.request(routes.cart_add_url, { items: [body] });
      const cart = await (await fetch(`${routes.cart_url}.js`)).json();
      return { cart, sections: added.sections };
    },

    async change(line, quantity) {
      const cart = await this.request(routes.cart_change_url, { line, quantity });
      return { cart, sections: cart.sections };
    },

    async update(body) {
      const cart = await this.request(routes.cart_update_url, body);
      return { cart, sections: cart.sections };
    },

    publish(detail) {
      window.Calibre.cart = detail.cart; // latest cart JSON, for components that need data Liquid lacks
      document.dispatchEvent(new CustomEvent('cart:updated', { detail }));
    },
  };

  window.Calibre = Object.assign(window.Calibre ?? {}, { cartApi, swapFromHtml, parseHtml });

  /* ------------------------------------------------------------------ */
  /* AJAX add to cart — any <form data-ajax-cart> (product page, quick   */
  /* view, quick-add on cards, cart upsells)                             */
  /* ------------------------------------------------------------------ */

  document.addEventListener('submit', async (event) => {
    const form = event.target.closest('form[data-ajax-cart]');
    if (!form || window.Calibre.cartType !== 'drawer') return; // page mode: normal POST to /cart/add
    event.preventDefault();

    const button = event.submitter ?? form.querySelector('[type="submit"]');
    const errorEl = form.querySelector('[data-product-error]');
    button?.setAttribute('aria-busy', 'true');
    if (button) button.disabled = true;
    if (errorEl) errorEl.hidden = true;

    try {
      const result = await cartApi.add(new FormData(form));
      cartApi.publish(result);
      form.closest('dialog:not(#CartDrawer)')?.close();
      document.dispatchEvent(new CustomEvent('cart:open'));
    } catch (error) {
      if (errorEl) {
        errorEl.textContent = error.message;
        errorEl.hidden = false;
      }
    } finally {
      button?.removeAttribute('aria-busy');
      if (button) button.disabled = false;
    }
  });

  /* ------------------------------------------------------------------ */
  /* Dialog triggers: [data-open-dialog="id"], [data-close-dialog]       */
  /* ------------------------------------------------------------------ */

  document.addEventListener('click', (event) => {
    const opener = event.target.closest('[data-open-dialog]');
    if (opener) {
      const dialog = document.getElementById(opener.dataset.openDialog);
      if (dialog) {
        event.preventDefault();
        dialog.showModal();
        opener.setAttribute('aria-expanded', 'true');
        dialog.addEventListener('close', () => opener.setAttribute('aria-expanded', 'false'), { once: true });
      }
      return;
    }
    if (event.target.closest('[data-close-dialog]')) {
      event.target.closest('dialog')?.close();
      return;
    }
    // Clicking the backdrop (the <dialog> element itself) closes it.
    if (event.target instanceof HTMLDialogElement) event.target.close();
  });

  /* ------------------------------------------------------------------ */
  /* Header: transparent over the hero until the page scrolls            */
  /* ------------------------------------------------------------------ */

  const header = document.querySelector('[data-scroll-header]');
  if (header) {
    const sentinel = document.createElement('div');
    sentinel.style.cssText = 'position:absolute;top:0;height:40px;width:1px;pointer-events:none';
    document.body.prepend(sentinel);
    new IntersectionObserver(([entry]) => header.classList.toggle('is-scrolled', !entry.isIntersecting)).observe(
      sentinel
    );
  }

  /* ------------------------------------------------------------------ */
  /* View Transitions: name the clicked card image so it morphs into the */
  /* product page's main image (cross-document transition)               */
  /* ------------------------------------------------------------------ */

  document.addEventListener('pointerdown', (event) => {
    const card = event.target.closest('.product-card');
    if (!card) return;
    document.querySelectorAll('[style*="product-image"]').forEach((el) => el.style.removeProperty('view-transition-name'));
    card.querySelector('.product-card__image')?.style.setProperty('view-transition-name', 'product-image');
  });

  /* ------------------------------------------------------------------ */
  /* <cart-count> — header badge                                         */
  /* ------------------------------------------------------------------ */

  class CartCount extends HTMLElement {
    connectedCallback() {
      this.onUpdate = ({ detail }) => {
        const count = detail.cart.item_count;
        this.hidden = count === 0;
        this.textContent = count;
        if (!prefersReducedMotion.matches) this.animate([{ transform: 'scale(1.5)' }, { transform: 'scale(1)' }], 300);
      };
      document.addEventListener('cart:updated', this.onUpdate);
    }
    disconnectedCallback() {
      document.removeEventListener('cart:updated', this.onUpdate);
    }
  }
  customElements.define('cart-count', CartCount);

  /* ------------------------------------------------------------------ */
  /* <cart-drawer>                                                       */
  /* ------------------------------------------------------------------ */

  class CartDrawer extends HTMLElement {
    connectedCallback() {
      this.onUpdate = ({ detail }) => {
        const html = detail.sections?.[this.dataset.cartSection];
        if (html) swapFromHtml(html, '.cart-drawer__inner', this);
      };
      this.onOpen = () => {
        const dialog = this.querySelector('dialog');
        if (!dialog.open) dialog.showModal();
      };
      document.addEventListener('cart:updated', this.onUpdate);
      document.addEventListener('cart:open', this.onOpen);
    }
    disconnectedCallback() {
      document.removeEventListener('cart:updated', this.onUpdate);
      document.removeEventListener('cart:open', this.onOpen);
    }
  }
  customElements.define('cart-drawer', CartDrawer);

  /* ------------------------------------------------------------------ */
  /* <cart-items> — quantity changes and removal                         */
  /* ------------------------------------------------------------------ */

  class CartItems extends HTMLElement {
    connectedCallback() {
      this.addEventListener('change', (event) => {
        const input = event.target.closest('[data-line]');
        if (input) this.update(Number(input.dataset.line), Number(input.value));
      });
      this.addEventListener('click', (event) => {
        const remove = event.target.closest('[data-remove-line]');
        if (!remove) return;
        event.preventDefault();
        this.update(Number(remove.dataset.removeLine), 0);
      });
    }

    async update(line, quantity) {
      this.setAttribute('aria-busy', 'true');
      try {
        cartApi.publish(await cartApi.change(line, quantity));
      } catch (error) {
        const status = this.querySelector('[data-cart-error]');
        if (status) status.textContent = error.message;
      } finally {
        this.removeAttribute('aria-busy');
      }
    }
  }
  customElements.define('cart-items', CartItems);

  /* ------------------------------------------------------------------ */
  /* <cart-discount> — apply / remove discount codes                     */
  /* Shopify stores codes on the cart; /cart/update.js { discount: "A,B" } */
  /* replaces the full list, so we always send every code we want kept.  */
  /* ------------------------------------------------------------------ */

  class CartDiscount extends HTMLElement {
    connectedCallback() {
      // Liquid's cart.discount_codes can omit codes that don't apply yet, so
      // after any AJAX change we render the list from the Cart API's JSON.
      if (window.Calibre.cart) this.renderCodes(window.Calibre.cart.discount_codes || []);
      this.addEventListener('submit', (event) => {
        event.preventDefault();
        const code = this.querySelector('input[name="discount"]').value.trim();
        if (code) this.apply([...this.codes, code]);
      });
      this.addEventListener('click', (event) => {
        const remove = event.target.closest('[data-remove-discount]');
        if (remove) this.apply(this.codes.filter((c) => c !== remove.dataset.removeDiscount));
      });
    }

    get codes() {
      return [...this.querySelectorAll('[data-remove-discount]')].map((el) => el.dataset.removeDiscount);
    }

    renderCodes(codes) {
      this.querySelector('.discount__codes')?.remove();
      if (!codes.length) return;
      const template = this.querySelector('template[data-code-template]');
      const list = document.createElement('ul');
      list.className = 'discount__codes';
      list.setAttribute('role', 'list');
      for (const { code, applicable } of codes) {
        const item = template.content.firstElementChild.cloneNode(true);
        item.classList.toggle('is-invalid', !applicable);
        item.querySelector('[data-code]').textContent = code;
        const remove = item.querySelector('[data-remove-discount]');
        remove.dataset.removeDiscount = code;
        remove.setAttribute('aria-label', remove.getAttribute('aria-label').replace('__CODE__', code));
        if (applicable) item.querySelector('.discount__note')?.remove();
        list.append(item);
      }
      this.querySelector('details').append(list);
      this.querySelector('details').open = true;
    }

    async apply(codes) {
      this.setAttribute('aria-busy', 'true');
      try {
        cartApi.publish(await cartApi.update({ discount: [...new Set(codes)].join(',') }));
      } catch (error) {
        const status = this.querySelector('[data-discount-error]');
        if (status) status.textContent = error.message;
      } finally {
        this.removeAttribute('aria-busy');
      }
    }
  }
  customElements.define('cart-discount', CartDiscount);

  /* ------------------------------------------------------------------ */
  /* <cart-upsell> — "Complete your setup" in the drawer                 */
  /* Tries complementary products (Search & Discovery app), falls back   */
  /* to related products. Responses are cached per URL so re-rendering   */
  /* the drawer after each cart change doesn't flicker.                  */
  /* ------------------------------------------------------------------ */

  const upsellCache = new Map();

  class CartUpsell extends HTMLElement {
    async connectedCallback() {
      const { productId, sectionId, exclude } = this.dataset;
      if (!productId) return;
      const excluded = new Set((exclude || '').split(',').filter(Boolean));
      let html = '';
      for (const intent of ['complementary', 'related']) {
        const url = `${routes.product_recommendations_url}?product_id=${productId}&section_id=${sectionId}&limit=6&intent=${intent}`;
        if (!upsellCache.has(url)) upsellCache.set(url, fetch(url).then((r) => r.text()).catch(() => ''));
        const doc = parseHtml(await upsellCache.get(url));
        doc.querySelectorAll('[data-upsell-product]').forEach((el) => {
          if (excluded.has(el.dataset.upsellProduct)) el.remove();
        });
        doc.querySelectorAll('[data-upsell-product]:nth-child(n+4)').forEach((el) => el.remove());
        const list = doc.querySelector('[data-upsell]');
        if (list?.querySelector('[data-upsell-product]')) {
          html = list.outerHTML;
          break;
        }
      }
      if (html && this.isConnected) this.innerHTML = html;
    }
  }
  customElements.define('cart-upsell', CartUpsell);

  /* ------------------------------------------------------------------ */
  /* <quantity-input>                                                    */
  /* ------------------------------------------------------------------ */

  class QuantityInput extends HTMLElement {
    connectedCallback() {
      this.input = this.querySelector('input');
      this.addEventListener('click', (event) => {
        const button = event.target.closest('button[data-step]');
        if (!button) return;
        event.preventDefault();
        const min = Number(this.input.min || 0);
        const max = this.input.max ? Number(this.input.max) : Infinity;
        const next = Math.min(max, Math.max(min, Number(this.input.value) + Number(button.dataset.step)));
        if (next === Number(this.input.value)) return;
        this.input.value = next;
        this.input.dispatchEvent(new Event('change', { bubbles: true }));
      });
    }
  }
  customElements.define('quantity-input', QuantityInput);

  /* ------------------------------------------------------------------ */
  /* <product-info> — variant + selling plan changes (product page and   */
  /* quick view). Fetches the owning section with                        */
  /* ?option_values=…&selling_plan=…&section_id=… and swaps [data-swap]. */
  /* ------------------------------------------------------------------ */

  class ProductInfo extends HTMLElement {
    connectedCallback() {
      this.addEventListener('change', (event) => {
        if (event.target.matches('[data-option-value-id], [data-selling-plan]')) this.refresh();
      });
    }

    get sellingPlanId() {
      return this.querySelector('[data-selling-plan]:checked')?.value ?? '';
    }

    async refresh() {
      const params = new URLSearchParams({ section_id: this.dataset.sectionId });
      const optionValues = [...this.querySelectorAll('[data-option-value-id]:checked')].map(
        (el) => el.dataset.optionValueId
      );
      if (optionValues.length) params.set('option_values', optionValues.join(','));
      if (this.sellingPlanId) params.set('selling_plan', this.sellingPlanId);

      const focusedId = document.activeElement?.id;
      this.setAttribute('aria-busy', 'true');
      this.abortController?.abort();
      this.abortController = new AbortController();

      try {
        const response = await fetch(`${this.dataset.url}?${params}`, { signal: this.abortController.signal });
        const fresh = parseHtml(await response.text()).querySelector('product-info');
        if (!fresh) return;

        const currentMedia = this.querySelector('[data-swap="gallery"] img')?.getAttribute('src');
        const nextMedia = fresh.querySelector('[data-swap="gallery"] img')?.getAttribute('src');

        this.querySelectorAll('[data-swap]').forEach((current) => {
          const name = current.dataset.swap;
          if (name === 'gallery' && currentMedia === nextMedia) return;
          const next = fresh.querySelector(`[data-swap="${name}"]`);
          if (next) current.replaceWith(next);
        });

        if (focusedId) document.getElementById(focusedId)?.focus();

        this.dataset.variantId = fresh.dataset.variantId;
        if (this.hasAttribute('data-update-url')) {
          const url = new URL(window.location.href);
          url.searchParams.set('variant', fresh.dataset.variantId);
          if (this.sellingPlanId) url.searchParams.set('selling_plan', this.sellingPlanId);
          else url.searchParams.delete('selling_plan');
          window.history.replaceState({}, '', url);
        }
      } catch (error) {
        if (error.name !== 'AbortError') console.error(error);
      } finally {
        this.removeAttribute('aria-busy');
      }
    }
  }
  customElements.define('product-info', ProductInfo);

  /* ------------------------------------------------------------------ */
  /* Quick view — [data-quick-view="/products/handle"] opens #QuickView  */
  /* with /products/handle?section_id=quick-view                         */
  /* ------------------------------------------------------------------ */

  document.addEventListener('click', async (event) => {
    const trigger = event.target.closest('[data-quick-view]');
    if (!trigger) return;
    event.preventDefault();
    const dialog = document.getElementById('QuickView');
    const body = dialog?.querySelector('[data-quick-view-body]');
    if (!dialog || !body) {
      window.location.href = trigger.dataset.quickView;
      return;
    }
    trigger.setAttribute('aria-busy', 'true');
    try {
      const response = await fetch(`${trigger.dataset.quickView}?section_id=quick-view`);
      const content = parseHtml(await response.text()).querySelector('[data-quick-view-content]');
      body.replaceChildren(...(content ? [content] : []));
      dialog.showModal();
      dialog.addEventListener('close', () => trigger.focus(), { once: true });
    } finally {
      trigger.removeAttribute('aria-busy');
    }
  });

  /* ------------------------------------------------------------------ */
  /* <predictive-search>                                                 */
  /* ------------------------------------------------------------------ */

  class PredictiveSearch extends HTMLElement {
    connectedCallback() {
      this.input = this.querySelector('input[type="search"]');
      this.results = this.querySelector('[data-predictive-results]');
      let timer;
      this.input.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(() => this.search(this.input.value.trim()), 250);
      });
    }

    async search(term) {
      if (term.length < 2) {
        this.results.replaceChildren();
        return;
      }
      this.controller?.abort();
      this.controller = new AbortController();
      const params = new URLSearchParams({
        q: term,
        section_id: 'predictive-search',
        'resources[type]': 'product,collection,query',
        'resources[limit]': '6',
      });
      try {
        const response = await fetch(`${routes.predictive_search_url}?${params}`, { signal: this.controller.signal });
        const fresh = parseHtml(await response.text()).querySelector('[data-predictive-results]');
        this.results.replaceChildren(...(fresh ? fresh.childNodes : []));
      } catch (error) {
        if (error.name !== 'AbortError') this.results.replaceChildren();
      }
    }
  }
  customElements.define('predictive-search', PredictiveSearch);
  /* ------------------------------------------------------------------ *
   * Product memory: wishlist and recently viewed.
   * Both are lists of product handles in localStorage. Cards are never
   * rebuilt in JavaScript: <product-list> asks the Section Rendering API
   * for the `card-render` section, so saved items match grid cards exactly.
   * ------------------------------------------------------------------ */
  const productMemory = {
    keys: { wishlist: 'calibre:wishlist', recent: 'calibre:recent' },
    limits: { wishlist: 24, recent: 12 },
    get(list) {
      try {
        const value = JSON.parse(localStorage.getItem(this.keys[list]));
        return Array.isArray(value) ? value : [];
      } catch {
        return [];
      }
    },
    set(list, handles) {
      localStorage.setItem(this.keys[list], JSON.stringify(handles.slice(0, this.limits[list])));
      document.dispatchEvent(new CustomEvent(`${list}:change`, { detail: { handles: this.get(list) } }));
    },
    has(list, handle) {
      return this.get(list).includes(handle);
    },
    toggle(list, handle) {
      const handles = this.get(list);
      const next = handles.includes(handle) ? handles.filter((h) => h !== handle) : [handle, ...handles];
      this.set(list, next);
      return next.includes(handle);
    },
    /** Most recent first, no duplicates. */
    remember(list, handle) {
      this.set(list, [handle, ...this.get(list).filter((h) => h !== handle)]);
    },
  };
  window.Calibre.productMemory = productMemory;

  /** Heart toggle on cards and the product page. */
  class WishlistButton extends HTMLElement {
    connectedCallback() {
      this.button = this.querySelector('button');
      this.button.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        productMemory.toggle('wishlist', this.dataset.handle);
      });
      this.sync = () => {
        const saved = productMemory.has('wishlist', this.dataset.handle);
        this.button.setAttribute('aria-pressed', String(saved));
      };
      document.addEventListener('wishlist:change', this.sync);
      this.sync();
    }
    disconnectedCallback() {
      document.removeEventListener('wishlist:change', this.sync);
    }
  }
  customElements.define('wishlist-button', WishlistButton);

  class WishlistCount extends HTMLElement {
    connectedCallback() {
      this.sync = () => {
        const count = productMemory.get('wishlist').length;
        this.textContent = String(count);
        this.hidden = count === 0;
      };
      document.addEventListener('wishlist:change', this.sync);
      // Another tab changed the list
      window.addEventListener('storage', (event) => event.key === productMemory.keys.wishlist && this.sync());
      this.sync();
    }
  }
  customElements.define('wishlist-count', WishlistCount);

  /**
   * <product-list data-source="wishlist|recent" data-limit="4" data-exclude="handle">
   * Renders cards for remembered handles. Handles that no longer exist (404) are dropped.
   */
  class ProductList extends HTMLElement {
    connectedCallback() {
      this.grid = this.querySelector('[data-product-list-grid]');
      this.empty = this.querySelector('[data-product-list-empty]');
      this.render();
      if (this.dataset.source === 'wishlist' && this.dataset.live !== 'false') {
        document.addEventListener('wishlist:change', () => this.render());
      }
    }

    async render() {
      const source = this.dataset.source;
      const limit = Number(this.dataset.limit) || 24;
      const handles = productMemory
        .get(source)
        .filter((handle) => handle !== this.dataset.exclude)
        .slice(0, limit);

      if (!handles.length) return this.finish(0);
      const root = (routes.root || '/').replace(/\/$/, '');
      const cards = await Promise.all(
        handles.map(async (handle) => {
          try {
            const response = await fetch(`${root}/products/${encodeURIComponent(handle)}?section_id=card-render`);
            if (response.status === 404) {
              productMemory.set(source, productMemory.get(source).filter((h) => h !== handle));
              return null;
            }
            const card = parseHtml(await response.text()).querySelector('[data-card]');
            if (!card) return null;
            const item = document.createElement('li');
            item.append(card);
            return item;
          } catch {
            return null;
          }
        })
      );
      const items = cards.filter(Boolean);
      this.grid.replaceChildren(...items);
      this.finish(items.length);
    }

    finish(count) {
      this.toggleAttribute('data-has-items', count > 0);
      if (this.empty) this.empty.hidden = count > 0;
      // Sections that would be empty (recently viewed on a first visit) hide themselves entirely
      if (this.dataset.hideWhenEmpty === 'true') this.closest('.shopify-section')?.toggleAttribute('hidden', count === 0);
    }
  }
  customElements.define('product-list', ProductList);
})();
