'use strict';

const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const db = require('../db/database');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// ─── Image uploads ──────────────────────────────────────────────────────────
const UPLOAD_DIR = path.join(__dirname, '..', 'public', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().slice(0, 10);
    cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`);
  }
});
const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);
const upload = multer({
  storage,
  limits: { fileSize: 12 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, ALLOWED.has(file.mimetype))
});

// ─── Auth ───────────────────────────────────────────────────────────────────
router.post('/login', (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: 'Username and password are required.' });
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Incorrect username or password.' });
  }
  req.session.userId = user.id;
  req.session.username = user.username;
  res.json({ ok: true, username: user.username });
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

router.get('/me', (req, res) => {
  if (req.session && req.session.userId) return res.json({ username: req.session.username });
  res.status(401).json({ error: 'Not authenticated' });
});

router.post('/password', requireAuth, (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!newPassword || newPassword.length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters.' });
  }
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.session.userId);
  if (!user || !bcrypt.compareSync(currentPassword || '', user.password_hash)) {
    return res.status(401).json({ error: 'Current password is incorrect.' });
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(newPassword, 10), user.id);
  res.json({ ok: true });
});

// Everything below requires an authenticated admin.
router.use(requireAuth);

// ─── Dashboard stats ────────────────────────────────────────────────────────
router.get('/stats', (req, res) => {
  const n = (sql, p = []) => db.prepare(sql).get(...p).n;
  const revenue = db
    .prepare(`SELECT COALESCE(SUM(subtotal), 0) AS s FROM orders WHERE status IN ('paid','shipped','completed')`)
    .get().s;
  res.json({
    works: n('SELECT COUNT(*) AS n FROM products'),
    available: n(`SELECT COUNT(*) AS n FROM products WHERE status = 'available' AND price IS NOT NULL`),
    sold: n(`SELECT COUNT(*) AS n FROM products WHERE status = 'sold'`),
    orders: n('SELECT COUNT(*) AS n FROM orders'),
    newOrders: n(`SELECT COUNT(*) AS n FROM orders WHERE status = 'new'`),
    inquiries: n('SELECT COUNT(*) AS n FROM inquiries'),
    unreadInquiries: n('SELECT COUNT(*) AS n FROM inquiries WHERE is_read = 0'),
    revenue
  });
});

// ─── Products CRUD ──────────────────────────────────────────────────────────
router.get('/products', (req, res) => {
  res.json(db.prepare('SELECT * FROM products ORDER BY sort_order ASC, id ASC').all());
});

router.get('/products/:id', (req, res) => {
  const p = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  if (!p) return res.status(404).json({ error: 'Not found' });
  res.json(p);
});

// Parse + normalise the multipart/form body shared by create & update.
function parseProductBody(body) {
  const priceRaw = (body.price ?? '').toString().trim();
  let price = null;
  if (priceRaw !== '') {
    const num = Math.round(parseFloat(priceRaw.replace(',', '.')) * 100);
    if (!Number.isNaN(num) && num >= 0) price = num;
  }
  return {
    type: body.type === 'print' ? 'print' : 'original',
    title: (body.title || '').trim(),
    year: (body.year || '').trim() || null,
    medium: (body.medium || '').trim() || null,
    dimensions: (body.dimensions || '').trim() || null,
    description: (body.description || '').trim() || null,
    price,
    status: ['available', 'sold', 'hidden'].includes(body.status) ? body.status : 'available',
    placeholder: (body.placeholder || '').trim() || null,
    featured: body.featured === '1' || body.featured === 'on' || body.featured === true ? 1 : 0,
    sort_order: parseInt(body.sort_order, 10) || 0
  };
}

router.post('/products', upload.single('image'), (req, res) => {
  const data = parseProductBody(req.body);
  if (!data.title) return res.status(400).json({ error: 'Title is required.' });
  const image = req.file ? req.file.filename : null;
  const info = db
    .prepare(`INSERT INTO products (type, title, year, medium, dimensions, description, price, status, image, placeholder, featured, sort_order)
              VALUES (@type, @title, @year, @medium, @dimensions, @description, @price, @status, @image, @placeholder, @featured, @sort_order)`)
    .run({ ...data, image });
  res.status(201).json(db.prepare('SELECT * FROM products WHERE id = ?').get(info.lastInsertRowid));
});

router.put('/products/:id', upload.single('image'), (req, res) => {
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Not found' });
  const data = parseProductBody(req.body);
  if (!data.title) return res.status(400).json({ error: 'Title is required.' });

  let image = existing.image;
  if (req.file) {
    image = req.file.filename;
    if (existing.image) fs.unlink(path.join(UPLOAD_DIR, existing.image), () => {});
  } else if (req.body.remove_image === '1') {
    if (existing.image) fs.unlink(path.join(UPLOAD_DIR, existing.image), () => {});
    image = null;
  }

  db.prepare(`UPDATE products SET type=@type, title=@title, year=@year, medium=@medium, dimensions=@dimensions,
              description=@description, price=@price, status=@status, image=@image, placeholder=@placeholder,
              featured=@featured, sort_order=@sort_order WHERE id=@id`)
    .run({ ...data, image, id: existing.id });
  res.json(db.prepare('SELECT * FROM products WHERE id = ?').get(existing.id));
});

router.delete('/products/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Not found' });
  db.prepare('DELETE FROM products WHERE id = ?').run(existing.id);
  if (existing.image) fs.unlink(path.join(UPLOAD_DIR, existing.image), () => {});
  res.json({ ok: true });
});

// ─── Orders ─────────────────────────────────────────────────────────────────
router.get('/orders', (req, res) => {
  res.json(db.prepare('SELECT * FROM orders ORDER BY created_at DESC, id DESC').all());
});

router.get('/orders/:id', (req, res) => {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!order) return res.status(404).json({ error: 'Not found' });
  order.items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(order.id);
  res.json(order);
});

const ORDER_STATUSES = ['new', 'paid', 'shipped', 'completed', 'cancelled'];
router.put('/orders/:id/status', (req, res) => {
  const { status } = req.body || {};
  if (!ORDER_STATUSES.includes(status)) return res.status(400).json({ error: 'Invalid status.' });
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!order) return res.status(404).json({ error: 'Not found' });

  // Cancelling an order releases any original works it reserved.
  if (status === 'cancelled' && order.status !== 'cancelled') {
    const items = db.prepare('SELECT product_id FROM order_items WHERE order_id = ?').all(order.id);
    const release = db.prepare(`UPDATE products SET status = 'available' WHERE id = ? AND type = 'original' AND status = 'sold'`);
    for (const it of items) if (it.product_id) release.run(it.product_id);
  }
  db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(status, order.id);
  res.json({ ok: true });
});

router.delete('/orders/:id', (req, res) => {
  db.prepare('DELETE FROM orders WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ─── Inquiries ──────────────────────────────────────────────────────────────
router.get('/inquiries', (req, res) => {
  res.json(db.prepare('SELECT * FROM inquiries ORDER BY created_at DESC, id DESC').all());
});

router.put('/inquiries/:id/read', (req, res) => {
  db.prepare('UPDATE inquiries SET is_read = 1 WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

router.delete('/inquiries/:id', (req, res) => {
  db.prepare('DELETE FROM inquiries WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ─── Settings ───────────────────────────────────────────────────────────────
router.get('/settings', (req, res) => {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const out = {};
  for (const r of rows) out[r.key] = r.value;
  res.json(out);
});

router.put('/settings', (req, res) => {
  const allowed = ['site_title', 'tagline', 'bio', 'contact_email', 'instagram', 'instagram_url', 'location', 'currency'];
  const upsert = db.prepare(`INSERT INTO settings (key, value) VALUES (?, ?)
                             ON CONFLICT(key) DO UPDATE SET value = excluded.value`);
  const tx = db.transaction(() => {
    for (const key of allowed) {
      if (key in (req.body || {})) upsert.run(key, String(req.body[key] ?? ''));
    }
  });
  tx();
  res.json({ ok: true });
});

module.exports = router;
