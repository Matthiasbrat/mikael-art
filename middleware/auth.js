'use strict';

// Gate API routes: respond 401 JSON when there is no authenticated admin session.
function requireAuth(req, res, next) {
  if (req.session && req.session.userId) return next();
  return res.status(401).json({ error: 'Not authenticated' });
}

module.exports = { requireAuth };
