# KSH Tag Studio

Price tags with **QR codes** for the **Kids Surplus Hub (KSH)** offline store (Zebra GX430t, 300 dpi).

- **Search & print (Phase 2):** sign in → scan a tag or type a SKU / product name (live suggestions from Shopify while you type) → type the **Quantity** → **OK / Generate** → the print PDF and the expanded CSV download, and the job is saved in **History**. Name, colour, size range, MRP and our price come from Shopify, read again on the server at Generate (the browser never decides prices).
- **Upload CSV (Phase 1, fallback):** drop a CSV or Excel file → check the table and live preview → download the print PDF. Runs entirely in the browser with **no login**, so it keeps working if Shopify, the database or the server is down.

Every label size prints the same QR tag ("Classic" design): **51 × 32 mm (default)**, 100 × 50, 75 × 125 or custom; bigger labels get the same design scaled up.

## Run it locally

Requires Node.js 20.9+ (`.nvmrc` pins 22; built and tested with Node 26).

```bash
npm install          # once (also generates the Prisma client)
cp .env.example .env.local   # then fill it in (see "Settings")
npm run dev          # http://localhost:3000
npm run check        # typecheck + lint + format check + tests (run before every deploy)
npm run build && npm start   # production build on http://localhost:3000
```

No Shopify credentials yet? Set `USE_MOCK_SHOPIFY=true` to use the built-in demo data (bt539cfe, 15-M-PANT-…, 1-M-SHIRT-…).

## Setup (once)

### 1. Shopify Dev Dashboard app (read-only)

1. In the Shopify **Dev Dashboard** (same organisation as the store), create an app, give it the scopes **`read_products`, `read_inventory`, `read_locations`** and nothing else, and install it on `bp9qw7-1x.myshopify.com`.
2. Copy its **Client ID** and **Client secret** into `SHOPIFY_CLIENT_ID` / `SHOPIFY_CLIENT_SECRET`. The server gets an Admin API token with the client-credentials grant and refreshes it by itself. The app never writes to Shopify (queries only; mutations are refused in code).

### 2. Database (Supabase Postgres)

The tables live in a private schema `ksh` (not exposed to the Supabase Data API; RLS on). The SQL is in `supabase/migrations/` and was applied with the Supabase MCP. The app connects as the least-privilege role **`ksh_app`** (select/insert/update only, no DDL, no delete) through the **transaction pooler, port 6543**:

```
DATABASE_URL=postgresql://ksh_app.<project-ref>:<password>@aws-1-ap-northeast-1.pooler.supabase.com:6543/postgres
```

TLS is verified with the Supabase root CA bundled in `src/server/db/supabase-ca.ts`. To set up a new database: run the migration SQL, then `alter role ksh_app with login password '…'`.

### 3. First admin

On the first sign-in the app creates an admin from `ADMIN_USERNAME` / `ADMIN_PIN` (digits, 4–8, leading zeros count) if no admin exists yet. After that, manage users on **Users** (add, disable, reset PIN, role); changing the env values no longer changes anything.

## Settings (environment variables)

| Key | What |
| --- | --- |
| `SHOPIFY_STORE_DOMAIN`, `SHOPIFY_API_VERSION` | `bp9qw7-1x.myshopify.com`, `2026-10` |
| `SHOPIFY_CLIENT_ID`, `SHOPIFY_CLIENT_SECRET` | Dev Dashboard app (secret) |
| `KSH_LOCATION_ID`, `KSH_PRICE_LIST_ID` | KSH location and price list GIDs (docs/04) |
| `USE_MOCK_SHOPIFY` | `true` = demo data, `false` = live store |
| `DATABASE_URL` | Supabase transaction pooler URL for `ksh_app` (secret) |
| `SESSION_SECRET` | Long random string that signs the login cookie (secret) |
| `ADMIN_USERNAME`, `ADMIN_PIN` | First admin (used only while no admin exists) |

`.env.example` lists them all. `.env.local` is git-ignored.

## Deploy (Vercel)

1. Vercel → Project → **Settings → Environment Variables**: add every key above for **Production** and **Preview**.
2. Push the branch; Vercel builds it (`npm run build` = `prisma generate && next build`). `vercel.json` runs the functions in **Tokyo (`hnd1`)**, next to the database.
3. Open `/api/health` on the deployment: Shopify, KSH location, KSH price list and Database must all be ✓ (also shown on **Users → System status**).

Vercel's Hobby plan is not for commercial use (docs/05 D8).

## Using it in the store

**Search & print** (`/`)

1. Sign in with your username and PIN (5 wrong PINs lock the account for 15 minutes).
2. Scan a tag, or type a code or words of the name. While you type, **live suggestions from Shopify** appear (e.g. `bt5` → every bt5… style); ↑ ↓ then Enter, or click, to add one. A scanner's code + Enter is added straight away.
3. Type the **Quantity** (1–999) and press Enter to go back to the scanner. Stock is shown for information only.
4. Products with missing data are **Blocked** with the reason (No KSH price / No MRP / No barcode / Unknown product type) and are not printed.
5. Choose the label size, **Test print (1 each)**, scan the test tags at the POS, then **OK / Generate**. If Shopify changed since you added a product, nothing is printed: the app shows what changed and you confirm the new data.
6. Print the PDF on the Zebra at **Actual size / 100%**, paper = the label size you chose.

**History** (`/history`): every job (staff see their own, admins everyone's), with the products and a re-download of the identical PDF and CSV.

**Upload CSV** (`/upload`, no login): the Phase 1 page. Fallback: on Search & print, **List as CSV** downloads the list in this page's format (fix it in Excel if needed, e.g. type a missing MRP) and the expanded CSV from Generate loads here too.

## Code layout

```
src/
  app/                       Routes: / (Search & print), /upload, /login, /history, /admin/users, api/*
  proxy.ts                   Redirects signed-out visitors of signed-in pages to /login (Next 16 "proxy")
  core/tags/                 Tag pipeline (framework-free): csv · barcode (qr, code128) · label · layout · pdf · xlsx
  core/shopify/              Resolver: Shopify variants → tag rows (docs/04 rules), search syntax helpers
  core/print/                Search & print API types, list → CSV
  server/                    Server only: env, http, catalog (search/suggest/resolve), print-plan, print-jobs,
                             shopify/ (token, graphql, queries, live, mock, fixtures), auth/, db/
  features/search-print/     Search & print screen (SearchBar, ItemsTable, side panels, reducer, hook)
  features/tag-studio/       Upload CSV screen (Phase 1)
  features/admin/, auth/     History, Users, login form
prisma/schema.prisma         Typed client for the ksh schema (no Prisma migrations)
supabase/migrations/         The database schema (SQL)
tests/                       core/, shopify/, server/, features/, helpers/
docs/                        Spec (01–05), 06 Phase 2 plan, DECISIONS_LOG.md
```

## Build pack (spec)

| File | What it is |
| --- | --- |
| `PROMPT.md` | The prompts for Claude Code (Phase 1, then Phase 2) |
| `docs/01_PRODUCT_SPEC.md` | Who uses it, the workflows, what each phase must do |
| `docs/02_CSV_FORMAT.md` | The CSV the app reads and writes |
| `docs/03_TAG_DESIGN.md` | The original 75 × 125 line-barcode tag (replaced by the QR tag, see DECISIONS_LOG P2) |
| `docs/04_SHOPIFY_DATA.md` | Where every value comes from in Shopify, IDs, rules |
| `docs/05_DECISIONS.md` | Decisions already made, and open questions |
| `docs/06_PHASE2_PLAN.md` | Phase 2 plan and user flows |
| `docs/TEST_CODE/` | QR test tags and the design options for the 51 × 32 label |
| `reference/` | Python scripts and PNGs of the tags printed before the app |
