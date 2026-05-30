/* Mikael — storefront shared script */
(function () {
  'use strict';

  const CART_KEY = 'mikael_cart';
  const CURRENCY = 'EUR';

  // ─── Money ──────────────────────────────────────────────────────────────
  function fmtMoney(cents, currency) {
    if (cents == null) return '—';
    try {
      return new Intl.NumberFormat('en-IE', { style: 'currency', currency: currency || CURRENCY })
        .format(cents / 100);
    } catch (e) {
      return (cents / 100).toFixed(2) + ' ' + (currency || CURRENCY);
    }
  }

  // ─── Cart (localStorage) ────────────────────────────────────────────────
  function getCart() {
    try { return JSON.parse(localStorage.getItem(CART_KEY)) || []; }
    catch (e) { return []; }
  }
  function saveCart(cart) {
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
    updateCartBadges();
  }
  function addToCart(id, type) {
    const cart = getCart();
    const existing = cart.find((i) => i.id === id);
    if (existing) {
      // Originals are unique — never increase beyond 1.
      if (type !== 'original') existing.quantity += 1;
    } else {
      cart.push({ id: id, quantity: 1, type: type });
    }
    saveCart(cart);
  }
  function removeFromCart(id) {
    saveCart(getCart().filter((i) => i.id !== id));
  }
  function setQuantity(id, qty) {
    const cart = getCart();
    const item = cart.find((i) => i.id === id);
    if (item) { item.quantity = Math.max(1, qty); saveCart(cart); }
  }
  function cartCount() {
    return getCart().reduce((n, i) => n + i.quantity, 0);
  }
  function clearCart() { saveCart([]); }

  function updateCartBadges() {
    const n = cartCount();
    document.querySelectorAll('.cart-count').forEach((el) => {
      el.textContent = n;
      el.setAttribute('data-count', n);
    });
  }

  // ─── API helper ─────────────────────────────────────────────────────────
  async function api(path, opts) {
    const res = await fetch(path, Object.assign({ headers: { 'Content-Type': 'application/json' } }, opts));
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Request failed');
    return data;
  }

  // ─── Toast ──────────────────────────────────────────────────────────────
  let toastTimer;
  function toast(msg) {
    let el = document.querySelector('.toast');
    if (!el) {
      el = document.createElement('div');
      el.className = 'toast';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    requestAnimationFrame(() => el.classList.add('show'));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }

  // ─── Mobile menu (used by inline onclick fallback too) ──────────────────
  function toggleMenu() {
    const m = document.getElementById('mobileMenu');
    if (m) m.classList.toggle('open');
  }

  // ─── Settings → footer/contact placeholders ─────────────────────────────
  async function applySettings() {
    let s = {};
    try { s = await api('/api/settings'); } catch (e) { return; }
    document.querySelectorAll('[data-setting]').forEach((el) => {
      const key = el.getAttribute('data-setting');
      if (s[key] == null) return;
      const attr = el.getAttribute('data-setting-attr');
      if (attr) el.setAttribute(attr, s[key]);
      else el.textContent = s[key];
    });
    const yr = document.querySelector('[data-year]');
    if (yr) yr.textContent = new Date().getFullYear();
  }

  document.addEventListener('DOMContentLoaded', function () {
    updateCartBadges();
    applySettings();
  });

  // Expose a small namespace for page scripts.
  window.Mikael = {
    fmtMoney, getCart, addToCart, removeFromCart, setQuantity,
    cartCount, clearCart, updateCartBadges, api, toast, toggleMenu
  };
  window.toggleMenu = toggleMenu;
})();
