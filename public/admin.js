'use strict';

(function () {
  const TOKEN_KEY = 'cakecrate_admin_token';
  const ORDER_STATUSES = ['Pending', 'Preparing', 'Out for Delivery', 'Delivered', 'Cancelled'];
  const FALLBACK_IMG =
    'data:image/svg+xml;charset=UTF-8,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 90">
        <rect width="120" height="90" fill="#FBF3EE"/>
        <text x="60" y="49" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#6B4C3E">Cake</text>
      </svg>`
    );

  // State
  let token = sessionStorage.getItem(TOKEN_KEY) || '';
  let cakes = [];
  let orders = [];
  let orderFilter = 'All';
  let refreshTimer = null;

  // DOM Elements
  const loginScreen = document.getElementById('loginScreen');
  const dashboardScreen = document.getElementById('dashboardScreen');
  const logoutBtn = document.getElementById('logoutBtn');
  const loginForm = document.getElementById('loginForm');
  const adminPasswordInput = document.getElementById('adminPassword');
  const loginError = document.getElementById('loginError');
  const loginSubmitBtn = document.getElementById('loginSubmitBtn');

  const refreshAllBtn = document.getElementById('refreshAllBtn');
  const kpiTotalCakes = document.getElementById('kpiTotalCakes');
  const kpiInStock = document.getElementById('kpiInStock');
  const kpiPendingOrders = document.getElementById('kpiPendingOrders');
  const kpiRevenue = document.getElementById('kpiRevenue');

  const tabOrders = document.getElementById('tabOrders');
  const tabCakes = document.getElementById('tabCakes');
  const ordersPanel = document.getElementById('ordersPanel');
  const cakesPanel = document.getElementById('cakesPanel');

  const orderFilterButtons = document.querySelectorAll('[data-order-filter]');
  const ordersTableBody = document.getElementById('ordersTableBody');
  const cakesTableBody = document.getElementById('cakesTableBody');

  const addCakeForm = document.getElementById('addCakeForm');
  const cakeNameInput = document.getElementById('cakeName');
  const cakeCategoryInput = document.getElementById('cakeCategory');
  const cakePriceInput = document.getElementById('cakePrice');
  const cakeImageInput = document.getElementById('cakeImage');
  const newCakePreview = document.getElementById('newCakePreview');
  const cakeDescriptionInput = document.getElementById('cakeDescription');
  const cakeEgglessInput = document.getElementById('cakeEggless');
  const cakeAvailableInput = document.getElementById('cakeAvailable');
  const addCakeError = document.getElementById('addCakeError');
  const addCakeSubmitBtn = document.getElementById('addCakeSubmitBtn');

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
    return FALLBACK_IMG;
  }

  function formatINR(amount) {
    return '₹' + Number(amount || 0).toLocaleString('en-IN');
  }

  function statusClass(status) {
    return `status-${String(status || 'Pending').toLowerCase().replace(/\s+/g, '-')}`;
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

  function showError(el, message) {
    if (!message) {
      el.classList.add('hidden');
      el.textContent = '';
      return;
    }
    el.textContent = message;
    el.classList.remove('hidden');
  }

  async function apiFetch(url, options = {}) {
    const headers = {
      ...(options.headers || {}),
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    if (options.body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }

    const res = await fetch(url, { ...options, headers });
    const data = await res.json().catch(() => ({}));

    if (res.status === 401 && url !== '/api/admin/login') {
      handleForceLogout('Session expired. Please sign in again.');
      throw new Error('Session expired.');
    }

    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  // -------------------- Auth & View Switching --------------------

  function showLoginView() {
    loginScreen.classList.remove('hidden');
    dashboardScreen.classList.add('hidden');
    logoutBtn.classList.add('hidden');
    if (refreshTimer) {
      clearInterval(refreshTimer);
      refreshTimer = null;
    }
  }

  function showDashboardView() {
    loginScreen.classList.add('hidden');
    dashboardScreen.classList.remove('hidden');
    logoutBtn.classList.remove('hidden');

    if (refreshTimer) clearInterval(refreshTimer);
    refreshTimer = setInterval(() => {
      if (token) loadAllData(true);
    }, 30000);
  }

  function handleForceLogout(message) {
    token = '';
    sessionStorage.removeItem(TOKEN_KEY);
    showLoginView();
    if (message) showError(loginError, message);
  }

  async function verifyExistingSession() {
    if (!token) {
      showLoginView();
      return;
    }
    try {
      await apiFetch('/api/admin/verify');
      showDashboardView();
      await loadAllData();
    } catch {
      showLoginView();
    }
  }

  function switchTab(tabName) {
    const showOrders = tabName === 'orders';
    tabOrders.classList.toggle('active', showOrders);
    tabOrders.setAttribute('aria-selected', showOrders ? 'true' : 'false');
    tabCakes.classList.toggle('active', !showOrders);
    tabCakes.setAttribute('aria-selected', !showOrders ? 'true' : 'false');
    ordersPanel.classList.toggle('hidden', !showOrders);
    cakesPanel.classList.toggle('hidden', showOrders);
  }

  // -------------------- Data Loading & Rendering --------------------

  async function loadAllData(silent = false) {
    try {
      const [cakesData, ordersData] = await Promise.all([
        apiFetch('/api/cakes'),
        apiFetch('/api/orders'),
      ]);
      cakes = Array.isArray(cakesData) ? cakesData : [];
      orders = Array.isArray(ordersData) ? ordersData : [];
      updateKPIs();
      renderOrders();
      renderCakes();
      if (!silent) showToast('Dashboard refreshed');
    } catch (err) {
      if (!silent && err.message !== 'Session expired.') {
        showToast(err.message || 'Could not load dashboard data.', 'error');
      }
    }
  }

  function updateKPIs() {
    const inStockCount = cakes.filter((c) => c.available !== false).length;
    const pendingCount = orders.filter((o) => o.status !== 'Delivered' && o.status !== 'Cancelled').length;
    const totalRevenue = orders
      .filter((o) => o.status !== 'Cancelled')
      .reduce((sum, o) => sum + Number(o.total || 0), 0);

    kpiTotalCakes.textContent = String(cakes.length);
    kpiInStock.textContent = String(inStockCount);
    kpiPendingOrders.textContent = String(pendingCount);
    kpiRevenue.textContent = formatINR(totalRevenue);
  }

  function renderOrders() {
    const filtered = orders.filter((order) => {
      if (orderFilter === 'All') return true;
      if (orderFilter === 'Pending') return order.status !== 'Delivered' && order.status !== 'Cancelled';
      return order.status === orderFilter;
    });

    if (filtered.length === 0) {
      ordersTableBody.innerHTML = `
        <tr>
          <td colspan="7" style="text-align:center; padding: 32px; color: #6B4C3E;">
            No orders found in this view.
          </td>
        </tr>
      `;
      return;
    }

    ordersTableBody.innerHTML = filtered
      .map((order) => {
        const itemsHtml = (order.items || [])
          .map(
            (item) =>
              `<li>${escapeHtml(item.name)} (${escapeHtml(item.weight)}) &times; ${Number(item.quantity)}</li>`
          )
          .join('');

        const statusOptions = ORDER_STATUSES.map(
          (status) =>
            `<option value="${escapeHtml(status)}" ${order.status === status ? 'selected' : ''}>${escapeHtml(status)}</option>`
        ).join('');

        const isDelivered = order.status === 'Delivered';

        return `
          <tr>
            <td>
              <strong>${escapeHtml(order.orderId)}</strong>
              <div style="font-size:0.75rem; color:#6B4C3E;">
                ${escapeHtml(new Date(order.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}
              </div>
            </td>
            <td>
              <strong>${escapeHtml(order.customerName)}</strong>
              <div style="font-size:0.82rem; color:#6B4C3E;">${escapeHtml(order.phone)}</div>
            </td>
            <td style="max-width:220px;">
              <div>${escapeHtml(order.address)}</div>
              <div style="font-size:0.78rem; color:#6B4C3E; margin-top:3px;">
                <strong>Deliver:</strong> ${escapeHtml(order.deliveryDate)}
              </div>
              ${order.note ? `<div style="font-size:0.78rem; color:#A83049; margin-top:3px;"><strong>Note:</strong> ${escapeHtml(order.note)}</div>` : ''}
            </td>
            <td>
              <ul class="order-items-list">${itemsHtml}</ul>
            </td>
            <td><strong>${formatINR(order.total)}</strong></td>
            <td>
              <span class="status-pill ${statusClass(order.status)}">${escapeHtml(order.status)}</span>
            </td>
            <td>
              <div class="admin-actions-cell">
                ${
                  !isDelivered
                    ? `<button type="button" class="btn btn-success btn-sm" data-order-action="deliver" data-order-id="${escapeHtml(order.orderId)}">Mark Delivered</button>`
                    : ''
                }
                <select class="order-status-select" aria-label="Change status for ${escapeHtml(order.orderId)}" data-order-status="${escapeHtml(order.orderId)}">
                  ${statusOptions}
                </select>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  function renderCakes() {
    if (cakes.length === 0) {
      cakesTableBody.innerHTML = `
        <tr>
          <td colspan="7" style="text-align:center; padding: 32px; color: #6B4C3E;">
            No cakes in the menu yet. Use the form above to add one.
          </td>
        </tr>
      `;
      return;
    }

    cakesTableBody.innerHTML = cakes
      .map((cake) => {
        const isAvailable = cake.available !== false;
        return `
          <tr>
            <td>
              <img class="cake-thumb" src="${escapeHtml(safeImageSrc(cake.image))}" alt="${escapeHtml(cake.name)}" width="56" height="44" data-fallback-img="true">
            </td>
            <td style="max-width:220px;">
              <strong>${escapeHtml(cake.name)}</strong>
              <div style="font-size:0.78rem; color:#6B4C3E;">${escapeHtml(cake.description || '')}</div>
            </td>
            <td>${escapeHtml(cake.category)}</td>
            <td>
              <span class="diet-badge ${cake.eggless ? 'eggless' : 'egg'}">
                <span class="diet-dot" aria-hidden="true"></span>
                ${cake.eggless ? 'Eggless' : 'Egg'}
              </span>
            </td>
            <td>
              <div class="inline-price-group">
                <input
                  type="number"
                  class="inline-price-input"
                  min="1"
                  step="1"
                  value="${Number(cake.price)}"
                  data-price-input="${escapeHtml(cake.id)}"
                  aria-label="Price for ${escapeHtml(cake.name)}"
                >
                <button
                  type="button"
                  class="btn btn-secondary btn-sm"
                  data-cake-action="save-price"
                  data-cake-id="${escapeHtml(cake.id)}"
                >Save</button>
              </div>
            </td>
            <td>
              <button
                type="button"
                class="btn btn-sm ${isAvailable ? 'btn-success' : 'btn-secondary'}"
                data-cake-action="toggle-stock"
                data-cake-id="${escapeHtml(cake.id)}"
                data-next-available="${isAvailable ? 'false' : 'true'}"
              >${isAvailable ? 'In Stock' : 'Out of Stock'}</button>
            </td>
            <td>
              <button
                type="button"
                class="btn btn-danger btn-sm"
                data-cake-action="delete"
                data-cake-id="${escapeHtml(cake.id)}"
                data-cake-name="${escapeHtml(cake.name)}"
              >Delete</button>
            </td>
          </tr>
        `;
      })
      .join('');

    cakesTableBody.querySelectorAll('img[data-fallback-img="true"]').forEach((img) => {
      img.addEventListener(
        'error',
        () => {
          if (img.src !== FALLBACK_IMG) img.src = FALLBACK_IMG;
        },
        { once: true }
      );
    });
  }

  // -------------------- Event Handlers --------------------

  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    showError(loginError, '');

    const password = adminPasswordInput.value;
    if (!password) {
      showError(loginError, 'Please enter the admin password.');
      adminPasswordInput.focus();
      return;
    }

    loginSubmitBtn.disabled = true;
    loginSubmitBtn.textContent = 'Signing in...';

    try {
      const data = await apiFetch('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ password }),
      });
      token = data.token;
      sessionStorage.setItem(TOKEN_KEY, token);
      adminPasswordInput.value = '';
      showDashboardView();
      await loadAllData(true);
      showToast('Welcome back to CakeCrate Admin!', 'success');
    } catch (err) {
      showError(loginError, err.message || 'Sign in failed.');
      adminPasswordInput.focus();
    } finally {
      loginSubmitBtn.disabled = false;
      loginSubmitBtn.textContent = 'Unlock Dashboard';
    }
  });

  logoutBtn.addEventListener('click', async () => {
    try {
      await fetch('/api/admin/logout', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
    } catch {
      // Ignore network errors on logout
    }
    handleForceLogout('');
    showToast('Signed out');
  });

  refreshAllBtn.addEventListener('click', () => loadAllData(false));

  tabOrders.addEventListener('click', () => switchTab('orders'));
  tabCakes.addEventListener('click', () => switchTab('cakes'));

  orderFilterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      orderFilter = btn.dataset.orderFilter;
      orderFilterButtons.forEach((b) => b.classList.toggle('active', b === btn));
      renderOrders();
    });
  });

  // Update order status (Mark Delivered button)
  ordersTableBody.addEventListener('click', async (event) => {
    const btn = event.target.closest('button[data-order-action="deliver"]');
    if (!btn) return;
    const orderId = btn.dataset.orderId;
    btn.disabled = true;
    try {
      const updated = await apiFetch(`/api/orders/${encodeURIComponent(orderId)}`, {
        method: 'PUT',
        body: JSON.stringify({ status: 'Delivered' }),
      });
      const idx = orders.findIndex((o) => o.orderId === orderId);
      if (idx !== -1) orders[idx] = updated;
      updateKPIs();
      renderOrders();
      showToast(`Order ${orderId} marked as Delivered`, 'success');
    } catch (err) {
      showToast(err.message || 'Could not update order.', 'error');
      btn.disabled = false;
    }
  });

  // Update order status (dropdown)
  ordersTableBody.addEventListener('change', async (event) => {
    const select = event.target.closest('select[data-order-status]');
    if (!select) return;
    const orderId = select.dataset.orderStatus;
    const status = select.value;
    try {
      const updated = await apiFetch(`/api/orders/${encodeURIComponent(orderId)}`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      });
      const idx = orders.findIndex((o) => o.orderId === orderId);
      if (idx !== -1) orders[idx] = updated;
      updateKPIs();
      renderOrders();
      showToast(`Order ${orderId} set to ${status}`, 'success');
    } catch (err) {
      showToast(err.message || 'Could not update status.', 'error');
      renderOrders();
    }
  });

  // Live thumbnail preview on Add Cake image URL input
  cakeImageInput.addEventListener('input', () => {
    const url = cakeImageInput.value.trim();
    if (url.startsWith('https://') || url.startsWith('http://') || url.startsWith('/')) {
      newCakePreview.src = url;
    } else {
      newCakePreview.src = FALLBACK_IMG;
    }
  });

  newCakePreview.addEventListener('error', () => {
    if (newCakePreview.src !== FALLBACK_IMG) {
      newCakePreview.src = FALLBACK_IMG;
    }
  });

  // Add new cake
  addCakeForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    showError(addCakeError, '');

    const name = cakeNameInput.value.trim();
    const category = cakeCategoryInput.value;
    const price = Number(cakePriceInput.value);
    const image = cakeImageInput.value.trim();
    const description = cakeDescriptionInput.value.trim();
    const eggless = cakeEgglessInput.checked;
    const available = cakeAvailableInput.checked;

    if (name.length < 2) {
      showError(addCakeError, 'Please enter a valid cake name.');
      cakeNameInput.focus();
      return;
    }
    if (!Number.isFinite(price) || price <= 0) {
      showError(addCakeError, 'Please enter a valid price in ₹.');
      cakePriceInput.focus();
      return;
    }
    if (!image) {
      showError(addCakeError, 'Please provide a cake image URL.');
      cakeImageInput.focus();
      return;
    }

    addCakeSubmitBtn.disabled = true;
    addCakeSubmitBtn.textContent = 'Adding Cake...';

    try {
      const created = await apiFetch('/api/cakes', {
        method: 'POST',
        body: JSON.stringify({ name, category, price, image, description, eggless, available }),
      });
      cakes.push(created);
      addCakeForm.reset();
      cakeEgglessInput.checked = true;
      cakeAvailableInput.checked = true;
      newCakePreview.src = FALLBACK_IMG;
      updateKPIs();
      renderCakes();
      showToast(`Added "${created.name}" to the menu`, 'success');
    } catch (err) {
      showError(addCakeError, err.message || 'Could not add cake.');
    } finally {
      addCakeSubmitBtn.disabled = false;
      addCakeSubmitBtn.textContent = 'Add Cake to Menu';
    }
  });

  // Cake table actions (save price, toggle availability, delete)
  cakesTableBody.addEventListener('click', async (event) => {
    const btn = event.target.closest('button[data-cake-action]');
    if (!btn) return;

    const { cakeAction, cakeId, cakeName, nextAvailable } = btn.dataset;

    if (cakeAction === 'save-price') {
      const input = cakesTableBody.querySelector(`input[data-price-input="${cakeId}"]`);
      const price = Number(input ? input.value : 0);
      if (!Number.isFinite(price) || price <= 0) {
        showToast('Enter a valid price above ₹0.', 'error');
        return;
      }
      btn.disabled = true;
      try {
        const updated = await apiFetch(`/api/cakes/${encodeURIComponent(cakeId)}`, {
          method: 'PUT',
          body: JSON.stringify({ price }),
        });
        const idx = cakes.findIndex((c) => c.id === cakeId);
        if (idx !== -1) cakes[idx] = updated;
        renderCakes();
        showToast(`Updated price to ${formatINR(updated.price)}`, 'success');
      } catch (err) {
        showToast(err.message || 'Failed to update price.', 'error');
        btn.disabled = false;
      }
    }

    if (cakeAction === 'toggle-stock') {
      const available = nextAvailable === 'true';
      btn.disabled = true;
      try {
        const updated = await apiFetch(`/api/cakes/${encodeURIComponent(cakeId)}`, {
          method: 'PUT',
          body: JSON.stringify({ available }),
        });
        const idx = cakes.findIndex((c) => c.id === cakeId);
        if (idx !== -1) cakes[idx] = updated;
        updateKPIs();
        renderCakes();
        showToast(`${updated.name} marked ${available ? 'In Stock' : 'Out of Stock'}`, 'success');
      } catch (err) {
        showToast(err.message || 'Failed to update stock.', 'error');
        btn.disabled = false;
      }
    }

    if (cakeAction === 'delete') {
      const confirmed = window.confirm(`Delete "${cakeName}" from the menu? This cannot be undone.`);
      if (!confirmed) return;
      btn.disabled = true;
      try {
        await apiFetch(`/api/cakes/${encodeURIComponent(cakeId)}`, { method: 'DELETE' });
        cakes = cakes.filter((c) => c.id !== cakeId);
        updateKPIs();
        renderCakes();
        showToast(`Deleted "${cakeName}"`, 'success');
      } catch (err) {
        showToast(err.message || 'Failed to delete cake.', 'error');
        btn.disabled = false;
      }
    }
  });

  // Init
  verifyExistingSession();
})();
