# Mikael — Artist Site & Back Office

A minimal artist portfolio and shop for **mikael-art.com**, with a private back
office where Mikael manages his paintings, prints, orders and inquiries.

Public storefront (gallery, shop, about, CV, contact) modelled on the clean,
gallery-style layout of torinashtunt.com. The back office is a custom admin
panel — Mikael's equivalent of the commerce/admin behind a Format site.

## What's included

**Storefront** (`/`)
- Home gallery of works (with a lightbox; sold pieces are labelled)
- Shop with add-to-cart for prints and available originals
- Cart + checkout that creates a real order
- About (bio), CV, and a contact form

**Back office** (`/admin`)
- Password-protected login (sessions)
- Dashboard: new orders, revenue, available/sold counts, unread inquiries
- Works: add / edit / delete paintings & prints, upload images, set price,
  mark available / sold / hidden, choose what shows in the gallery
- Orders: view each order, update status (new → paid → shipped → completed),
  cancel (which re-lists the reserved original)
- Inquiries: read & reply to contact-form messages
- Settings: site title, tagline, bio, contact details, currency; change password

## Run it locally

```bash
npm install
npm start
```

- Site:        http://localhost:3000
- Back office: http://localhost:3000/admin

On first run the database (`data.db`) is created and seeded with starter works.

### First login

A default admin is created on first run:

- **Username:** `mikael`
- **Password:** `changeme123`

Change the password immediately under **Settings → Security**, or set your own
before first run with environment variables (recommended):

```bash
ADMIN_USERNAME=mikael ADMIN_PASSWORD='a-strong-password' npm start
```

## Configuration (environment variables)

| Variable         | Default                    | Purpose                                  |
|------------------|----------------------------|------------------------------------------|
| `PORT`           | `3000`                     | Port to listen on                        |
| `SESSION_SECRET` | dev fallback               | **Set a long random value in production**|
| `ADMIN_USERNAME` | `mikael`                   | Seeded admin username (first run only)   |
| `ADMIN_PASSWORD` | `changeme123`              | Seeded admin password (first run only)   |
| `DB_PATH`        | `./data.db`                | SQLite database file location            |
| `NODE_ENV`       | —                          | Set to `production` to require HTTPS cookies |

## How selling works

The cart and checkout create an **order** in the database and reserve any
original painting so it can't be sold twice. No card is charged on the site —
Mikael confirms availability, shipping and payment by email (the usual way
original art is sold). Every order is visible in the back office with the
customer's details.

> Want real card payments later? The order flow is the integration point:
> swap the order-confirmation step to redirect to Stripe Checkout and mark the
> order `paid` on success. The data model already tracks `status` and
> `payment_method`.

## Tech

Node.js · Express · SQLite (better-sqlite3) · session auth (bcrypt) · multer
uploads. No build step, no framework — plain HTML/CSS/JS frontend.

## Deploy

Any host that runs Node and keeps a writable disk works (Render, Railway,
Fly.io, a VPS). Set the environment variables above, run `npm install`, and
start with `npm start`. Point `mikael-art.com` at the host and serve over HTTPS
(set `NODE_ENV=production`). Back up `data.db` and the `public/uploads/` folder —
that's all the content.
