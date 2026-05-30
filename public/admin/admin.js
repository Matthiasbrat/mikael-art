/* Mikael — back office application */
(function () {
  'use strict';

  let defaultCurrency = 'EUR';

  // ─── DOM helper (safe construction; user text via textContent) ───────────
  function h(tag, attrs) {
    const el = document.createElement(tag);
    if (attrs) {
      for (const k in attrs) {
        const v = attrs[k];
        if (v == null) continue;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k === 'html') el.innerHTML = v;
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v);
      }
    }
    for (let i = 2; i < arguments.length; i++) {
      let c = arguments[i];
      if (c == null || c === false) continue;
      if (Array.isArray(c)) { c.forEach((x) => x != null && el.appendChild(typeof x === 'string' ? document.createTextNode(x) : x)); }
      else el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return el;
  }

  function money(cents, currency) {
    if (cents == null || cents === '') return '—';
    try { return new Intl.NumberFormat('en-IE', { style: 'currency', currency: currency || defaultCurrency }).format(cents / 100); }
    catch (e) { return (cents / 100).toFixed(2) + ' ' + (currency || defaultCurrency); }
  }
  function fmtDate(s) {
    if (!s) return '';
    const d = new Date(s.replace(' ', 'T') + 'Z');
    if (isNaN(d)) return s;
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  // ─── API ─────────────────────────────────────────────────────────────────
  async function api(path, opts) {
    const res = await fetch(path, Object.assign({ headers: { 'Content-Type': 'application/json' } }, opts));
    if (res.status === 401) { window.location.href = '/admin/login'; throw new Error('Unauthorized'); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Request failed');
    return data;
  }
  async function apiForm(path, method, formData) {
    const res = await fetch(path, { method: method, body: formData });
    if (res.status === 401) { window.location.href = '/admin/login'; throw new Error('Unauthorized'); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Request failed');
    return data;
  }

  let toastTimer;
  function toast(msg) {
    let el = document.querySelector('.toast');
    if (!el) { el = h('div', { class: 'toast' }); document.body.appendChild(el); }
    el.textContent = msg;
    requestAnimationFrame(() => el.classList.add('show'));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }

  // ─── Drawer ──────────────────────────────────────────────────────────────
  const overlay = document.getElementById('overlay');
  const drawer = document.getElementById('drawer');
  function openDrawer() { overlay.classList.add('open'); drawer.scrollTop = 0; }
  function closeDrawer() { overlay.classList.remove('open'); drawer.innerHTML = ''; }
  overlay.addEventListener('click', (e) => { if (e.target === overlay) closeDrawer(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(); });

  function thumbNode(p, cls) {
    if (p.image) return h('img', { class: (cls || 't-img'), src: '/uploads/' + p.image, alt: p.title });
    return h('div', { class: (cls || 't-ph') + ' art-placeholder ' + (p.placeholder || 'art-1') });
  }

  const view = document.getElementById('view');
  function setActiveNav(name) {
    document.querySelectorAll('.sidebar nav a').forEach((a) => {
      a.classList.toggle('active', a.getAttribute('data-view') === name);
    });
  }

  // ─── Sidebar badges ────────────────────────────────────────────────────
  async function refreshBadges() {
    try {
      const s = await api('/api/admin/stats');
      const bo = document.getElementById('badgeOrders');
      const bi = document.getElementById('badgeInquiries');
      bo.textContent = s.newOrders; bo.setAttribute('data-count', s.newOrders);
      bi.textContent = s.unreadInquiries; bi.setAttribute('data-count', s.unreadInquiries);
    } catch (e) {}
  }

  // ─── DASHBOARD ───────────────────────────────────────────────────────────
  async function renderDashboard() {
    setActiveNav('dashboard');
    view.innerHTML = '';
    view.appendChild(h('div', { class: 'page-head' }, h('div', null, h('h1', { text: 'Dashboard' }))));
    const stats = await api('/api/admin/stats');
    const card = (label, value, sub) => h('div', { class: 'stat-card' },
      h('div', { class: 'stat-label', text: label }),
      h('div', { class: 'stat-value', text: String(value) }),
      sub ? h('div', { class: 'stat-sub', text: sub }) : null
    );
    view.appendChild(h('div', { class: 'stat-grid' },
      card('New orders', stats.newOrders, stats.orders + ' total'),
      card('Revenue', money(stats.revenue), 'paid & fulfilled'),
      card('Available works', stats.available, stats.sold + ' sold'),
      card('Unread inquiries', stats.unreadInquiries, stats.inquiries + ' total')
    ));

    // Recent orders
    const orders = await api('/api/admin/orders');
    const recent = orders.slice(0, 6);
    const panel = h('div', { class: 'panel' });
    if (!recent.length) {
      panel.appendChild(h('div', { class: 'empty-state', text: 'No orders yet. They will appear here as customers buy.' }));
    } else {
      const table = h('table', { class: 'table' });
      table.appendChild(h('thead', null, h('tr', null,
        h('th', { text: 'Order' }), h('th', { text: 'Date' }), h('th', { text: 'Customer' }),
        h('th', { class: 'right', text: 'Total' }), h('th', { text: 'Status' })
      )));
      const tb = h('tbody');
      recent.forEach((o) => {
        const tr = h('tr', { class: 'clickable', onclick: () => openOrder(o.id) },
          h('td', { text: '#' + o.id }),
          h('td', { class: 'nowrap muted', text: fmtDate(o.created_at) }),
          h('td', { text: o.customer_name }),
          h('td', { class: 'right nowrap', text: money(o.subtotal, o.currency) }),
          h('td', null, h('span', { class: 'pill ' + o.status, text: o.status }))
        );
        tb.appendChild(tr);
      });
      table.appendChild(tb);
      panel.appendChild(table);
    }
    view.appendChild(h('h1', { class: 'page-head', style: 'font-size:15px;color:#8a8a8a;text-transform:uppercase;letter-spacing:.08em;font-weight:400;margin:8px 0 14px;', text: 'Recent orders' }));
    view.appendChild(panel);
  }

  // ─── WORKS ───────────────────────────────────────────────────────────────
  let worksFilter = 'all';
  async function renderWorks() {
    setActiveNav('works');
    view.innerHTML = '';
    view.appendChild(h('div', { class: 'page-head' },
      h('div', null, h('h1', { text: 'Works' }), h('div', { class: 'sub', text: 'Paintings & prints shown on the site' })),
      h('button', { class: 'btn-primary', style: 'width:auto;', onclick: () => openWorkEditor(null) }, '+ Add work')
    ));

    const products = await api('/api/admin/products');
    const filters = [
      ['all', 'All'], ['original', 'Originals'], ['print', 'Prints'],
      ['available', 'Available'], ['sold', 'Sold'], ['hidden', 'Hidden']
    ];
    const bar = h('div', { class: 'toolbar' });
    const fwrap = h('div', { class: 'filters' });
    filters.forEach(([key, label]) => {
      fwrap.appendChild(h('button', {
        class: worksFilter === key ? 'active' : '',
        onclick: () => { worksFilter = key; renderWorks(); }
      }, label));
    });
    bar.appendChild(fwrap);
    bar.appendChild(h('div', { class: 'muted', text: products.length + ' items' }));
    view.appendChild(bar);

    const filtered = products.filter((p) => {
      if (worksFilter === 'all') return true;
      if (worksFilter === 'original' || worksFilter === 'print') return p.type === worksFilter;
      return p.status === worksFilter;
    });

    const panel = h('div', { class: 'panel' });
    if (!filtered.length) {
      panel.appendChild(h('div', { class: 'empty-state', text: 'No works in this view.' }));
    } else {
      const table = h('table', { class: 'table' });
      table.appendChild(h('thead', null, h('tr', null,
        h('th', { class: 'thumb-cell' }), h('th', { text: 'Title' }), h('th', { text: 'Type' }),
        h('th', { class: 'right', text: 'Price' }), h('th', { text: 'Status' }), h('th', { text: 'Gallery' })
      )));
      const tb = h('tbody');
      filtered.forEach((p) => {
        tb.appendChild(h('tr', { class: 'clickable', onclick: () => openWorkEditor(p) },
          h('td', { class: 'thumb-cell' }, thumbNode(p)),
          h('td', null, h('strong', { text: p.title }), h('div', { class: 'muted', style: 'font-size:12px;', text: [p.year, p.dimensions].filter(Boolean).join(' · ') })),
          h('td', null, h('span', { class: 'pill ' + p.type, text: p.type })),
          h('td', { class: 'right nowrap', text: money(p.price, p.currency) }),
          h('td', null, h('span', { class: 'pill ' + p.status, text: p.status })),
          h('td', { class: 'muted', text: p.featured ? 'Yes' : '—' })
        ));
      });
      table.appendChild(tb);
      panel.appendChild(table);
    }
    view.appendChild(panel);
  }

  function field(labelText, control, hint) {
    return h('div', { class: 'field' },
      h('label', { text: labelText }), control,
      hint ? h('div', { class: 'field-hint', text: hint }) : null);
  }

  function openWorkEditor(p) {
    const isNew = !p;
    p = p || { type: 'original', status: 'available', featured: 1, placeholder: 'art-1' };
    drawer.innerHTML = '';

    const typeSel = h('select', { id: 'f_type' },
      h('option', { value: 'original', text: 'Original painting' }),
      h('option', { value: 'print', text: 'Print / edition' }));
    typeSel.value = p.type;

    const statusSel = h('select', { id: 'f_status' },
      h('option', { value: 'available', text: 'Available' }),
      h('option', { value: 'sold', text: 'Sold' }),
      h('option', { value: 'hidden', text: 'Hidden (not shown on site)' }));
    statusSel.value = p.status;

    const phSel = h('select', { id: 'f_placeholder' },
      h('option', { value: '', text: 'None' }));
    for (let i = 1; i <= 8; i++) { const o = h('option', { value: 'art-' + i, text: 'Colour ' + i }); phSel.appendChild(o); }
    phSel.value = p.placeholder || '';

    const featured = h('input', { type: 'checkbox', id: 'f_featured' });
    featured.checked = !!p.featured;

    const priceInput = h('input', { type: 'text', id: 'f_price', inputmode: 'decimal', placeholder: 'e.g. 1800.00', value: p.price != null ? (p.price / 100).toFixed(2) : '' });

    const fileInput = h('input', { type: 'file', id: 'f_image', accept: 'image/*' });
    let removeImage = false;
    const previewWrap = h('div');
    function renderPreview() {
      previewWrap.innerHTML = '';
      if (p.image && !removeImage) {
        previewWrap.appendChild(h('img', { class: 'img-preview', src: '/uploads/' + p.image, alt: '' }));
        previewWrap.appendChild(h('button', { class: 'btn-secondary btn-sm', type: 'button', onclick: () => { removeImage = true; renderPreview(); } }, 'Remove image'));
      } else {
        previewWrap.appendChild(h('div', { class: 'img-preview-ph art-placeholder ' + (p.placeholder || 'art-1') }));
        if (p.image && removeImage) previewWrap.appendChild(h('div', { class: 'field-hint', text: 'Image will be removed on save.' }));
      }
    }
    renderPreview();
    fileInput.addEventListener('change', () => {
      if (fileInput.files && fileInput.files[0]) {
        removeImage = false;
        previewWrap.innerHTML = '';
        previewWrap.appendChild(h('img', { class: 'img-preview', src: URL.createObjectURL(fileInput.files[0]), alt: '' }));
      }
    });

    const errEl = h('div', { class: 'form-error' });

    const head = h('div', { class: 'drawer-head' },
      h('h2', { text: isNew ? 'Add work' : 'Edit work' }),
      h('button', { class: 'drawer-close', onclick: closeDrawer, type: 'button' }, '×'));

    const titleInput = h('input', { type: 'text', id: 'f_title', value: p.title || '', required: 'required' });
    const yearInput = h('input', { type: 'text', id: 'f_year', value: p.year || '', placeholder: '2024' });
    const mediumInput = h('input', { type: 'text', id: 'f_medium', value: p.medium || '', placeholder: 'Oil on canvas' });
    const dimInput = h('input', { type: 'text', id: 'f_dimensions', value: p.dimensions || '', placeholder: '80 × 100 cm' });
    const descInput = h('textarea', { id: 'f_description', rows: '4' }); descInput.value = p.description || '';
    const sortInput = h('input', { type: 'number', id: 'f_sort', value: p.sort_order != null ? p.sort_order : 0 });

    const form = h('div', null,
      field('Title', titleInput),
      h('div', { class: 'field-row' }, field('Type', typeSel), field('Status', statusSel)),
      h('div', { class: 'field-row' }, field('Year', yearInput), field('Dimensions', dimInput)),
      field('Medium', mediumInput),
      field('Description', descInput),
      h('div', { class: 'field-row' },
        field('Price', priceInput, 'Leave blank if not for sale. ' + defaultCurrency + ', e.g. 1800.00'),
        field('Sort order', sortInput, 'Lower shows first')),
      h('div', { class: 'checkbox-row' }, featured, h('label', { for: 'f_featured', text: 'Show in homepage gallery' })),
      field('Image', fileInput, 'JPG, PNG or WebP — up to 12MB'),
      previewWrap,
      field('Placeholder colour', phSel, 'Used only when no image is uploaded'),
      errEl
    );

    const saveBtn = h('button', { class: 'btn-primary', style: 'width:auto;', type: 'button' }, isNew ? 'Create' : 'Save changes');
    saveBtn.addEventListener('click', async () => {
      errEl.classList.remove('show');
      if (!titleInput.value.trim()) { errEl.textContent = 'Title is required.'; errEl.classList.add('show'); return; }
      saveBtn.disabled = true; saveBtn.textContent = 'Saving…';
      const fd = new FormData();
      fd.append('type', typeSel.value);
      fd.append('title', titleInput.value.trim());
      fd.append('year', yearInput.value.trim());
      fd.append('medium', mediumInput.value.trim());
      fd.append('dimensions', dimInput.value.trim());
      fd.append('description', descInput.value.trim());
      fd.append('price', priceInput.value.trim());
      fd.append('status', statusSel.value);
      fd.append('placeholder', phSel.value);
      fd.append('featured', featured.checked ? '1' : '0');
      fd.append('sort_order', sortInput.value || '0');
      if (fileInput.files && fileInput.files[0]) fd.append('image', fileInput.files[0]);
      if (removeImage) fd.append('remove_image', '1');
      try {
        if (isNew) await apiForm('/api/admin/products', 'POST', fd);
        else await apiForm('/api/admin/products/' + p.id, 'PUT', fd);
        closeDrawer(); toast(isNew ? 'Work added' : 'Work saved'); renderWorks();
      } catch (ex) {
        errEl.textContent = ex.message; errEl.classList.add('show');
        saveBtn.disabled = false; saveBtn.textContent = isNew ? 'Create' : 'Save changes';
      }
    });

    const actions = h('div', { class: 'drawer-actions' });
    actions.appendChild(saveBtn);
    actions.appendChild(h('div', { class: 'spacer' }));
    if (!isNew) {
      const delBtn = h('button', { class: 'btn-danger', type: 'button' }, 'Delete');
      delBtn.addEventListener('click', async () => {
        if (!confirm('Delete "' + p.title + '"? This cannot be undone.')) return;
        try { await api('/api/admin/products/' + p.id, { method: 'DELETE' }); closeDrawer(); toast('Work deleted'); renderWorks(); }
        catch (ex) { toast(ex.message); }
      });
      actions.appendChild(delBtn);
    }

    drawer.appendChild(head);
    drawer.appendChild(form);
    drawer.appendChild(actions);
    openDrawer();
  }

  // ─── ORDERS ──────────────────────────────────────────────────────────────
  async function renderOrders() {
    setActiveNav('orders');
    view.innerHTML = '';
    view.appendChild(h('div', { class: 'page-head' },
      h('div', null, h('h1', { text: 'Orders' }), h('div', { class: 'sub', text: 'Customer orders placed from the shop' }))));
    const orders = await api('/api/admin/orders');
    const panel = h('div', { class: 'panel' });
    if (!orders.length) {
      panel.appendChild(h('div', { class: 'empty-state', text: 'No orders yet.' }));
    } else {
      const table = h('table', { class: 'table' });
      table.appendChild(h('thead', null, h('tr', null,
        h('th', { text: 'Order' }), h('th', { text: 'Date' }), h('th', { text: 'Customer' }),
        h('th', { text: 'Email' }), h('th', { class: 'right', text: 'Total' }), h('th', { text: 'Status' })
      )));
      const tb = h('tbody');
      orders.forEach((o) => {
        tb.appendChild(h('tr', { class: 'clickable', onclick: () => openOrder(o.id) },
          h('td', { text: '#' + o.id }),
          h('td', { class: 'nowrap muted', text: fmtDate(o.created_at) }),
          h('td', { text: o.customer_name }),
          h('td', { class: 'muted', text: o.customer_email }),
          h('td', { class: 'right nowrap', text: money(o.subtotal, o.currency) }),
          h('td', null, h('span', { class: 'pill ' + o.status, text: o.status }))
        ));
      });
      table.appendChild(tb);
      panel.appendChild(table);
    }
    view.appendChild(panel);
  }

  async function openOrder(id) {
    let o;
    try { o = await api('/api/admin/orders/' + id); } catch (e) { toast(e.message); return; }
    drawer.innerHTML = '';
    drawer.appendChild(h('div', { class: 'drawer-head' },
      h('h2', { text: 'Order #' + o.id }),
      h('button', { class: 'drawer-close', onclick: closeDrawer, type: 'button' }, '×')));

    const detail = h('div');
    const row = (k, v, isLink) => h('div', { class: 'detail-row' },
      h('span', { class: 'k', text: k }),
      isLink ? h('a', { href: isLink, style: 'text-decoration:underline;', text: v }) : h('span', { text: v }));
    detail.appendChild(row('Placed', fmtDate(o.created_at)));
    detail.appendChild(row('Name', o.customer_name));
    detail.appendChild(row('Email', o.customer_email, 'mailto:' + o.customer_email));
    if (o.customer_phone) detail.appendChild(row('Phone', o.customer_phone, 'tel:' + o.customer_phone));
    if (o.shipping_address) detail.appendChild(row('Ship to', o.shipping_address));
    if (o.notes) detail.appendChild(row('Notes', o.notes));
    drawer.appendChild(detail);

    const items = h('div', { class: 'order-items' });
    (o.items || []).forEach((it) => {
      items.appendChild(h('div', { class: 'oi' },
        h('span', { text: it.title + (it.quantity > 1 ? ' × ' + it.quantity : '') }),
        h('span', { text: money(it.price * it.quantity, o.currency) })));
    });
    items.appendChild(h('div', { class: 'order-total' }, h('span', { text: 'Total' }), h('span', { text: money(o.subtotal, o.currency) })));
    drawer.appendChild(items);

    const statusSel = h('select', { id: 'o_status' });
    ['new', 'paid', 'shipped', 'completed', 'cancelled'].forEach((s) => statusSel.appendChild(h('option', { value: s, text: s })));
    statusSel.value = o.status;
    drawer.appendChild(field('Order status', statusSel, 'Cancelling re-lists any reserved original works.'));

    const actions = h('div', { class: 'drawer-actions' });
    const saveBtn = h('button', { class: 'btn-primary', style: 'width:auto;', type: 'button' }, 'Update status');
    saveBtn.addEventListener('click', async () => {
      saveBtn.disabled = true; saveBtn.textContent = 'Updating…';
      try {
        await api('/api/admin/orders/' + o.id + '/status', { method: 'PUT', body: JSON.stringify({ status: statusSel.value }) });
        closeDrawer(); toast('Order updated'); refreshBadges(); renderOrders();
      } catch (ex) { toast(ex.message); saveBtn.disabled = false; saveBtn.textContent = 'Update status'; }
    });
    actions.appendChild(saveBtn);
    actions.appendChild(h('div', { class: 'spacer' }));
    const delBtn = h('button', { class: 'btn-danger', type: 'button' }, 'Delete');
    delBtn.addEventListener('click', async () => {
      if (!confirm('Delete order #' + o.id + '?')) return;
      try { await api('/api/admin/orders/' + o.id, { method: 'DELETE' }); closeDrawer(); toast('Order deleted'); refreshBadges(); renderOrders(); }
      catch (ex) { toast(ex.message); }
    });
    actions.appendChild(delBtn);
    drawer.appendChild(actions);
    openDrawer();

    if (!o.read) refreshBadges();
  }

  // ─── INQUIRIES ───────────────────────────────────────────────────────────
  async function renderInquiries() {
    setActiveNav('inquiries');
    view.innerHTML = '';
    view.appendChild(h('div', { class: 'page-head' },
      h('div', null, h('h1', { text: 'Inquiries' }), h('div', { class: 'sub', text: 'Messages from the contact form' }))));
    const list = await api('/api/admin/inquiries');
    const panel = h('div', { class: 'panel' });
    if (!list.length) {
      panel.appendChild(h('div', { class: 'empty-state', text: 'No inquiries yet.' }));
    } else {
      const table = h('table', { class: 'table' });
      table.appendChild(h('thead', null, h('tr', null,
        h('th', { text: 'From' }), h('th', { text: 'Subject' }), h('th', { text: 'Email' }), h('th', { text: 'Date' })
      )));
      const tb = h('tbody');
      list.forEach((q) => {
        const tr = h('tr', { class: 'clickable' + (q.is_read ? '' : ' unread'), onclick: () => openInquiry(q) },
          h('td', null, q.is_read ? null : h('span', { class: 'dot' }), document.createTextNode(q.name)),
          h('td', { text: q.subject || '—' }),
          h('td', { class: 'muted', text: q.email }),
          h('td', { class: 'nowrap muted', text: fmtDate(q.created_at) })
        );
        tb.appendChild(tr);
      });
      table.appendChild(tb);
      panel.appendChild(table);
    }
    view.appendChild(panel);
  }

  async function openInquiry(q) {
    drawer.innerHTML = '';
    drawer.appendChild(h('div', { class: 'drawer-head' },
      h('h2', { text: 'Inquiry' }),
      h('button', { class: 'drawer-close', onclick: closeDrawer, type: 'button' }, '×')));
    const d = h('div');
    const row = (k, v, link) => h('div', { class: 'detail-row' }, h('span', { class: 'k', text: k }),
      link ? h('a', { href: link, style: 'text-decoration:underline;', text: v }) : h('span', { text: v }));
    d.appendChild(row('From', q.name));
    d.appendChild(row('Email', q.email, 'mailto:' + q.email));
    d.appendChild(row('Subject', q.subject || '—'));
    d.appendChild(row('Received', fmtDate(q.created_at)));
    drawer.appendChild(d);
    drawer.appendChild(h('div', { style: 'margin:22px 0; font-size:14px; line-height:1.7; white-space:pre-wrap;', text: q.message }));

    const actions = h('div', { class: 'drawer-actions' });
    actions.appendChild(h('a', { class: 'btn-primary', style: 'width:auto;text-decoration:none;', href: 'mailto:' + q.email + '?subject=' + encodeURIComponent('Re: ' + (q.subject || 'Your message')) }, 'Reply by email'));
    actions.appendChild(h('div', { class: 'spacer' }));
    const delBtn = h('button', { class: 'btn-danger', type: 'button' }, 'Delete');
    delBtn.addEventListener('click', async () => {
      if (!confirm('Delete this inquiry?')) return;
      try { await api('/api/admin/inquiries/' + q.id, { method: 'DELETE' }); closeDrawer(); toast('Deleted'); refreshBadges(); renderInquiries(); }
      catch (ex) { toast(ex.message); }
    });
    actions.appendChild(delBtn);
    drawer.appendChild(actions);
    openDrawer();

    if (!q.is_read) {
      try { await api('/api/admin/inquiries/' + q.id + '/read', { method: 'PUT' }); q.is_read = 1; refreshBadges(); }
      catch (e) {}
    }
  }

  // ─── SETTINGS ────────────────────────────────────────────────────────────
  async function renderSettings() {
    setActiveNav('settings');
    view.innerHTML = '';
    view.appendChild(h('div', { class: 'page-head' },
      h('div', null, h('h1', { text: 'Settings' }), h('div', { class: 'sub', text: 'Site details shown across the storefront' }))));
    const s = await api('/api/admin/settings');

    const inp = (id, val) => h('input', { type: 'text', id: id, value: val || '' });
    const title = inp('s_site_title', s.site_title);
    const tagline = inp('s_tagline', s.tagline);
    const bio = h('textarea', { id: 's_bio', rows: '7' }); bio.value = s.bio || '';
    const email = inp('s_contact_email', s.contact_email);
    const ig = inp('s_instagram', s.instagram);
    const igUrl = inp('s_instagram_url', s.instagram_url);
    const loc = inp('s_location', s.location);
    const curr = inp('s_currency', s.currency);

    const errEl = h('div', { class: 'form-error' });
    const panel = h('div', { class: 'panel', style: 'padding:28px; max-width:640px;' },
      field('Site title / artist name', title),
      field('Tagline', tagline, 'Shown under the hero, e.g. "Visual Artist"'),
      field('Biography', bio, 'Separate paragraphs with a blank line'),
      h('div', { class: 'field-row' }, field('Contact email', email), field('Currency code', curr, 'e.g. EUR, USD, GBP')),
      h('div', { class: 'field-row' }, field('Instagram handle', ig), field('Instagram URL', igUrl)),
      field('Location', loc),
      errEl,
      h('button', { class: 'btn-primary', style: 'width:auto;', type: 'button', onclick: saveSettings }, 'Save settings')
    );
    view.appendChild(panel);

    async function saveSettings(e) {
      const btn = e.target; btn.disabled = true; btn.textContent = 'Saving…';
      errEl.classList.remove('show');
      try {
        await api('/api/admin/settings', { method: 'PUT', body: JSON.stringify({
          site_title: title.value, tagline: tagline.value, bio: bio.value,
          contact_email: email.value, instagram: ig.value, instagram_url: igUrl.value,
          location: loc.value, currency: curr.value.trim().toUpperCase()
        }) });
        defaultCurrency = curr.value.trim().toUpperCase() || defaultCurrency;
        toast('Settings saved');
      } catch (ex) { errEl.textContent = ex.message; errEl.classList.add('show'); }
      btn.disabled = false; btn.textContent = 'Save settings';
    }

    // Password change
    view.appendChild(h('h1', { style: 'font-size:15px;color:#8a8a8a;text-transform:uppercase;letter-spacing:.08em;font-weight:400;margin:34px 0 14px;', text: 'Security' }));
    const cur = h('input', { type: 'password', id: 'p_cur', autocomplete: 'current-password' });
    const nw = h('input', { type: 'password', id: 'p_new', autocomplete: 'new-password' });
    const pErr = h('div', { class: 'form-error' });
    const pPanel = h('div', { class: 'panel', style: 'padding:28px; max-width:640px;' },
      field('Current password', cur),
      field('New password', nw, 'At least 8 characters'),
      pErr,
      h('button', { class: 'btn-secondary', type: 'button', onclick: changePw }, 'Change password')
    );
    view.appendChild(pPanel);

    async function changePw(e) {
      const btn = e.target; pErr.classList.remove('show');
      btn.disabled = true; btn.textContent = 'Updating…';
      try {
        await api('/api/admin/password', { method: 'POST', body: JSON.stringify({ currentPassword: cur.value, newPassword: nw.value }) });
        cur.value = ''; nw.value = ''; toast('Password changed');
      } catch (ex) { pErr.textContent = ex.message; pErr.classList.add('show'); }
      btn.disabled = false; btn.textContent = 'Change password';
    }
  }

  // ─── Router ──────────────────────────────────────────────────────────────
  const views = { dashboard: renderDashboard, works: renderWorks, orders: renderOrders, inquiries: renderInquiries, settings: renderSettings };
  function route() {
    const name = (window.location.hash || '#dashboard').slice(1);
    const fn = views[name] || renderDashboard;
    fn().catch((e) => { view.innerHTML = '<div class="empty-state">' + (e && e.message ? e.message : 'Error') + '</div>'; });
  }
  window.addEventListener('hashchange', route);
  document.querySelectorAll('.sidebar nav a').forEach((a) => {
    a.addEventListener('click', () => { window.location.hash = '#' + a.getAttribute('data-view'); });
  });
  document.getElementById('logoutLink').addEventListener('click', async () => {
    try { await api('/api/admin/logout', { method: 'POST' }); } catch (e) {}
    window.location.href = '/admin/login';
  });

  // ─── Boot ────────────────────────────────────────────────────────────────
  (async function boot() {
    try { await api('/api/admin/me'); } catch (e) { return; } // redirects on 401
    try { const s = await api('/api/settings'); if (s.currency) defaultCurrency = s.currency; } catch (e) {}
    refreshBadges();
    route();
  })();
})();
