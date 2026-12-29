'use strict';

const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const DATA_FILE = path.join(__dirname, 'data.json');
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

const ALLOWED_CATEGORIES = new Set(['Signature Cakes', 'Bento Cakes', 'Cupcakes']);
const ALLOWED_WEIGHTS = {
  '0.5 kg': 1,
  '1 kg': 1.85,
  '2 kg': 3.5,
};
const ALLOWED_ORDER_STATUSES = new Set([
  'Pending',
  'Preparing',
  'Out for Delivery',
  'Delivered',
  'Cancelled',
]);

// Active admin sessions stored in memory: token -> expiresAt timestamp
const adminSessions = new Map();

const SEED_DATA = {
  nextOrderNumber: 101,
  cakes: [
    {
      id: 'cake-1',
      name: 'Belgian Chocolate Truffle',
      category: 'Signature Cakes',
      price: 590,
      eggless: true,
      available: true,
      description: 'Rich 70% dark chocolate sponge layered with silky Belgian ganache and cocoa dust.',
      image: 'https://images.unsplash.com/photo-1606313564200-e75d5e30476c?auto=format&fit=crop&w=800&q=80',
    },
    {
      id: 'cake-2',
      name: 'Classic Red Velvet Berry',
      category: 'Signature Cakes',
      price: 640,
      eggless: false,
      available: true,
      description: 'Velvety cocoa-hinted sponge finished with tangy cream cheese frosting and fresh berries.',
      image: 'https://images.unsplash.com/photo-1687877858381-e98c32796861?auto=format&fit=crop&w=800&q=80',
    },
    {
      id: 'cake-3',
      name: 'Blueberry Baked Cheesecake',
      category: 'Signature Cakes',
      price: 690,
      eggless: true,
      available: true,
      description: 'Creamy slow-baked cheesecake on a buttery biscuit crust topped with wild blueberry compote.',
      image: 'https://images.unsplash.com/photo-1567327613485-fbc7bf196198?auto=format&fit=crop&w=800&q=80',
    },
    {
      id: 'cake-4',
      name: 'Strawberry Shortcake Bento',
      category: 'Bento Cakes',
      price: 390,
      eggless: true,
      available: true,
      description: 'Petite celebration cake layered with Chantilly cream and juicy seasonal strawberries.',
      image: 'https://images.unsplash.com/photo-1647188842142-ab7fb7178eb8?auto=format&fit=crop&w=800&q=80',
    },
    {
      id: 'cake-5',
      name: 'Dark Fudge Celebration Bento',
      category: 'Bento Cakes',
      price: 420,
      eggless: false,
      available: true,
      description: 'Glossy espresso-kissed chocolate fudge bento made for cozy two-person celebrations.',
      image: 'https://images.unsplash.com/photo-1605807646983-377bc5a76493?auto=format&fit=crop&w=800&q=80',
    },
    {
      id: 'cake-6',
      name: 'Vanilla Bean Confetti Bento',
      category: 'Bento Cakes',
      price: 360,
      eggless: true,
      available: true,
      description: 'Soft Madagascar vanilla sponge swirled with pastel buttercream and rainbow sprinkles.',
      image: 'https://images.unsplash.com/photo-1587668178277-295251f900ce?auto=format&fit=crop&w=800&q=80',
    },
    {
      id: 'cake-7',
      name: 'Assorted Frosting Cupcakes',
      category: 'Cupcakes',
      price: 340,
      eggless: true,
      available: true,
      description: 'Freshly piped box of vanilla, rose, and berry cupcakes topped with light whipped frosting.',
      image: 'https://images.unsplash.com/photo-1563729784474-d77dbb933a9e?auto=format&fit=crop&w=800&q=80',
    },
    {
      id: 'cake-8',
      name: 'Choco Swirl Bakery Cupcakes',
      category: 'Cupcakes',
      price: 380,
      eggless: false,
      available: true,
      description: 'Moist cocoa cupcakes crowned with whipped ganache swirls and delicate chocolate curls.',
      image: 'https://images.unsplash.com/photo-1495147466023-ac5c588e2e94?auto=format&fit=crop&w=800&q=80',
    },
  ],
  orders: [],
};

// -------------------- Helpers --------------------

function calculateWeightPrice(basePrice, weight) {
  const multiplier = ALLOWED_WEIGHTS[weight];
  if (!multiplier) return null;
  if (weight === '0.5 kg') return Math.round(Number(basePrice));
  return Math.round((Number(basePrice) * multiplier) / 10) * 10;
}

function isValidImageUrl(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function ensureDataFile() {
  if (!fs.existsSync(DATA_FILE)) {
    writeData(SEED_DATA);
  }
}

function readData() {
  ensureDataFile();
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.cakes)) parsed.cakes = [];
    if (!Array.isArray(parsed.orders)) parsed.orders = [];
    if (typeof parsed.nextOrderNumber !== 'number' || !Number.isFinite(parsed.nextOrderNumber)) {
      parsed.nextOrderNumber = 101;
    }
    return parsed;
  } catch (err) {
    console.error('Failed to read data.json, re-initializing with defaults:', err.message);
    writeData(SEED_DATA);
    return JSON.parse(JSON.stringify(SEED_DATA));
  }
}

function writeData(data) {
  const json = JSON.stringify(data, null, 2);
  const tempFile = `${DATA_FILE}.tmp`;
  try {
    fs.writeFileSync(tempFile, json, 'utf8');
    fs.renameSync(tempFile, DATA_FILE);
  } catch {
    fs.writeFileSync(DATA_FILE, json, 'utf8');
    try {
      if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
    } catch {
      // Ignore cleanup error
    }
  }
}

function safePasswordMatch(inputPassword, expectedPassword) {
  if (typeof inputPassword !== 'string') return false;
  const inputHash = crypto.createHash('sha256').update(inputPassword).digest();
  const expectedHash = crypto.createHash('sha256').update(expectedPassword).digest();
  return crypto.timingSafeEqual(inputHash, expectedHash);
}

function cleanupExpiredSessions() {
  const now = Date.now();
  for (const [token, expiresAt] of adminSessions.entries()) {
    if (expiresAt <= now) {
      adminSessions.delete(token);
    }
  }
}

function extractToken(req) {
  const auth = req.headers.authorization || '';
  if (auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  return '';
}

function requireAdmin(req, res, next) {
  cleanupExpiredSessions();
  const token = extractToken(req);
  if (!token || !adminSessions.has(token)) {
    return res.status(401).json({ error: 'Admin authentication required. Please log in.' });
  }
  // Refresh TTL on active use
  adminSessions.set(token, Date.now() + SESSION_TTL_MS);
  next();
}

function normalizePhone(phone) {
  return String(phone || '').replace(/[^\d+]/g, '').trim();
}

// -------------------- Middleware --------------------

app.use(express.json({ limit: '1mb' }));

// Lightweight security headers + optional CORS support for decoupled hosting
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  next();
});

// Serve static frontend files from /public
app.use(express.static(path.join(__dirname, 'public')));

// -------------------- Public Routes --------------------

app.get('/api/health', (req, res) => {
  const data = readData();
  res.json({
    status: 'ok',
    service: 'CakeCrate',
    cakes: data.cakes.length,
    orders: data.orders.length,
  });
});

// GET /api/cakes — Fetch all cakes (supports optional query filters)
app.get('/api/cakes', (req, res) => {
  const data = readData();
  let cakes = [...data.cakes];

  if (req.query.category && req.query.category !== 'All') {
    cakes = cakes.filter((c) => c.category === req.query.category);
  }
  if (req.query.eggless === 'true') {
    cakes = cakes.filter((c) => Boolean(c.eggless));
  }
  if (req.query.available === 'true') {
    cakes = cakes.filter((c) => c.available !== false);
  }

  res.json(cakes);
});

// POST /api/orders — Place a new customer order
app.post('/api/orders', (req, res) => {
  const body = req.body || {};
  const customerName = String(body.name || body.customerName || '').trim();
  const phone = normalizePhone(body.phone);
  const address = String(body.address || '').trim();
  const deliveryDate = String(body.deliveryDate || '').trim();
  const note = String(body.note || '').trim().slice(0, 200);
  const rawItems = Array.isArray(body.items) ? body.items : [];

  if (customerName.length < 2) {
    return res.status(400).json({ error: 'Please enter your full name.' });
  }
  if (phone.replace(/\D/g, '').length < 10) {
    return res.status(400).json({ error: 'Please enter a valid 10-digit phone number.' });
  }
  if (address.length < 8) {
    return res.status(400).json({ error: 'Please enter a complete delivery address.' });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(deliveryDate)) {
    return res.status(400).json({ error: 'Please choose a valid delivery date.' });
  }
  if (rawItems.length === 0) {
    return res.status(400).json({ error: 'Your cart is empty.' });
  }

  const data = readData();
  const cakeMap = new Map(data.cakes.map((cake) => [cake.id, cake]));
  const verifiedItems = [];
  let total = 0;

  for (const item of rawItems) {
    const cakeId = String(item.cakeId || item.id || '').trim();
    const weight = String(item.weight || '0.5 kg').trim();
    const quantity = Number(item.quantity);

    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 25) {
      return res.status(400).json({ error: 'Item quantity must be between 1 and 25.' });
    }
    if (!ALLOWED_WEIGHTS[weight]) {
      return res.status(400).json({ error: `Invalid cake weight: ${weight}` });
    }

    const cake = cakeMap.get(cakeId);
    if (!cake) {
      return res.status(400).json({ error: 'One of the cakes in your cart is no longer available.' });
    }
    if (cake.available === false) {
      return res.status(400).json({ error: `"${cake.name}" is currently out of stock.` });
    }

    const unitPrice = calculateWeightPrice(cake.price, weight);
    const lineTotal = unitPrice * quantity;
    total += lineTotal;

    verifiedItems.push({
      cakeId: cake.id,
      name: cake.name,
      weight,
      unitPrice,
      quantity,
      lineTotal,
    });
  }

  const highestExisting = data.orders.reduce((max, order) => {
    const match = /^CAKE-(\d+)$/.exec(order.orderId || '');
    return match ? Math.max(max, Number(match[1])) : max;
  }, 100);
  const orderNumber = Math.max(data.nextOrderNumber, highestExisting + 1);
  const orderId = `CAKE-${orderNumber}`;

  const newOrder = {
    orderId,
    customerName,
    phone,
    address,
    deliveryDate,
    note,
    items: verifiedItems,
    total,
    status: 'Pending',
    createdAt: new Date().toISOString(),
  };

  data.orders.unshift(newOrder);
  data.nextOrderNumber = orderNumber + 1;
  writeData(data);

  res.status(201).json({
    message: 'Order placed successfully!',
    orderId: newOrder.orderId,
    order: newOrder,
  });
});

// -------------------- Admin Auth Routes --------------------

app.post('/api/admin/login', (req, res) => {
  const password = String((req.body && req.body.password) || '');
  if (!safePasswordMatch(password, ADMIN_PASSWORD)) {
    return res.status(401).json({ error: 'Incorrect password. Please try again.' });
  }

  cleanupExpiredSessions();
  const token = crypto.randomBytes(24).toString('hex');
  adminSessions.set(token, Date.now() + SESSION_TTL_MS);

  res.json({ token, message: 'Signed in successfully.' });
});

app.post('/api/admin/logout', (req, res) => {
  const token = extractToken(req);
  if (token) adminSessions.delete(token);
  res.json({ message: 'Signed out.' });
});

app.get('/api/admin/verify', requireAdmin, (req, res) => {
  res.json({ authenticated: true });
});

// -------------------- Admin Cake Routes --------------------

// POST /api/cakes — Add a new cake
app.post('/api/cakes', requireAdmin, (req, res) => {
  const body = req.body || {};
  const name = String(body.name || '').trim();
  const category = String(body.category || '').trim();
  const price = Number(body.price);
  const eggless = Boolean(body.eggless);
  const available = body.available !== false;
  const description = String(body.description || '').trim().slice(0, 220);
  const image = String(body.image || '').trim();

  if (name.length < 2) {
    return res.status(400).json({ error: 'Cake name must be at least 2 characters.' });
  }
  if (!ALLOWED_CATEGORIES.has(category)) {
    return res.status(400).json({ error: 'Invalid category selected.' });
  }
  if (!Number.isFinite(price) || price <= 0 || price > 50000) {
    return res.status(400).json({ error: 'Price must be a positive number in ₹.' });
  }
  if (!isValidImageUrl(image)) {
    return res.status(400).json({ error: 'Please provide a valid http(s) image URL.' });
  }

  const data = readData();
  const newCake = {
    id: `cake-${Date.now().toString(36)}`,
    name,
    category,
    price: Math.round(price),
    eggless,
    available,
    description: description || 'Freshly baked in small batches using pure butter and fine ingredients.',
    image,
  };

  data.cakes.push(newCake);
  writeData(data);

  res.status(201).json(newCake);
});

// PUT /api/cakes/:id — Edit cake price, availability, or details
app.put('/api/cakes/:id', requireAdmin, (req, res) => {
  const { id } = req.params;
  const body = req.body || {};
  const data = readData();
  const index = data.cakes.findIndex((cake) => cake.id === id);

  if (index === -1) {
    return res.status(404).json({ error: 'Cake not found.' });
  }

  const cake = { ...data.cakes[index] };

  if (body.name !== undefined) {
    const name = String(body.name).trim();
    if (name.length < 2) {
      return res.status(400).json({ error: 'Cake name must be at least 2 characters.' });
    }
    cake.name = name;
  }

  if (body.category !== undefined) {
    const category = String(body.category).trim();
    if (!ALLOWED_CATEGORIES.has(category)) {
      return res.status(400).json({ error: 'Invalid category selected.' });
    }
    cake.category = category;
  }

  if (body.price !== undefined) {
    const price = Number(body.price);
    if (!Number.isFinite(price) || price <= 0 || price > 50000) {
      return res.status(400).json({ error: 'Price must be a positive number in ₹.' });
    }
    cake.price = Math.round(price);
  }

  if (body.eggless !== undefined) {
    cake.eggless = Boolean(body.eggless);
  }

  if (body.available !== undefined) {
    cake.available = Boolean(body.available);
  }

  if (body.description !== undefined) {
    cake.description = String(body.description).trim().slice(0, 220);
  }

  if (body.image !== undefined) {
    const image = String(body.image).trim();
    if (!isValidImageUrl(image)) {
      return res.status(400).json({ error: 'Please provide a valid http(s) image URL.' });
    }
    cake.image = image;
  }

  data.cakes[index] = cake;
  writeData(data);

  res.json(cake);
});

// DELETE /api/cakes/:id — Delete a cake
app.delete('/api/cakes/:id', requireAdmin, (req, res) => {
  const { id } = req.params;
  const data = readData();
  const initialLength = data.cakes.length;
  data.cakes = data.cakes.filter((cake) => cake.id !== id);

  if (data.cakes.length === initialLength) {
    return res.status(404).json({ error: 'Cake not found.' });
  }

  writeData(data);
  res.json({ message: 'Cake deleted successfully.', id });
});

// -------------------- Admin Order Routes --------------------

// GET /api/orders — View all placed orders
app.get('/api/orders', requireAdmin, (req, res) => {
  const data = readData();
  const orders = [...data.orders].sort((a, b) => {
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
  res.json(orders);
});

// PUT /api/orders/:id — Update order status (e.g. mark as Delivered)
function updateOrderStatus(req, res) {
  const { id } = req.params;
  const status = String((req.body && req.body.status) || '').trim();

  if (!ALLOWED_ORDER_STATUSES.has(status)) {
    return res.status(400).json({ error: 'Invalid order status.' });
  }

  const data = readData();
  const order = data.orders.find((o) => o.orderId === id);
  if (!order) {
    return res.status(404).json({ error: 'Order not found.' });
  }

  order.status = status;
  order.updatedAt = new Date().toISOString();
  writeData(data);

  res.json(order);
}

app.put('/api/orders/:id', requireAdmin, updateOrderStatus);
app.patch('/api/orders/:id', requireAdmin, updateOrderStatus);

// -------------------- Error Handling --------------------

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.use((err, req, res, _next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON request body.' });
  }
  console.error('Unhandled server error:', err);
  res.status(500).json({ error: 'Something went wrong on the server.' });
});

// -------------------- Start Server --------------------

ensureDataFile();
app.listen(PORT, () => {
  console.log(`CakeCrate server running at http://localhost:${PORT}`);
  console.log(`Admin dashboard available at http://localhost:${PORT}/admin.html`);
});
