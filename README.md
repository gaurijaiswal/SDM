# CakeCrate — Artisanal Cake Bakery E-Commerce App

A simple, mobile-friendly e-commerce cake bakery website built with **HTML, CSS, JavaScript**, and a **Node.js (Express)** backend storing data in a local `data.json` file.

## Folder Structure

```text
CakeCrate/
├── public/
│   ├── index.html   # Customer storefront (SEO-ready + Bakery JSON-LD)
│   ├── admin.html   # Password-protected Admin Dashboard
│   ├── style.css    # Warm cream theme, responsive grid, CSS animations
│   ├── script.js    # Storefront filtering, live weights, cart, checkout
│   └── admin.js     # Manage cakes & view/update live orders
├── server.js        # Express backend & JSON file storage
├── data.json        # Auto-persisted cakes (8 pre-filled) & orders
├── package.json
└── README.md
```

## Key Features

- **Customer Storefront (`/`)**
  - Warm cream (`#FFFDF9`), espresso brown (`#2C1810`), and rose-pink (`#D94E67`) palette.
  - Responsive cake grid: 1 column on mobile, 2 on tablets, 3 on desktop, 4 on wide screens.
  - Fixed mobile bottom navigation bar (**Menu**, **Eggless**, **Cart**).
  - Category filter pills (`All`, `Signature Cakes`, `Bento Cakes`, `Cupcakes`) and **Eggless Only** switch.
  - Live weight selector (`0.5 kg`, `1 kg`, `2 kg`) with synchronized backend price calculation.
  - Slide-out cart drawer with `+` / `-` quantity controls, total calculation, and checkout form.
  - Animated Order Confirmation modal displaying the generated Order ID (new orders start at `CAKE-101`).
  - Full SEO metadata (meta description, keywords, Open Graph, Twitter Card, Bakery JSON-LD schema) and keyboard-accessible focus management.

- **Admin Dashboard (`/admin.html`)**
  - Default password: **`admin123`** (set `ADMIN_PASSWORD` environment variable in production).
  - Add new cakes with live thumbnail preview, edit prices inline, toggle In Stock / Out of Stock, or delete cakes.
  - Live Orders Table (auto-refreshes every 30s) with status filters and one-click **Mark Delivered**.

## Weight Pricing Formula

The `price` field saved in `data.json` represents the **0.5 kg** base price in ₹. Both frontend and backend compute larger sizes identically:
- `0.5 kg` → `1×` base price
- `1 kg` → `1.85×` base price (rounded to nearest ₹10)
- `2 kg` → `3.5×` base price (rounded to nearest ₹10)

## Run Locally

Requires **Node.js 18+**.

```bash
npm install
npm start
```

Open in your browser:
- **Storefront:** http://localhost:3000
- **Admin Dashboard:** http://localhost:3000/admin.html (password: `admin123`)

> A sample order (`CAKE-100`) is pre-loaded in `data.json` so the admin Orders Table can be previewed immediately. The first new order placed from the storefront receives **`CAKE-101`**.

## API Routes

| Method | Route | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Health check for hosting platforms |
| `GET` | `/api/cakes` | Public | List all cakes (supports `?category=`, `?eggless=true`) |
| `POST` | `/api/orders` | Public | Place a customer order (returns `orderId` like `CAKE-101`) |
| `POST` | `/api/admin/login` | Public | Sign in and receive a Bearer session token |
| `POST` | `/api/admin/logout` | Public | Sign out and clear session token |
| `POST` | `/api/cakes` | Admin | Add a new cake |
| `PUT` | `/api/cakes/:id` | Admin | Edit cake price, availability, or details |
| `DELETE` | `/api/cakes/:id` | Admin | Delete a cake |
| `GET` | `/api/orders` | Admin | View all placed orders |
| `PUT` | `/api/orders/:id` | Admin | Update order status (e.g., `Delivered`) |

Protected admin routes expect `Authorization: Bearer <token>` returned by `POST /api/admin/login`.

## Deploy on Render

1. Push this project folder to a GitHub repository.
2. Go to [Render](https://render.com) → **New** → **Web Service**, and connect your repository.
3. Configure the service:
   - **Environment:** `Node`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
4. *(Recommended)* Under **Environment Variables**, add:
   - `ADMIN_PASSWORD` → choose a strong password for `/admin.html`
5. Click **Create Web Service**. Render automatically provides `PORT`, and `server.js` binds to `process.env.PORT`.

> **Note about `data.json` on free hosting:** Render's free tier uses an ephemeral filesystem, meaning changes written to `data.json` reset whenever the container restarts or redeploys. For permanent persistence in production, attach a Render Persistent Disk or swap the `readData()`/`writeData()` helpers in `server.js` for a database (e.g. MongoDB or PostgreSQL).

> **Static hosting note (GitHub Pages / Vercel):** Because `CakeCrate` uses an Express backend and JSON file storage, deploy it as a **Node.js Web Service** (like Render or Railway) so all `/api/*` routes and admin features work together on one server.
