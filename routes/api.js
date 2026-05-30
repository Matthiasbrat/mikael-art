'use strict';

const express = require('express');
const db = require('../db/database');

const router = express.Router();

// Map a DB product row to a public-safe JSON shape.
function publicProduct(p) {
  return {
    id: p.id,
    type: p.type,
    title: p.title,
    year: p.year,
    medium: p.medium,
    dimensions: p.dimensions,
    description: p.description,
    price: p.price,
    currency: p.currency,
    status: p.status,
    image: p.image ? `/uploads/${p.image}` : null,
    placeholder: p.placeholder,
    forSale: p.price != null && p.status === 'available'
  };
}

// GET /api/products — public listing (never returns hidden items)
router.get('/products', (req, res) => {
  const { type, featured } = req.query;
  const clauses = [`status != 'hidden'`];
  const params = {};
  if (type) { clauses.push('type = @type'); params.type = type; }
  if (featured === '1') clauses.push('featured = 1');
  const rows = db
    .prepare(`SELECT * FROM products WHERE ${clauses.join(' AND ')} ORDER BY sort_order ASC, id ASC`)
    .all(params);
  res.json(rows.map(publicProduct));
});

// GET /api/products/:id — single product
router.get('/products/:id', (req, res) => {
  const p = db.prepare(`SELECT * FROM products WHERE id = ? AND status != 'hidden'`).get(req.params.id);
  if (!p) return res.status(404).json({ error: 'Not found' });
  res.json(publicProduct(p));
});

// GET /api/settings — public site settings
router.get('/settings', (req, res) => {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const out = {};
  for (const r of rows) out[r.key] = r.value;
  res.json(out);
});

// POST /api/orders — place an order from the cart
router.post('/orders', (req, res) => {
  const { items, customer } = req.body || {};
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Your cart is empty.' });
  }
  if (!customer || !customer.name || !customer.email) {
    return res.status(400).json({ error: 'Name and email are required.' });
  }

  // Re-validate every line against the database (never trust client prices).
  const getProduct = db.prepare(`SELECT * FROM products WHERE id = ?`);
  const resolved = [];
  for (const item of items) {
    const product = getProduct.get(item.id);
    if (!product) return res.status(400).json({ error: `An item is no longer available.` });
    if (product.price == null || product.status === 'hidden') {
      return res.status(400).json({ error: `"${product.title}" is not for sale.` });
    }
    if (product.type === 'original' && product.status === 'sold') {
      return res.status(409).json({ error: `"${product.title}" has just been sold.` });
    }
    const quantity = product.type === 'original' ? 1 : Math.max(1, parseInt(item.quantity, 10) || 1);
    resolved.push({ product, quantity });
  }

  const subtotal = resolved.reduce((sum, r) => sum + r.product.price * r.quantity, 0);
  const currency = resolved[0].product.currency || 'EUR';

  const tx = db.transaction(() => {
    const order = db
      .prepare(`INSERT INTO orders (customer_name, customer_email, customer_phone, shipping_address, notes, subtotal, currency, status, payment_method)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'new', 'invoice')`)
      .run(
        customer.name,
        customer.email,
        customer.phone || null,
        customer.address || null,
        customer.notes || null,
        subtotal,
        currency
      );
    const orderId = order.lastInsertRowid;
    const addItem = db.prepare(
      `INSERT INTO order_items (order_id, product_id, title, price, quantity) VALUES (?, ?, ?, ?, ?)`
    );
    const markSold = db.prepare(`UPDATE products SET status = 'sold' WHERE id = ?`);
    for (const { product, quantity } of resolved) {
      addItem.run(orderId, product.id, product.title, product.price, quantity);
      // Reserve originals immediately so the same piece can't be sold twice.
      if (product.type === 'original') markSold.run(product.id);
    }
    return orderId;
  });

  const orderId = tx();
  res.status(201).json({ ok: true, orderId, subtotal, currency });
});

// POST /api/inquiries — contact form
router.post('/inquiries', (req, res) => {
  const { name, email, subject, message } = req.body || {};
  if (!name || !email || !message) {
    return res.status(400).json({ error: 'Name, email and message are required.' });
  }
  db.prepare(`INSERT INTO inquiries (name, email, subject, message) VALUES (?, ?, ?, ?)`)
    .run(name, email, subject || null, message);
  res.status(201).json({ ok: true });
});

module.exports = router;
