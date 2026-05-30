'use strict';

const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const Database = require('better-sqlite3');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data.db');
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// ─── Schema ───────────────────────────────────────────────────────────────
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    username      TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS products (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    type        TEXT NOT NULL DEFAULT 'original',   -- 'original' | 'print'
    title       TEXT NOT NULL,
    year        TEXT,
    medium      TEXT,
    dimensions  TEXT,
    description TEXT,
    price       INTEGER,                            -- cents; NULL = not for sale
    currency    TEXT NOT NULL DEFAULT 'EUR',
    status      TEXT NOT NULL DEFAULT 'available',  -- 'available' | 'sold' | 'hidden'
    image       TEXT,                               -- uploaded filename
    placeholder TEXT,                               -- css class fallback e.g. 'art-1'
    featured    INTEGER NOT NULL DEFAULT 1,         -- show in homepage gallery
    sort_order  INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS orders (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_name    TEXT NOT NULL,
    customer_email   TEXT NOT NULL,
    customer_phone   TEXT,
    shipping_address TEXT,
    notes            TEXT,
    subtotal         INTEGER NOT NULL DEFAULT 0,    -- cents
    currency         TEXT NOT NULL DEFAULT 'EUR',
    status           TEXT NOT NULL DEFAULT 'new',   -- new | paid | shipped | completed | cancelled
    payment_method   TEXT NOT NULL DEFAULT 'invoice',
    created_at       TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS order_items (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id   INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
    title      TEXT NOT NULL,
    price      INTEGER NOT NULL,                    -- cents, snapshot
    quantity   INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS inquiries (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT NOT NULL,
    email      TEXT NOT NULL,
    subject    TEXT,
    message    TEXT NOT NULL,
    is_read    INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT
  );
`);

// ─── Seed: admin user ───────────────────────────────────────────────────────
function seedAdmin() {
  const count = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  if (count > 0) return;
  const username = process.env.ADMIN_USERNAME || 'mikael';
  const password = process.env.ADMIN_PASSWORD || 'changeme123';
  const hash = bcrypt.hashSync(password, 10);
  db.prepare('INSERT INTO users (username, password_hash) VALUES (?, ?)').run(username, hash);
  console.log(`[seed] Created admin user "${username}".`);
  if (!process.env.ADMIN_PASSWORD) {
    console.log('[seed] Default password is "changeme123" — change it from the back office or set ADMIN_PASSWORD.');
  }
}

// ─── Seed: starter settings ────────────────────────────────────────────────
function seedSettings() {
  const defaults = {
    site_title: 'Mikael',
    tagline: 'Visual Artist',
    bio: 'Mikael is a visual artist working primarily in oil, acrylic, and mixed media. His practice centers on the tension between stillness and movement — the moment a landscape holds its breath, or a figure dissolves into the light around it.\n\nHis work draws from personal memory and everyday observation, transforming quiet, often overlooked moments into layered, meditative paintings. The surface is important: texture, translucency, and the physicality of paint are as expressive as the image itself.',
    contact_email: 'hello@mikael-art.com',
    instagram: '@mikael.art',
    instagram_url: '#',
    location: 'Europe',
    currency: 'EUR'
  };
  const insert = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  for (const [k, v] of Object.entries(defaults)) insert.run(k, v);
}

// ─── Seed: starter works ────────────────────────────────────────────────────
function seedProducts() {
  const count = db.prepare('SELECT COUNT(*) AS n FROM products').get().n;
  if (count > 0) return;
  const insert = db.prepare(`
    INSERT INTO products (type, title, year, medium, dimensions, description, price, status, placeholder, featured, sort_order)
    VALUES (@type, @title, @year, @medium, @dimensions, @description, @price, @status, @placeholder, @featured, @sort_order)
  `);
  const works = [
    { type: 'original', title: 'Solitude No. 1', year: '2024', medium: 'Oil on canvas', dimensions: '80 × 100 cm', description: 'A meditation on quiet interior space and the light that fills it.', price: 240000, status: 'available', placeholder: 'art-1', featured: 1, sort_order: 1 },
    { type: 'original', title: 'Still Water', year: '2024', medium: 'Acrylic on linen', dimensions: '60 × 80 cm', description: 'The surface of water at the moment before it breaks.', price: 180000, status: 'available', placeholder: 'art-2', featured: 1, sort_order: 2 },
    { type: 'original', title: 'Morning Light', year: '2023', medium: 'Oil on canvas', dimensions: '90 × 70 cm', description: 'First light across an empty room.', price: 210000, status: 'sold', placeholder: 'art-3', featured: 1, sort_order: 3 },
    { type: 'original', title: 'Bloom', year: '2023', medium: 'Mixed media', dimensions: '50 × 50 cm', description: 'Colour emerging from a neutral field.', price: 120000, status: 'available', placeholder: 'art-4', featured: 1, sort_order: 4 },
    { type: 'original', title: 'Quiet Hours', year: '2023', medium: 'Oil on canvas', dimensions: '100 × 120 cm', description: 'A large study of stillness and time.', price: 320000, status: 'available', placeholder: 'art-5', featured: 1, sort_order: 5 },
    { type: 'original', title: 'Drift', year: '2022', medium: 'Acrylic on board', dimensions: '40 × 60 cm', description: 'Forms loosening at the edges.', price: 95000, status: 'sold', placeholder: 'art-6', featured: 1, sort_order: 6 },
    { type: 'print', title: 'Solitude No. 1 — Print', year: '2024', medium: 'Giclée print on 310gsm archival paper', dimensions: 'Edition of 20', description: 'Limited edition giclée print. Hand-signed and numbered, with certificate of authenticity.', price: 18000, status: 'available', placeholder: 'art-1', featured: 0, sort_order: 7 },
    { type: 'print', title: 'Still Water — Print', year: '2024', medium: 'Giclée print on 310gsm archival paper', dimensions: 'Edition of 20', description: 'Limited edition giclée print. Hand-signed and numbered, with certificate of authenticity.', price: 16000, status: 'available', placeholder: 'art-2', featured: 0, sort_order: 8 }
  ];
  const tx = db.transaction(() => works.forEach((w) => insert.run(w)));
  tx();
  console.log(`[seed] Inserted ${works.length} starter works.`);
}

seedAdmin();
seedSettings();
seedProducts();

module.exports = db;
