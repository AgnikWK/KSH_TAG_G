# Phase 2 plan: Search SKU → Quantity → OK (Shopify)

## Context

Phase 1 is live at https://ksh-tag-g.vercel.app. Staff prepare a CSV by hand and the browser renders the tags.
Phase 2 removes the CSV step. Staff log in, scan or search a product, type a quantity and press **OK / Generate**.
The server reads live Shopify data (KSH price list, MRP, barcode, stock), saves a print log and returns the
expanded CSV and the print PDF from the **unchanged Phase 1 renderer**. Spec: PROMPT.md Prompt 2, docs/01 (Phase 2), docs/04, docs/05.

Already checked in this session:
- Shopify client-credentials token works, with scopes `read_products, read_inventory, read_locations`.
- The location, price list and products can be read.
- Shopify Dev MCP and Supabase MCP are connected. The Supabase `public` schema is empty.

Not needed: **EasyEcom API**. EasyEcom already syncs stock into Shopify, and we only read stock from Shopify, as information.

Decisions (defaults stand unless changed below): Vercel hosting (you deploy), same Label size / Horizontal-Vertical
picker as Phase 1, old products without MRP stay **Blocked "No MRP"** (no override), tag name = `ksh.tag_name`
metafield else title, owner is the only admin.

**CSV stays: Phase 2 adds a second way in and replaces nothing** (your instruction). This changes my earlier default:
- **Upload CSV needs no login** and doesn't call the server. It is the fallback, so it must keep working
  when Shopify, Supabase, login or the internet after page load is down. It works exactly as it does today.
- **The two ways connect both ways**:
  - On Search & print, **"Download list as CSV"** writes the list in the Phase 1 *input* format (ScanIdentifier,
    ProductName, Color, Size, MRP, OurPrice, Copies = Quantity). Staff can fix it in Excel (for example type a missing MRP
    for an old product) and print it from Upload CSV. The Blocked "No MRP" rule still holds inside the Shopify flow, and the
    CSV path is the deliberate manual route, as in Phase 1.
  - The expanded CSV from OK / Generate (one row per label, no Copies column) loads into Upload CSV as is.
- If Shopify or the DB is unreachable, Search & print shows a banner: "Shopify not reachable, use Upload CSV",
  with a link.

**Why ADMIN_USERNAME / ADMIN_PIN:** the app has login with no sign-up page. On first start it creates the first
admin from these values if no admin exists yet. Without them nobody could log in. After that, users are managed on
the admin Users page, and changing the env var no longer changes the PIN. The PIN is stored as text, so `00221` keeps
its leading zeros, and only its bcrypt hash goes into the database.

**DATABASE_URL and Supabase** (following the `supabase` and `supabase-postgres-best-practices` skills):
- We use Supabase **only as Postgres**. We don't use Supabase Auth or supabase-js: the spec wants username + PIN, and the
  browser never talks to the database. The Data API is never used.
- The tables go in a **private schema `ksh`** that isn't exposed to the Data API, with **RLS enabled on every table** as
  defense in depth and no grants to `anon`/`authenticated`.
- **The schema is applied through the Supabase MCP.** I'll iterate with `execute_sql`, run `get_advisors` until it's clean,
  then record the final SQL with `apply_migration` and commit the same file as `supabase/migrations/<ts>_ksh_init.sql`.
  Prisma is the typed client only (`prisma db pull` checks the schema matches). It never runs DDL.
- **Least-privilege runtime role** `ksh_app` (LOGIN, generated password, no DDL, no DELETE), created through the MCP:
  - USAGE on `ksh`
  - SELECT/INSERT/UPDATE on `users`
  - SELECT/INSERT on `print_jobs` and `print_job_items`
  - a policy per table for `ksh_app`
  The MCP can't show the `postgres` password, which this way is never needed.
- `DATABASE_URL` uses the **transaction pooler (port 6543)**, user `ksh_app.<project-ref>`, which suits Vercel serverless
  (the direct host is IPv6-only). The `pg` driver uses unnamed statements, so it is safe in transaction mode, and the pool is small (max 1-2 per
  function). I'll find the pooler host, check the login with a test query, then write it to `.env.local`.
- Schema choices: `bigint generated always as identity` keys, `timestamptz`, CHECK constraints (role in
  admin/staff, quantity 1-999, PIN hash present), unique username stored lower-case, and indexes on every FK plus
  `print_jobs(created_at desc)` for history.

---

## User flows

```mermaid
flowchart TD
  A[Open ksh-tag-g.vercel.app] --> W{Which way?}
  W -->|Upload CSV - no login, works offline| UP
  W -->|Search & print| B{Signed in?}
  B -- no --> L[Login: username + PIN]
  L -->|wrong PIN| L2[Error, tries left shown]
  L2 -->|5 wrong| LK[Locked 15 min]
  L2 --> L
  L -->|ok| S
  B -- yes --> S[Search & print]

  S --> Q[Scan barcode + Enter / type SKU / type title words]
  Q --> R{Server: resolve in Shopify}
  R -->|exact code| ADD[Item added to list, cursor jumps to its Quantity]
  R -->|title words| PICK[Result list: pick with arrows/Enter or click] --> ADD
  R -->|nothing| NF[Not found message, search box stays focused]
  R -->|already in list| DUP[Existing row highlighted, cursor to its Quantity]

  ADD --> ST{Data complete?}
  ST -->|yes| RDY[Ready: tag preview, MRP, our price, stock as info]
  ST -->|no KSH price / no MRP / no barcode / unknown type| BLK[Blocked + reason, never printed]

  RDY --> QTY[Type Quantity 1-999, Enter returns to search]
  QTY --> Q
  QTY --> LBL[Optional: Label size + Horizontal/Vertical]
  LBL --> GEN[OK / Generate - shows N products, M labels]
  GEN --> SRV{Server re-reads Shopify, validates}
  SRV -->|price/MRP changed since search| CHG[Show what changed, ask to confirm] --> GEN
  SRV -->|ok| LOG[Save print log: who, when, codes, quantities, label]
  LOG --> DL[Download print PDF + expanded CSV]
  DL --> PR[Print at Actual size / 100%]
  DL --> NEXT{Next batch?}
  NEXT -->|clear list| S

  R -->|Shopify / DB down| DOWN[Banner: use Upload CSV] --> UP
  RDY --> XCSV[Download list as CSV - Phase 1 input format] -->|edit in Excel if needed| UP
  DL -->|expanded CSV also loads| UP
  UP[Upload CSV - Phase 1 page, unchanged: drop CSV/xlsx, validate, preview, print PDF] --> PR
  S -.->|admin only| AD[Admin]
  AD --> USR[Users: add, disable, reset PIN, role]
  AD --> HIS[Print history: filter, open job, re-download PDF/CSV]
```

Engineering view of **OK / Generate** (the browser never decides prices):

```mermaid
sequenceDiagram
  participant B as Browser
  participant API as /api/print-jobs
  participant SH as Shopify Admin API
  participant DB as Postgres
  B->>API: {items:[{scanIdentifier, quantity}], label}
  API->>API: check session + role, quantities 1-999, total labels limit
  API->>SH: re-resolve every code (variants, KSH prices, stock)
  SH-->>API: live data
  API->>API: resolver -> RawRow -> validateRow(label) (Phase 1 code)
  alt any change vs. what the browser showed / newly blocked
    API-->>B: 409 {changes} (nothing saved)
  else ok
    API->>DB: insert print_job + items (snapshot of printed values)
    API-->>B: {jobId, labels, fileNames}
    B->>API: GET /api/print-jobs/:id/pdf and /csv
    API->>API: renderTagsPdf / toExpandedCsv from the snapshot
    API-->>B: files
  end
```

## Product / UX decisions

- **The scanner comes first.** The search box has focus and treats a scanner's code + Enter as an exact lookup.
  A unique match is added immediately and focus moves to that row's Quantity. Pressing Enter in Quantity goes back to search. A
  whole batch of 18 products can be done from the scanner and number keys alone.
- **Quantity starts empty and is required** (digits only, 1-999). It uses the same input rules as Phase 1's
  `CopiesInput`/`sanitizeCopiesInput`, so `0` is not allowed here. Stock is shown greyed next to it as information only.
- **Duplicate scans** don't create a second row. They highlight the existing row and focus its quantity.
- **Blocked items** stay in the list with a red reason badge. They don't count toward the total and are never sent to print.
  Generate is enabled when at least one Ready item exists and every Ready item has a quantity.
- **The layout mirrors Phase 1**: list on the left, preview of the selected item plus Label picker and actions on the right,
  stacked on phones. It reuses `TagPreview`, `LabelPicker` and `PrintGuide`.
- **Actions**: "Test print (1 each)" and "OK / Generate" (print PDF + expanded CSV). Both are logged (`kind = test | print`).
- **The draft list survives a refresh**: codes and quantities are kept in localStorage as a convenience, and data is re-fetched on load.
- **Re-download from history**: a job stores a snapshot of exactly what was printed, so admins can re-download
  the same PDF/CSV later. The Mfd date is the job's date.
- **Navigation**: header tabs `Search & print` (home, `/`), `Upload CSV` (`/upload`), and `Admin` (admins only), plus a user
  menu with Logout.

## Architecture (reuse first)

Reused unchanged from `src/core/tags`: `RawRow`, `validateRow`/`validationFor(label)` (`csv/validate.ts`),
`expandTags`, `toExpandedCsv`, `expandedCsvFileName`, `pdfFileName` (`csv/expand.ts`), `renderTagsPdf`
(`pdf/render-pdf.ts`), `createFontMetrics`, `LabelSpec`/`parseLabel`/`labelFileTag` (`label/label.ts`). UI pieces reused:
`TagPreview`, `LabelPicker`, `PrintGuide`, `CopiesInput` pattern, `AppHeader`, `Button`, `Badge`, `Toaster`, `downloadFile`.

New code:

| Area | Files | Notes |
|---|---|---|
| Resolver (pure, framework-free) | `src/core/shopify/{types,family,size-range,title,resolve}.ts` | Input is a normalised `ShopifyVariantData[]`. Output is `ResolvedItem { scanIdentifier, family, raw: RawRow, stock, blocked: string[], variantIds }`. Implements all docs/04 rules: family detection (SKU regex vs `KSH-Surplus` tag), one tag per colour, **highest** KSH fixed price, size range from in-stock sizes (else all) as `0M – 2Y` with an en dash, style-code word removal, colour title-case with `-1` stripped, new = `ksh.tag_name` metafield or title. Blocked reasons: "No KSH price", "No MRP", "No barcode", "Unknown product type". Covered by the existing lint boundary (no React/Next imports). |
| Shopify client (server-only) | `src/server/shopify/{token,graphql,queries,live,mock,fixtures,index}.ts` | Client-credentials token cached in memory and refreshed 5 min before expiry (or on 401). `fetch` to `/admin/api/2026-10/graphql.json`. Retries `THROTTLED` with backoff. **Query-only**: a guard rejects any document containing `mutation`. `getShopify()` returns the mock when `USE_MOCK_SHOPIFY=true`. Fixtures: `bt539cfe` (5 sizes, 280/280/280/282.10/280, no MRP), `15-M-PNT-MKI-26-Q20-HYS-11` (595/1190, stock 20), `1-MS-VC-26-Q56-WOS-11`. |
| Queries | `queries.ts` | From docs/04: variants by `barcode:`/`sku:`, then the old family re-queried by barcode; `priceList.prices` with `variant_id:` filters; title search with `products(query:"title:*…*")`; inventory `available` at the KSH location; `metafield(namespace:"ksh", key:"tag_name")`. **Every field and filter is checked with the Shopify Dev MCP (`learn_shopify_api` + `validate`) before use** (`barcodes`, not the deprecated `barcode`). |
| Env | `src/server/env.ts`, `.env.example` | Validated once and fails fast with a clear message. Keys: SHOPIFY_*, KSH_*, USE_MOCK_SHOPIFY, DATABASE_URL, DIRECT_URL, SESSION_SECRET, ADMIN_USERNAME, ADMIN_PIN. |
| Database | `supabase/migrations/<ts>_ksh_init.sql` (applied through the MCP), `prisma/schema.prisma` (`schemas = ["ksh"]`, client only), `src/server/db.ts` | Schema `ksh`. Tables `users` (username unique lower-case, pin_hash, role admin/staff, disabled, failed_attempts, locked_until, session_version, timestamps), `print_jobs` (user_id, kind test/print, label jsonb, item_count, label_count, created_at), `print_job_items` (snapshot: scan_identifier, product_name, color, size, mrp numeric(10,2), our_price int, quantity, family, variant_ids text[]). Prisma is pinned to the current version and uses `@prisma/adapter-pg`, checked against its docs. A single Prisma client is reused across requests. The hardening is listed in the Context section, and `get_advisors` must come back clean. |
| Auth | `src/server/auth/{pin,session,lockout,seed}.ts`, `src/proxy.ts` | `bcryptjs` for PIN hashes. Session = HS256 JWT (`jose`) in an httpOnly, Secure, SameSite=Lax cookie, 12 h, carrying userId, role and sessionVersion. Lockout: 5 failures, then a 15-min lock, as a pure tested function. Every route handler re-checks the user (not disabled, sessionVersion matches), so disabling a user or resetting a PIN signs them out. `proxy.ts` (Next 16's replacement for middleware) only does an optimistic redirect to `/login`, following `node_modules/next/dist/docs` data-security guidance. Seed on first login request if no admin exists. |
| API routes | `src/app/api/{health,auth/login,auth/logout,search,print-jobs,print-jobs/[id]/pdf,print-jobs/[id]/csv,admin/users,admin/users/[id]}/route.ts` | `health` reports whether the Shopify token, location, price list and DB are reachable (no secrets). `search?q=` returns `ResolvedItem[]`. `print-jobs` POST works as in the sequence above, with a limit of 2,000 labels per job. PDF fonts are read from `public/fonts` via `fs`, included with `outputFileTracingIncludes`. |
| Pages | `src/app/(app)/page.tsx` (Search & print, login), `src/app/upload/page.tsx` (current `TagStudio`, moved unchanged, **public**, excluded from the `proxy.ts` matcher), `src/app/login/page.tsx`, `src/app/(app)/admin/{users,history}/page.tsx`. "Download list as CSV" reuses the Phase 1 template column order (`TEMPLATE_CSV` in `csv/expand.ts`), with a round-trip test that `parseTagCsv` reads it back to the same rows. | `src/features/search-print/{components,hooks,state}`. The state is a pure reducer (add / dedupe / setQty / remove / blocked) with unit tests, like `studio-reducer`. |
| Config | `next.config.ts` | Remove `output: 'export'`. `start` → `next start`. `serverExternalPackages` added if Prisma needs it. |

## Milestones (each ends with `npm run check` green and a commit on branch `phase-2`)

1. **M0 Setup**: create the branch `phase-2`, `docs/06_PHASE2_PLAN.md` (this plan and both diagrams), `.env.example`, env validation, `next.config` change.
2. **M1 Resolver and mock**: `src/core/shopify` with unit tests for every docs/04 rule and every Blocked reason, plus the mock client and fixtures.
3. **M2 Live Shopify**: queries validated with the Dev MCP, token caching and throttle retry (tested with a stubbed `fetch`), and `/api/health`. Live check: the three known codes match docs/04.
4. **M3 Database and login**: the `ksh` schema, tables, RLS and `ksh_app` role through the Supabase MCP (iterate with `execute_sql`, `get_advisors` clean, then `apply_migration` and commit the SQL), Prisma client from `db pull`, `DATABASE_URL` tested and written to `.env.local`, seed admin `kshtag`, the login page, lockout, `proxy.ts`, logout.
5. **M4 Search & print**: the page, search API, generate API, print log, PDF/CSV downloads, Test print, and the price-change 409 flow.
6. **M5 Admin**: the Users page (add, disable, reset PIN, role) and Print history (list, filter by user and date, open job, re-download).
7. **M6 Finish**: move the Upload CSV page to `/upload` (public, unchanged), "Download list as CSV" and the Shopify-down banner, header nav, update the README (Dev Dashboard app, scopes, env vars, Supabase, Vercel env list), add DECISIONS_LOG `P2-*` entries, and make CI build without secrets (mock mode, no DB at build).

## Verification

- `npm run check` (typecheck, lint, format, Vitest) passes. New tests cover:
  - the resolver rules, with bt539cfe giving Color Red, Size `0M – 2Y`, OurPrice 282 and Blocked "No MRP"
  - the new family, with 15-M-PNT giving 595/1190
  - token cache and refresh, THROTTLED retry and the mutation guard
  - lockout timing, the session sign/verify and sessionVersion checks
  - the search-print reducer
  - generate producing a CSV byte-identical to the Phase 1 `toExpandedCsv` for the same rows, a page count equal to the quantity total, and a PDF barcode that decodes to the code (existing `tests/helpers/barcode-raster.ts`)
- **Live acceptance** (`npm run dev`, real credentials, checked in the browser with claude-in-chrome):
  - log in as `kshtag`
  - scan `15-M-PNT-MKI-26-Q20-HYS-11`: men's pant, 595 / 1190, stock 20; Qty 2 gives a CSV with 2 rows and a 2-page PDF identical to the Phase 1 output
  - `bt539cfe`: Red, `0M – 2Y`, 282, Blocked "No MRP"
  - 5 wrong PINs lock the account
  - `/api/health` is all green
  - the job appears in history and re-downloads
  - **CSV fallback**: `/upload` opens and prints the sample CSV while logged out. With a wrong `DATABASE_URL` and Shopify
    unreachable, Search & print shows the banner and Upload CSV still works. "Download list as CSV" and the expanded
    CSV both load into Upload CSV with the same tags
- `mcp__supabase__get_advisors` reports no security warnings. `next build` succeeds with `USE_MOCK_SHOPIFY=true` and no DB.
- Before merge: you add the Vercel env vars, check a Vercel preview deploy of `phase-2`, then merge to `main`.

---

## Changes made during the build (27 Nov 2026)

- **QR on every label size** (owner): no Code 128 tags any more; 51 × 32 is the default; bigger labels get the same QR design scaled. See DECISIONS_LOG P2-1.
- **Live suggestions while typing** (owner): code prefix + title words from Shopify after a short pause; ↑ ↓ + Enter or click to add; a scanner's code + Enter still adds directly. See P2-4, P2-5.
- `DIRECT_URL` was not needed: the schema is applied from `supabase/migrations/` through the Supabase MCP, not by Prisma.
- The store's new-SKU barcodes differ from docs/04 / the sample CSV (`15-M-PANT-…` not `15-M-PNT-…`); the live codes are used everywhere (P2-16).
