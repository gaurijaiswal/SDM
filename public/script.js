'use strict';

(function () {
  const CART_STORAGE_KEY = 'cakecrate_cart_v1';
  const WEIGHT_MULTIPLIERS = {
    '0.5 kg': 1,
    '1 kg': 1.85,
    '2 kg': 3.5,
  };
  const WEIGHTS = ['0.5 kg', '1 kg', '2 kg'];

  // Clean inline SVG fallback if an external photo cannot load offline
  const FALLBACK_CAKE_IMAGE =
    'data:image/svg+xml;charset=UTF-8,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 450">
        <rect width="600" height="450" fill="#FBF3EE"/>
        <circle cx="300" cy="215" r="110" fill="#FFF3F5"/>
        <rect x="200" y="210" width="200" height="90" rx="18" fill="#D94E67"/>
        <rect x="215" y="175" width="170" height="45" rx="14" fill="#F7C2CC"/>
        <path d="M200 225c16 14 34 14 50 0s34-14 50 0 34 14 50 0 34-14 50 0" fill="none" stroke="#FFFDF9" stroke-width="10" stroke-linecap="round"/>
        <rect x="294" y="135" width="12" height="40" rx="6" fill="#2C1810"/>
        <circle cx="300" cy="126" r="10" fill="#D94E67"/>
        <text x="300" y="355" text-anchor="middle" font-family="Georgia,serif" font-size="24" fill="#2C1810">CakeCrate Fresh Bake</text>
      </svg>`
    );

  // State
  let cakes = [];
  let cart = loadCart();
  let selectedCategory = 'All';
  let egglessOnly = false;
  const selectedWeights = new Map(); // cakeId -> weight
  let lastFocusedElement = null;

  // DOM Elements
  const cakeGrid = document.getElementById('cakeGrid');
  const resultsCount = document.getElementById('resultsCount');
  const categoryButtons = document.querySelectorAll('.pill-btn[data-category]');
  const egglessToggle = document.getElementById('egglessToggle');
  const egglessSwitchLabel = document.getElementById('egglessSwitchLabel');
  const heroEgglessBtn = document.getElementById('heroEgglessBtn');

  const headerCartBtn = document.getElementById('headerCartBtn');
  const headerCartBadge = document.getElementById('headerCartBadge');
  const mobileMenuBtn = document.getElementById('mobileMenuBtn');
  const mobileEgglessBtn = document.getElementById('mobileEgglessBtn');
  const mobileCartBtn = document.getElementById('mobileCartBtn');
  const mobileCartBadge = document.getElementById('mobileCartBadge');

  const cartBackdrop = document.getElementById('cartBackdrop');
  const cartDrawer = document.getElementById('cartDrawer');
  const closeCartBtn = document.getElementById('closeCartBtn');
  const browseFromEmptyBtn = document.getElementById('browseFromEmptyBtn');
  const cartEmptyState = document.getElementById('cartEmptyState');
  const cartFilledState = document.getElementById('cartFilledState');
  const cartItemsList = document.getElementById('cartItemsList');
  const cartSubtotal = document.getElementById('cartSubtotal');
  const cartTotal = document.getElementById('cartTotal');

  const checkoutForm = document.getElementById('checkoutForm');
  const customerNameInput = document.getElementById('customerName');
  const customerPhoneInput = document.getElementById('customerPhone');
  const customerAddressInput = document.getElementById('customerAddress');
  const deliveryDateInput = document.getElementById('deliveryDate');
  const cakeNoteInput = document.getElementById('cakeNote');
  const checkoutError = document.getElementById('checkoutError');
  const placeOrderBtn = document.getElementById('placeOrderBtn');

  const confirmationModal = document.getElementById('confirmationModal');
  const confirmOrderId = document.getElementById('confirmOrderId');
  const confirmCustomerName = document.getElementById('confirmCustomerName');
  const confirmDeliveryDate = document.getElementById('confirmDeliveryDate');
  const confirmTotal = document.getElementById('confirmTotal');
  const copyOrderIdBtn = document.getElementById('copyOrderIdBtn');
  const continueShoppingBtn = document.getElementById('continueShoppingBtn');

  const toastRegion = document.getElementById('toastRegion');

  // -------------------- Helpers --------------------

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeImageSrc(url) {
    const str = String(url || '').trim();
    if (str.startsWith('/') || str.startsWith('https://') || str.startsWith('http://')) {
      return str;
    }
    return FALLBACK_CAKE_IMAGE;
  }

  function formatINR(amount) {
    return '₹' + Number(amount || 0).toLocaleString('en-IN');
  }

  function getPriceForWeight(basePrice, weight) {
    const multiplier = WEIGHT_MULTIPLIERS[weight] || 1;
    if (weight === '0.5 kg') return Math.round(Number(basePrice));
    return Math.round((Number(basePrice) * multiplier) / 10) * 10;
  }

  function formatReadableDate(isoDate) {
    if (!isoDate) return '—';
    const [y, m, d] = isoDate.split('-').map(Number);
    const date = new Date(y, (m || 1) - 1, d || 1);
    return date.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }

  function toLocalDateInputValue(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function setDefaultDeliveryDate() {
    const today = new Date();
    deliveryDateInput.min = toLocalDateInputValue(today);

    const tomorrow = new Date(today);
    tomorrow.setDate(today.getDate() + 1);
    if (!deliveryDateInput.value) {
      deliveryDateInput.value = toLocalDateInputValue(tomorrow);
    }
  }

  function showToast(message, type = 'default') {
    const toast = document.createElement('div');
    toast.className = `toast ${type !== 'default' ? `toast-${type}` : ''}`;
    toast.textContent = message;
    toastRegion.appendChild(toast);
    setTimeout(() => {
      toast.style.transition = 'opacity 0.24s ease, transform 0.24s ease';
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(-8px)';
      setTimeout(() => toast.remove(), 260);
    }, 2800);
  }

  function loadCart() {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveCart() {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage quota errors
    }
  }

  // -------------------- Cakes Fetching & Rendering --------------------

  async function fetchCakes() {
    try {
      const res = await fetch('/api/cakes');
      if (!res.ok) throw new Error('Unable to load menu right now.');
      const data = await res.json();
      cakes = Array.isArray(data) ? data : [];
      cakes.forEach((cake) => {
        if (!selectedWeights.has(cake.id)) {
          selectedWeights.set(cake.id, '0.5 kg');
        }
      });
      renderCakes();
      syncCartWithCatalog();
    } catch (err) {
      resultsCount.textContent = 'Menu unavailable';
      cakeGrid.innerHTML = `
        <div class="empty-state">
          <h3>Couldn't load the cake menu</h3>
          <p>${escapeHtml(err.message || 'Please make sure the CakeCrate server is running.')}</p>
          <button type="button" class="btn btn-primary" id="retryCakesBtn">Try Again</button>
        </div>
      `;
      const retryBtn = document.getElementById('retryCakesBtn');
      if (retryBtn) retryBtn.addEventListener('click', fetchCakes);
    }
  }

  function getFilteredCakes() {
    return cakes.filter((cake) => {
      const matchesCategory = selectedCategory === 'All' || cake.category === selectedCategory;
      const matchesEggless = !egglessOnly || Boolean(cake.eggless);
      return matchesCategory && matchesEggless;
    });
  }

  function renderCakes() {
    const filtered = getFilteredCakes();
    const label = filtered.length === 1 ? '1 cake' : `${filtered.length} cakes`;
    resultsCount.textContent = egglessOnly ? `${label} (Eggless)` : label;

    if (filtered.length === 0) {
      cakeGrid.innerHTML = `
        <div class="empty-state">
          <h3>No cakes match that filter</h3>
          <p>Try switching categories or turning off the Eggless Only filter to browse all bakes.</p>
          <button type="button" class="btn btn-secondary" id="resetFiltersBtn">Show All Cakes</button>
        </div>
      `;
      const resetBtn = document.getElementById('resetFiltersBtn');
      if (resetBtn) {
        resetBtn.addEventListener('click', () => {
          selectedCategory = 'All';
          setEgglessFilter(false);
          updateCategoryButtons();
          renderCakes();
        });
      }
      return;
    }

    cakeGrid.innerHTML = filtered
      .map((cake, index) => {
        const activeWeight = selectedWeights.get(cake.id) || '0.5 kg';
        const displayPrice = getPriceForWeight(cake.price, activeWeight);
        const isAvailable = cake.available !== false;
        const dietClass = cake.eggless ? 'eggless' : 'egg';
        const dietLabel = cake.eggless ? 'Eggless' : 'Contains Egg';
        const delay = Math.min(index * 60, 420);

        const weightButtons = WEIGHTS.map((weight) => {
          const isActive = weight === activeWeight;
          return `<button
            type="button"
            class="weight-btn ${isActive ? 'active' : ''}"
            data-action="weight"
            data-cake-id="${escapeHtml(cake.id)}"
            data-weight="${escapeHtml(weight)}"
            aria-pressed="${isActive ? 'true' : 'false'}"
            ${!isAvailable ? 'disabled' : ''}
          >${escapeHtml(weight)}</button>`;
        }).join('');

        return `
          <article class="cake-card ${isAvailable ? '' : 'sold-out'}" style="--delay: ${delay}ms;" data-cake-card="${escapeHtml(cake.id)}">
            <div class="cake-media">
              <img
                src="${escapeHtml(safeImageSrc(cake.image))}"
                alt="${escapeHtml(cake.name)} — ${escapeHtml(cake.category)}${cake.eggless ? ', eggless cake' : ''}"
                loading="lazy"
                decoding="async"
                width="400"
                height="300"
                data-fallback-img="true"
              >
              <div class="cake-badges">
                <span class="diet-badge ${dietClass}">
                  <span class="diet-dot" aria-hidden="true"></span>
                  ${dietLabel}
                </span>
              </div>
              ${!isAvailable ? '<div class="sold-out-overlay">Out of Stock</div>' : ''}
            </div>

            <div class="cake-body">
              <span class="cake-category">${escapeHtml(cake.category)}</span>
              <h3 class="cake-title">${escapeHtml(cake.name)}</h3>
              <p class="cake-desc">${escapeHtml(cake.description || 'Freshly baked in small batches.')}</p>

              <div class="weight-label">Choose weight</div>
              <div class="weight-group" role="group" aria-label="Weight options for ${escapeHtml(cake.name)}">
                ${weightButtons}
              </div>

              <div class="cake-footer">
                <div class="cake-price-wrap">
                  <span class="cake-price" data-price-for="${escapeHtml(cake.id)}">${formatINR(displayPrice)}</span>
                  <span class="cake-price-sub" data-weight-label-for="${escapeHtml(cake.id)}">${escapeHtml(activeWeight)}</span>
                </div>
                <button
                  type="button"
                  class="btn btn-primary btn-sm"
                  data-action="add"
                  data-cake-id="${escapeHtml(cake.id)}"
                  ${!isAvailable ? 'disabled' : ''}
                >${isAvailable ? 'Add to Cart' : 'Unavailable'}</button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    // Attach image error fallback without inline onerror attributes
    cakeGrid.querySelectorAll('img[data-fallback-img="true"]').forEach((img) => {
      img.addEventListener(
        'error',
        () => {
          if (img.src !== FALLBACK_CAKE_IMAGE) {
            img.src = FALLBACK_CAKE_IMAGE;
          }
        },
        { once: true }
      );
    });
  }

  function updateCategoryButtons() {
    categoryButtons.forEach((btn) => {
      const active = btn.dataset.category === selectedCategory;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function setEgglessFilter(enabled) {
    egglessOnly = Boolean(enabled);
    egglessToggle.checked = egglessOnly;
    egglessToggle.setAttribute('aria-checked', egglessOnly ? 'true' : 'false');
    egglessSwitchLabel.classList.toggle('active', egglessOnly);
    mobileEgglessBtn.classList.toggle('eggless-active', egglessOnly);
    mobileEgglessBtn.setAttribute('aria-pressed', egglessOnly ? 'true' : 'false');
  }

  // -------------------- Cart Logic --------------------

  function syncCartWithCatalog() {
    if (cakes.length === 0) return;
    const cakeMap = new Map(cakes.map((c) => [c.id, c]));
    cart = cart
      .filter((item) => cakeMap.has(item.cakeId) && cakeMap.get(item.cakeId).available !== false)
      .map((item) => {
        const cake = cakeMap.get(item.cakeId);
        return {
          ...item,
          name: cake.name,
          image: cake.image,
          unitPrice: getPriceForWeight(cake.price, item.weight),
        };
      });
    saveCart();
    renderCart();
  }

  function addToCart(cakeId) {
    const cake = cakes.find((c) => c.id === cakeId);
    if (!cake || cake.available === false) return;

    const weight = selectedWeights.get(cakeId) || '0.5 kg';
    const unitPrice = getPriceForWeight(cake.price, weight);
    const key = `${cakeId}__${weight}`;

    const existing = cart.find((item) => item.key === key);
    if (existing) {
      if (existing.quantity >= 25) {
        showToast('Maximum 25 items per cake weight.', 'error');
        return;
      }
      existing.quantity += 1;
      existing.unitPrice = unitPrice;
    } else {
      cart.push({
        key,
        cakeId: cake.id,
        name: cake.name,
        image: cake.image,
        weight,
        unitPrice,
        quantity: 1,
      });
    }

    saveCart();
    renderCart(true);
    showToast(`Added ${cake.name} (${weight}) to cart`, 'success');
  }

  function updateItemQuantity(key, delta) {
    const index = cart.findIndex((item) => item.key === key);
    if (index === -1) return;

    const nextQty = cart[index].quantity + delta;
    if (nextQty <= 0) {
      cart.splice(index, 1);
    } else if (nextQty > 25) {
      showToast('Maximum 25 items per cake weight.', 'error');
      return;
    } else {
      cart[index].quantity = nextQty;
    }

    saveCart();
    renderCart();
  }

  function removeItem(key) {
    cart = cart.filter((item) => item.key !== key);
    saveCart();
    renderCart();
  }

  function renderCart(pulseBadge = false) {
    const totalCount = cart.reduce((sum, item) => sum + item.quantity, 0);
    headerCartBadge.textContent = String(totalCount);
    mobileCartBadge.textContent = String(totalCount);

    if (pulseBadge) {
      headerCartBadge.classList.remove('bump');
      void headerCartBadge.offsetWidth;
      headerCartBadge.classList.add('bump');
    }

    if (cart.length === 0) {
      cartEmptyState.classList.remove('hidden');
      cartFilledState.classList.add('hidden');
      cartSubtotal.textContent = '₹0';
      cartTotal.textContent = '₹0';
      return;
    }

    cartEmptyState.classList.add('hidden');
    cartFilledState.classList.remove('hidden');

    let subtotal = 0;
    cartItemsList.innerHTML = cart
      .map((item) => {
        const lineTotal = item.unitPrice * item.quantity;
        subtotal += lineTotal;
        return `
          <div class="cart-item">
            <img
              src="${escapeHtml(safeImageSrc(item.image))}"
              alt="${escapeHtml(item.name)}"
              width="68"
              height="68"
              data-fallback-img="true"
            >
            <div class="cart-item-info">
              <div class="cart-item-top">
                <span class="cart-item-title">${escapeHtml(item.name)}</span>
                <button
                  type="button"
                  class="remove-item-btn"
                  data-cart-action="remove"
                  data-key="${escapeHtml(item.key)}"
                  aria-label="Remove ${escapeHtml(item.name)} (${escapeHtml(item.weight)})"
                >Remove</button>
              </div>
              <span class="cart-item-meta">${escapeHtml(item.weight)} &bull; ${formatINR(item.unitPrice)} each</span>
              <div class="cart-item-bottom">
                <div class="qty-control" role="group" aria-label="Quantity for ${escapeHtml(item.name)}">
                  <button
                    type="button"
                    class="qty-btn"
                    data-cart-action="dec"
                    data-key="${escapeHtml(item.key)}"
                    aria-label="Decrease quantity"
                  >−</button>
                  <span class="qty-value" aria-live="polite">${item.quantity}</span>
                  <button
                    type="button"
                    class="qty-btn"
                    data-cart-action="inc"
                    data-key="${escapeHtml(item.key)}"
                    aria-label="Increase quantity"
                  >+</button>
                </div>
                <span class="cart-item-total">${formatINR(lineTotal)}</span>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    cartItemsList.querySelectorAll('img[data-fallback-img="true"]').forEach((img) => {
      img.addEventListener(
        'error',
        () => {
          if (img.src !== FALLBACK_CAKE_IMAGE) img.src = FALLBACK_CAKE_IMAGE;
        },
        { once: true }
      );
    });

    cartSubtotal.textContent = formatINR(subtotal);
    cartTotal.textContent = formatINR(subtotal);
  }

  // -------------------- Drawer & Modal Controls --------------------

  function getFocusableElements(container) {
    return Array.from(
      container.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter((el) => el.offsetParent !== null);
  }

  function openCartDrawer() {
    lastFocusedElement = document.activeElement;
    cartBackdrop.classList.add('open');
    cartBackdrop.setAttribute('aria-hidden', 'false');
    cartDrawer.classList.add('open');
    cartDrawer.setAttribute('aria-hidden', 'false');
    document.body.classList.add('no-scroll');
    setTimeout(() => closeCartBtn.focus(), 80);
  }

  function closeCartDrawer() {
    cartBackdrop.classList.remove('open');
    cartBackdrop.setAttribute('aria-hidden', 'true');
    cartDrawer.classList.remove('open');
    cartDrawer.setAttribute('aria-hidden', 'true');
    if (!confirmationModal.classList.contains('open')) {
      document.body.classList.remove('no-scroll');
    }
    if (lastFocusedElement && typeof lastFocusedElement.focus === 'function') {
      lastFocusedElement.focus();
    }
  }

  function openConfirmationModal(order) {
    confirmOrderId.textContent = order.orderId;
    confirmCustomerName.textContent = order.customerName;
    confirmDeliveryDate.textContent = formatReadableDate(order.deliveryDate);
    confirmTotal.textContent = formatINR(order.total);

    confirmationModal.classList.add('open');
    confirmationModal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('no-scroll');
    setTimeout(() => continueShoppingBtn.focus(), 100);
  }

  function closeConfirmationModal() {
    confirmationModal.classList.remove('open');
    confirmationModal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('no-scroll');
  }

  function showCheckoutError(message) {
    if (!message) {
      checkoutError.classList.add('hidden');
      checkoutError.textContent = '';
      return;
    }
    checkoutError.textContent = message;
    checkoutError.classList.remove('hidden');
  }

  // -------------------- Checkout Submit --------------------

  async function handleCheckoutSubmit(event) {
    event.preventDefault();
    showCheckoutError('');

    if (cart.length === 0) {
      showCheckoutError('Your cart is empty.');
      return;
    }

    const name = customerNameInput.value.trim();
    const phone = customerPhoneInput.value.trim();
    const address = customerAddressInput.value.trim();
    const deliveryDate = deliveryDateInput.value;
    const note = cakeNoteInput.value.trim();

    if (name.length < 2) {
      showCheckoutError('Please enter your full name.');
      customerNameInput.focus();
      return;
    }
    if (phone.replace(/\D/g, '').length < 10) {
      showCheckoutError('Please enter a valid 10-digit phone number.');
      customerPhoneInput.focus();
      return;
    }
    if (address.length < 8) {
      showCheckoutError('Please enter your complete delivery address.');
      customerAddressInput.focus();
      return;
    }
    if (!deliveryDate) {
      showCheckoutError('Please select a delivery date.');
      deliveryDateInput.focus();
      return;
    }

    const originalLabel = placeOrderBtn.textContent;
    placeOrderBtn.disabled = true;
    placeOrderBtn.textContent = 'Placing Order...';

    try {
      const response = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          phone,
          address,
          deliveryDate,
          note,
          items: cart.map((item) => ({
            cakeId: item.cakeId,
            weight: item.weight,
            quantity: item.quantity,
          })),
        }),
      });

      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || 'Could not place your order.');
      }

      cart = [];
      saveCart();
      renderCart();
      checkoutForm.reset();
      setDefaultDeliveryDate();
      closeCartDrawer();
      openConfirmationModal(payload.order);
    } catch (err) {
      showCheckoutError(err.message || 'Network error. Please try again.');
    } finally {
      placeOrderBtn.disabled = false;
      placeOrderBtn.textContent = originalLabel;
    }
  }

  // -------------------- Event Listeners --------------------

  // Category filter pills
  categoryButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedCategory = btn.dataset.category;
      updateCategoryButtons();
      renderCakes();
    });
  });

  // Eggless toggle
  egglessToggle.addEventListener('change', () => {
    setEgglessFilter(egglessToggle.checked);
    renderCakes();
  });

  // Hero "Shop Eggless Cakes" shortcut
  heroEgglessBtn.addEventListener('click', () => {
    selectedCategory = 'All';
    updateCategoryButtons();
    setEgglessFilter(true);
    renderCakes();
    document.getElementById('menu').scrollIntoView({ behavior: 'smooth' });
  });

  // Delegated click handler on Cake Grid (weight select & add to cart)
  cakeGrid.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-action]');
    if (!btn || btn.disabled) return;

    const { action, cakeId, weight } = btn.dataset;
    if (action === 'weight' && cakeId && weight) {
      selectedWeights.set(cakeId, weight);
      const cake = cakes.find((c) => c.id === cakeId);
      if (!cake) return;

      const card = btn.closest('[data-cake-card]');
      if (card) {
        card.querySelectorAll('.weight-btn').forEach((wb) => {
          const active = wb.dataset.weight === weight;
          wb.classList.toggle('active', active);
          wb.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        const priceEl = card.querySelector(`[data-price-for="${cakeId}"]`);
        const weightLabelEl = card.querySelector(`[data-weight-label-for="${cakeId}"]`);
        if (priceEl) {
          priceEl.textContent = formatINR(getPriceForWeight(cake.price, weight));
          priceEl.classList.add('updated');
          setTimeout(() => priceEl.classList.remove('updated'), 220);
        }
        if (weightLabelEl) {
          weightLabelEl.textContent = weight;
        }
      }
    }

    if (action === 'add' && cakeId) {
      addToCart(cakeId);
    }
  });

  // Cart drawer buttons
  headerCartBtn.addEventListener('click', openCartDrawer);
  mobileCartBtn.addEventListener('click', openCartDrawer);
  closeCartBtn.addEventListener('click', closeCartDrawer);
  cartBackdrop.addEventListener('click', closeCartDrawer);
  browseFromEmptyBtn.addEventListener('click', () => {
    closeCartDrawer();
    document.getElementById('menu').scrollIntoView({ behavior: 'smooth' });
  });

  // Mobile bottom navigation
  mobileMenuBtn.addEventListener('click', () => {
    document.getElementById('menu').scrollIntoView({ behavior: 'smooth' });
    mobileMenuBtn.classList.add('active');
  });

  mobileEgglessBtn.addEventListener('click', () => {
    setEgglessFilter(!egglessOnly);
    renderCakes();
    document.getElementById('menu').scrollIntoView({ behavior: 'smooth' });
    showToast(egglessOnly ? 'Showing Eggless cakes only' : 'Showing all cakes');
  });

  // Delegated cart item quantity & remove controls
  cartItemsList.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-cart-action]');
    if (!btn) return;
    const { cartAction, key } = btn.dataset;
    if (cartAction === 'inc') updateItemQuantity(key, 1);
    if (cartAction === 'dec') updateItemQuantity(key, -1);
    if (cartAction === 'remove') removeItem(key);
  });

  checkoutForm.addEventListener('submit', handleCheckoutSubmit);

  // Confirmation modal actions
  continueShoppingBtn.addEventListener('click', closeConfirmationModal);
  confirmationModal.addEventListener('click', (event) => {
    if (event.target === confirmationModal) closeConfirmationModal();
  });

  copyOrderIdBtn.addEventListener('click', async () => {
    const idText = confirmOrderId.textContent.trim();
    try {
      await navigator.clipboard.writeText(idText);
      showToast(`Copied ${idText}`, 'success');
    } catch {
      showToast(`Order ID: ${idText}`);
    }
  });

  // Keyboard Escape + Focus Trap for Cart Drawer & Confirmation Modal
  document.addEventListener('keydown', (event) => {
    const activeModal = confirmationModal.classList.contains('open')
      ? confirmationModal
      : cartDrawer.classList.contains('open')
      ? cartDrawer
      : null;

    if (!activeModal) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      if (activeModal === confirmationModal) closeConfirmationModal();
      else closeCartDrawer();
      return;
    }

    if (event.key === 'Tab') {
      const focusable = getFocusableElements(activeModal);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  });

  // -------------------- Init --------------------
  setDefaultDeliveryDate();
  renderCart();
  fetchCakes();
})();
