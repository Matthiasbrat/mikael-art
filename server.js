'use strict';

const path = require('path');
const express = require('express');
const session = require('express-session');

const apiRoutes = require('./routes/api');
const adminRoutes = require('./routes/admin');

const app = express();
const PORT = process.env.PORT || 3000;

app.set('trust proxy', 1);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(
  session({
    name: 'mikael.sid',
    secret: process.env.SESSION_SECRET || 'mikael-art-dev-secret-change-me',
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 1000 * 60 * 60 * 24 * 30 // 30 days
    }
  })
);

// API
app.use('/api', apiRoutes);
app.use('/api/admin', adminRoutes);

// Static frontend (storefront + uploaded images + back office assets)
app.use(express.static(path.join(__dirname, 'public')));

// Friendly routes for the back office.
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin', 'index.html')));
app.get('/admin/login', (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin', 'login.html')));

// Multer / payload errors → JSON instead of an HTML stack trace.
app.use((err, req, res, next) => {
  if (err && err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'Image is too large (max 12MB).' });
  if (err) {
    console.error(err);
    return res.status(500).json({ error: 'Something went wrong.' });
  }
  next();
});

app.listen(PORT, () => {
  console.log(`Mikael — running on http://localhost:${PORT}`);
  console.log(`Back office:    http://localhost:${PORT}/admin`);
});
