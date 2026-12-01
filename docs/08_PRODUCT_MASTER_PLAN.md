# Master plan: from KSH Tag Studio to a general label and code design product

**Written:** 1 December 2026, from the code at commit `26ce942` (branch `feature/template-studio`).
**Reader:** Claude Code, starting cold in the new repository, and the owner.
**Status:** planning. No product code has been written from this plan.

Read all of it before the first brainstorm. Read sections 0, 4 and 16 before every working session.

Every statement about intent carries one of these marks:

| Mark | Meaning |
| --- | --- |
| **[OWNER]** | The owner said this. Do not change it without asking. |
| **[PROPOSED]** | Claude's recommendation. The owner has not approved it yet. |
| **[OPEN]** | Needs a decision in the brainstorm (section 15). |
| **[FACT]** | Read from this code, the live database or official docs on 1 Dec 2026. Re-check anything external before building on it. |

---

## 0. Start here

1. **What this is.** A working, single-store price-tag app (KSH Tag Studio) becomes a product any business can use to design and print barcode, QR and price labels, with or without Shopify.
2. **Where work happens.** In a **new repository under the owner's personal GitHub account**, cloned from this code **[OWNER]**. The KSH repo stays the simple tool for the KSH store **[OWNER]**.
3. **Never touch KSH from the new repo.** No KSH database, Shopify app, Vercel project or secrets. Section 4 has the rules.
4. **First session is a brainstorm, not coding [OWNER].** Use section 15, record the answers in `docs/DECISIONS_LOG.md`, then start Phase 0.
5. **Working name:** "the product". The real name is **[OPEN]** Q1. It must not contain "KSH".

---

## 1. Vision

### 1.1 In the owner's words (tidied) **[OWNER]**

- "Any other company like us" that needs barcodes, or barcodes from Shopify, should be able to use it.
- Every company wants a different tag, so people design their own, "like Canva".
- A new merchant connects their own Shopify with a button or something very simple, and products then fill in automatically. The workflow must be smooth.
- It must be general purpose: QR and other barcode types, not one QR tag.
- It should be "a huge, good software" that is easy to access and can be operated by a **non-technical person**.
- It should look and feel like a complete, reliable product.
- It is to be **published**. The owner first said "sell", then "not sell, but publish". Free or paid is **[OPEN]** Q3.
- The simple KSH tool keeps running for the store.

### 1.2 One sentence **[PROPOSED]**

> Design any label, fill it from Shopify, a spreadsheet or by hand, and print codes that always scan, without needing a technical person.

### 1.3 What makes it worth using **[PROPOSED]**

1. **Codes that scan.** Bars and squares are whole printer dots with their white border protected, and bad codes are blocked before printing. This already exists and is the strongest asset. Never weaken it.
2. **A real designer**, not a form with a few options.
3. **Live data.** Prices are read again at print time, so a wrong price is not printed.
4. **Five minutes to the first label** for someone who has never seen it.
5. **Works without Shopify too.**

### 1.4 What it is not (for now) **[PROPOSED]**

Not an inventory system, a POS, a general graphics tool, or a way to change prices or stock in a shop. Read-only towards shops.

---

## 2. Users and what they can do

### 2.1 People **[PROPOSED]**

| Person | Situation | Needs |
| --- | --- | --- |
| **Shop owner** | Shopify or physical shop, not technical | Connect, pick a design, print |
| **Shop staff** | Counter or storeroom, often with a scanner | Scan or search, type a quantity, print. Cannot break the design |
| **Designer / listing person** | Prepares tags for the team | Full editor, templates, publish |
| **CSV user** | No Shopify; has Excel or another system | Upload, match columns, print |
| **Walk-in visitor** | Needs one QR or barcode now | Make and download it without an account |
| **Admin** | Runs a company workspace | Members, connections, company details, history |

### 2.2 What a user can do, and what they get **[PROPOSED]**

Priority: **P1** = needed to launch, **P2** = soon after, **P3** = later idea.

| # | The user wants to… | What they do | Output | Priority |
| --- | --- | --- | --- | --- |
| U1 | Make one QR or barcode quickly | Choose type, type the content, adjust size | PNG, SVG or PDF | P1 |
| U2 | Start from a ready design | Choose by industry and size, replace the logo | Own editable template | P1 |
| U3 | Design from nothing | Drag text, codes, shapes, logo and data fields | Saved template | P1 |
| U4 | Connect Shopify | Click **Connect Shopify**, approve | Products ready to search | P1 |
| U5 | Print from Shopify | Scan or search, quantity, template, print | Print PDF, saved job | P1 |
| U6 | Print from Excel or CSV | Upload, match columns, check, print | Print PDF, saved job | P1 |
| U7 | Type labels by hand | Fill a small table in the app | Print PDF | P1 |
| U8 | See problems before printing | Nothing: checks run by themselves | Plain-language errors with a fix | P1 |
| U9 | Test before a big run | **Test print (1 each)** | One label per product | P1 |
| U10 | Print the same again | History → reprint | Identical PDF | P1 |
| U11 | Invite staff | Email invite, or a PIN for shared shop devices | Member with a role | P1 |
| U12 | Protect designs | Draft → publish; staff only use published ones | Version history | P1 |
| U13 | Print on A4 sticker sheets | Choose a sheet, choose the start position | Sheet PDF | P1 |
| U14 | Print serial numbers | Prefix, start, count | Numbered labels | P2 |
| U15 | Print a whole collection | Choose a collection or filter | Bulk job | P2 |
| U16 | Print for a delivery | Choose a purchase order or transfer | Quantities filled in | P3 |
| U17 | Reprint only changed prices | Open the "price changed" list | Labels for those products | P2 |
| U18 | Check a label scans | Scan with the phone camera | Pass or fail | P2 |
| U19 | Print with no dialog | Choose the Zebra printer | ZPL to the printer | P2 |
| U20 | Payment QR (UPI) | Enter UPI ID and amount | Scannable payment code | P2 |
| U21 | QR whose link can change later | Edit the target | Dynamic QR with scan count | P3 |
| U22 | Other shops (WooCommerce, Sheets, API) | Connect | Same search and print | P3 |
| U23 | AI help with a design | Describe the label | Draft template to edit | P3 |

---

## 3. What exists today **[FACT]**

### 3.1 Stack

Next.js 16.4.6 (App Router; breaking changes, read `node_modules/next/dist/docs/`), React 19.3, TypeScript 6.0 (pinned), Tailwind 4, zustand, radix-ui, dnd-kit, zod 4, Prisma 7.10 (client only, no Prisma migrations), `pg`, pdf-lib + fontkit, bwip-js, exceljs, papaparse, jose, bcryptjs. Vitest. Node ≥ 20.9. About 18,300 lines in `src` and `tests`. **319 tests in 19 files passed on 1 Dec 2026**; lint, typecheck and build were not run that day.

### 3.2 Progress

| Part | State |
| --- | --- |
| Upload CSV/Excel (`/upload`, no login, browser only) | Done, live |
| Search & print (`/`), login, History, Users | Done, live |
| Template Studio M0–M4: golden tests, core, editor, dynamic text, gallery, 5 built-ins, picker in Upload CSV | Done on `feature/template-studio` |
| M5: database, API, permissions, templates in Search & print, History | **Not started** |
| M6: Playwright, performance, accessibility | **Not started** |
| M7: real printer tests and release | **Not started** |

Templates are saved **only in the browser's `localStorage`** today. They are not shared, backed up or available on another device. `/templates` and `/upload` need no login. `docs/07_TEMPLATE_STUDIO.md` is the detailed Template Studio plan.

### 3.3 Architecture to keep

```
Template (JSON, mm) + one record ──compile()──> DrawOp[] ──> PDF (pdf-lib)
                                                         ├─> SVG preview
                                                         └─> editor canvas
```

One list of drawing instructions feeds every output, so the screen and the paper match.

| Folder | What it holds |
| --- | --- |
| `src/core/tags` | CSV/XLSX, validation, barcodes, label geometry, layouts, PDF. Framework-free (lint-enforced) |
| `src/core/templates` | `schema`, `fields`, `tokens`, `compile`, `checks`, `builtins`, `geometry` |
| `src/core/shopify` | KSH rules: variants → printable tags |
| `src/server` | env, http, auth, db, Shopify client, catalog, print plan and jobs |
| `src/features` | `template-editor`, `templates`, `tag-studio`, `search-print`, `admin`, `auth` |
| `tests` | core, server, shopify, features, plus raster and decode helpers |

### 3.4 Important details of the current design

- **Template document:** `schemaVersion: 1`, name, label, up to 150 elements, 300,000 characters. Elements: `text`, `code` (QR, Code 128, EAN-13), `line`, `rect`, `image` (embedded black-and-white PNG only). Rotation in 90° steps. `showIf` hides an element when a field is empty.
- **Placeholders:** `{{field}}` or `{{field|format}}`. Fixed formats, **no expressions and no eval**. Extra file columns are `x:ColumnName`.
- **Fixed fields:** scanIdentifier, productName, color, size, mrp, ourPrice, youSave, savePercent, mfd.
- **Codes:** whole 300 dpi dots; QR ≥ 5 dots and 4-square border; Code 128 ≥ 3 dots and 10-module border; EAN-13 ≥ 4 dots.
- **Publish gate:** exact scan code, MRP and Our price are required; warnings for typed prices and missing Indian legal lines; tested against normal, old-style and "long values" samples.
- **Print safety:** Generate reads Shopify again on the server. Any difference returns 409 and prints nothing until the user accepts. Jobs store a snapshot.
- **PDF speed:** each distinct tag is drawn once as a PDF Form XObject and placed per copy (2,000 labels in about 2 s).

---

## 4. Separation and safety (mandatory)

### 4.1 Target **[PROPOSED]**; separate repo is **[OWNER]**

| | KSH tool | New product |
| --- | --- | --- |
| Code | Company GitHub repo, `main`, bug fixes only | New personal repo |
| Database | Existing Supabase project | **New Supabase project**; a separate organization is cleaner; a new login is not required |
| Hosting | Existing Vercel project, if any | New Vercel project |
| Shopify | Existing organization app | New **public** app in a Partner organization |
| Secrets | KSH `.env.local` | Fresh values, never copied |

Why not share: KSH tables have no company column, so customers' data would mix; a mistaken migration could stop the store printing; and the existing Shopify login cannot reach other merchants (section 7).

### 4.2 Rules for Claude Code in the new repo

1. Before any database or Supabase MCP action, print the project reference and confirm it is the **new** project. If it is KSH's, stop.
2. Never ask for, copy or read KSH's `.env.local` or `.mcp.json`.
3. Never call the KSH store. Use mock data or a Shopify development store.
4. No secret in code, docs, commits, logs or chat.
5. Three environments: local, staging, production. Local never points at production.
6. Live migrations, production deploys and Shopify review submission need the owner's explicit OK each time.
7. Do not commit or push unless the owner asks.

### 4.3 Making the new repo

**[FACT] Cloning from GitHub today does not give you this work.** `feature/template-studio` exists only on the owner's PC: it has not been pushed to either remote. The `personal` remote's `main` is at an older commit (`eae3056`). Clone from the local folder instead.

Commit this document first, or it will not be in the clone. Then, in PowerShell:

```powershell
git clone --no-local --single-branch -b feature/template-studio C:\Agnik\Projects\ksh-tag-studio C:\Agnik\Projects\<new-name>
cd C:\Agnik\Projects\<new-name>
git remote remove origin
git config user.name  "<personal GitHub name>"
git config user.email "<personal GitHub email>"
git branch -m main
git remote add origin https://github.com/<personal-account>/<new-repo>.git
```

A clone copies committed files only, so `.env.local` and `.mcp.json` (both git-ignored) stay behind. That is what we want.

**History [OPEN] Q11:** the old commits contain company details and the company's commit identity. For a public repo, start with a clean history after the sanitising step. For a private repo, keeping history is useful.

```powershell
git checkout --orphan clean-start
git add -A
git commit -m "Start from KSH Tag Studio template work"
git branch -D main
git branch -m main
```

### 4.4 Sanitise before the first push

| Remove or replace | Where |
| --- | --- |
| Store domain, location ID, price list ID | `.env.example`, `README.md`, `docs/04_SHOPIFY_DATA.md`, `src/server/shopify/fixtures.ts`, tests |
| Company name, phone, email | `draw-ops.ts` (`FOOTER_*`), `qr-tag-layout.ts` (`STORE_NAME`, `QR_TAG_MFG`, `QR_TAG_ORIGIN`), `builtins.ts` |
| Real SKUs and prices | `public/samples`, `samples/`, `checks.ts` samples, `tests/` |
| KSH documents and scripts | `docs/01–06`, `docs/TEST_CODE`, `PROMPT.md`, `reference/`, `scripts/make-qr-*` (move to `docs/archive` in a private repo, delete for a public one) |
| Names | package name, cookie `ksh_session`, JWT issuer, `localStorage` prefixes, schema `ksh`, role `ksh_app`, `kshPrisma` |

A pattern scan of git history for common Shopify tokens, database URLs with passwords and JWT-style keys found nothing on 1 Dec 2026. It was not a full secret scanner, so run gitleaks or similar before making anything public.

---

## 5. How Supabase is connected today **[FACT]**

### 5.1 Current connection

```
Browser ──HTTPS──> Next.js server (Vercel, Tokyo hnd1)
                      │ Prisma 7 + @prisma/adapter-pg
                      │ role ksh_app, transaction pooler :6543, pool max 3
                      │ TLS checked with the bundled Supabase root CA
                      ▼
              Supabase Postgres (ap-northeast-1), private schema "ksh"
```

- **Supabase is used only as Postgres.** No Supabase Auth, Storage, Realtime, Edge Functions or Data API. The browser never talks to Supabase.
- Connection code: `src/server/db/index.ts`, `src/server/env.ts` (`DATABASE_URL`), `src/server/db/supabase-ca.ts`.
- Schema: `supabase/migrations/20261127120000_ksh_init.sql`. `prisma/schema.prisma` mirrors it by hand. The live database records the same migration as version `20261127055123`, so the file and live version numbers differ.
- `.mcp.json` connects **Claude Code** to the Supabase project for development. **The app does not use MCP.** The same is true for Shopify: MCP is a developer tool.

### 5.2 Live check, 1 Dec 2026 (read-only)

| Table | RLS | Purpose |
| --- | --- | --- |
| `ksh.users` | on | username, PIN hash, role, lockout, session version |
| `ksh.print_jobs` | on | who, label, counts, time |
| `ksh.print_job_items` | on | snapshot of every printed product |

`ksh_app` can log in, cannot bypass RLS, and has SELECT/INSERT on all three tables and UPDATE only on `users` (no DELETE). The security advisor reported no findings.

### 5.3 Why it cannot serve many companies

- No workspace column; policies are `using (true)` for the app role.
- Usernames are unique for the whole system.
- `print_job_items` requires MRP and price above 0 and a family of `old` or `new`.
- One store, one location and one price list come from environment variables.
- One time zone, `Asia/Kolkata`, in `src/server/time.ts`.

### 5.4 New Supabase setup **[PROPOSED]**

| Service | Use |
| --- | --- |
| Postgres | Main data, private schema `app` |
| Auth | Email code/link and Google sign-in |
| Storage | Logos, uploaded files, generated PDFs (private buckets, path starts with the workspace id) |
| Cron or Queues | Token refresh and clean-up jobs |
| Realtime, Edge Functions | Not at first |

Keep Prisma, server-only database access, least privilege and verified TLS. Read the current Supabase docs and changelog before writing any of this. Never authorise from `user_metadata`.

Free-plan limits reported by secondary sources (2 active projects, pause after a week idle; Pro about $25/month) must be checked on supabase.com/pricing. A paused database would take customers offline, so production needs a plan that does not pause.

---

## 6. New data model **[PROPOSED]**

### 6.1 Tables

| Table | Main columns | Notes |
| --- | --- | --- |
| `workspaces` | name, slug, country, currency, locale, time_zone, plan, settings | One company |
| `members` | workspace, auth user, role, status | Roles in 6.3 |
| `invites` | workspace, email, role, token hash, expiry | |
| `shop_devices` | workspace, name, token hash | Shared shop computer |
| `device_users` | workspace, name, PIN hash, lockout | PIN unique per workspace; reuse `auth/rules.ts` |
| `brand_kits` | workspace, logo, company lines, legal lines | Replaces hard-coded company text |
| `connections` | workspace, provider, shop id, status, scopes, encrypted tokens, expiries | One row per shop |
| `oauth_states` | nonce hash, workspace, expiry | One-time use |
| `field_sets` | workspace, fields (id, label, type) | Section 8.2 |
| `field_mappings` | connection or file type, source → field, rules | |
| `templates` | workspace, name, status, draft doc, revision, published version | |
| `template_versions` | template, number, doc, author, date | Immutable |
| `printer_profiles` | workspace, name, dpi, max width, media, offsets | |
| `print_jobs` | workspace, actor, source, template version, printer profile, counts | |
| `print_job_items` | job, position, quantity, `values` jsonb, source ids | Generic snapshot |
| `webhook_events` | provider, event id, topic, received, processed | Duplicate protection |
| `audit_log` | workspace, actor, action, target, time | |
| `usage_counters` | workspace, month, labels printed | Limits or billing |

### 6.2 Isolation (the most important technical rule)

- Every customer table has `workspace_id not null`, an index starting with it, and RLS **on and forced**.
- The server takes the workspace from the verified session, never from a request body.
- Each request runs in a transaction that sets `set_config('app.workspace_id', $1, true)`. The setting is transaction-local, so it is safe with the transaction pooler. Policies compare `workspace_id` with it, and a missing setting matches nothing.
- Child tables carry `workspace_id` too and use composite foreign keys, so a child cannot point at another company's parent.
- Runtime role: no DDL, no BYPASSRLS. Migrations use a different role.
- Webhooks and cron have no signed-in user, so they first find the workspace through a narrow, separately tested lookup.
- **Required test:** two workspaces, and every table and every API route is tried across the border. All attempts must fail. This runs in CI.

### 6.3 Roles

| Action | Owner | Admin | Designer | Staff |
| --- | --- | --- | --- | --- |
| Billing, delete workspace | ✓ | | | |
| Members, connections, settings | ✓ | ✓ | | |
| Create and edit templates | ✓ | ✓ | ✓ | |
| Publish templates | ✓ | ✓ | **[OPEN]** Q8 | |
| Print from published templates | ✓ | ✓ | ✓ | ✓ |
| History | all | all | all | own |

### 6.4 Token encryption

Encrypt access and refresh tokens in the application (AES-256-GCM, key id stored with the data, key in the host's secret store). Never return or log them. Plan key rotation from the start.

---

## 7. Shopify connection

### 7.1 Why today's method cannot be reused **[FACT]**

The app uses the **client-credentials grant**, which works only for stores in the app's own Shopify organization. Other merchants need a **public app**. Custom distribution is limited to one store (or stores of one Plus organization).

Checked on shopify.dev on 1 Dec 2026. **Re-check each before building:**

| Rule | Consequence |
| --- | --- |
| Distribution method cannot be changed after selection | Choose **Public** |
| Public apps need App Store registration (one-time $19 per Partner account) and Shopify review | Plan time for review |
| Install must start on a Shopify surface; **the app must not ask for a shop domain** | No "paste your store URL" box |
| OAuth must be the first step after install or reinstall | No sign-up screen before it |
| App Store apps must use Shopify billing if they charge | No separate payment for Shopify merchants |
| Expiring offline tokens required (1 h access, refresh token 90 days) | Request with `expiring=1`; store both encrypted |
| IP allowlist required for public apps | Vercel's addresses change: allow the host's ASNs + countries (max 10 each), or use static IPs |
| Mandatory webhooks: `customers/data_request`, `customers/redact`, `shop/redact`; invalid HMAC → 401 | Needed even though we store no customer data |
| Non-embedded apps use the authorization code grant; embedded apps use token exchange | See 7.2 |
| Revenue share 0% on the first $1M lifetime for most developers, plus a 2.9% processing fee | Only if paid |

### 7.2 Standalone or inside Shopify admin **[PROPOSED]**, confirm in Q4

**Standalone website first, with Shopify as one connector.** CSV users and shop staff without Shopify logins can then use the same product. Embedding can be added later.

If embedding is added, three current choices must change: `X-Frame-Options: DENY` in `next.config.ts` (use a per-shop `frame-ancestors` policy), the `SameSite=Lax` session cookie (use Shopify session tokens), and the same-origin check in `src/server/http.ts`.

### 7.3 Merchant flow **[PROPOSED]**

**A. Starts on our website**

1. Sign up, choose **Shopify** as the product source.
2. **Connect Shopify** opens our App Store page.
3. **Install**, then approve read-only access.
4. Back in the app, confirm "Connect *Shop name* to workspace *X*?".

**B. Starts in the Shopify App Store**

1. **Install** and approve.
2. Sign in or create an account. A workspace is prepared with the shop's name, currency and time zone.
3. Connected.

**Both end on one confirmation screen:** location, price source and field mapping already guessed, with a real product shown as a label. One button: **Looks right**.

**Linking rule:** an installed shop may join a workspace only after the signed-in user confirms in the same browser session that completed OAuth. Matching on email alone is not enough. A shop belongs to one workspace at a time.

### 7.4 Server steps

1. Receive the install request with `shop`; check HMAC and the strict `*.myshopify.com` pattern.
2. Create a random `state`, store its hash, set a signed cookie, redirect to Shopify.
3. On the callback check HMAC, `state` (single use, short life), shop and granted scopes.
4. Exchange the code with `expiring=1`; encrypt and store.
5. Read shop name, currency, time zone and locations; register webhooks.
6. **Refresh:** one refresh at a time per shop (database row lock). Every refresh returns a new refresh token; save it before use. On a network error retry promptly with the same token. On 401, mark "Needs reconnecting". Refresh idle shops before 90 days. Do not acquire and refresh at the same time.
7. **Uninstall:** delete tokens at once; keep templates and history according to the retention policy; `shop/redact` deletes shop data.

### 7.5 Permissions and what we read

Scopes: `read_products`, `read_inventory`, `read_locations`. Keep the "refuse any mutation" guard in `graphql.ts`.

| Need | Source | Note |
| --- | --- | --- |
| Name, vendor, type, tags | product | |
| SKU, options | variant | |
| Barcode | `barcodes` | `barcode` is deprecated in API 2026-10 |
| Price, compare-at price | variant, or a chosen price list | KSH uses a price list; most shops will use the variant |
| Stock | inventory level at a location | Information, or suggested quantity if the user turns it on |
| Custom values | chosen metafields | Validate fields with the Shopify Dev MCP |

Keep: code lookup, title search, live suggestions, scanner safety, throttling retries and the **re-check at print time**.

### 7.6 Product rules

KSH's special logic (old styles grouped by colour, size ranges, highest price) is a **profile**, not the default.

- **Default:** one variant = one label.
- **Optional grouping:** by product, by option (for example colour), or by shared barcode, with a rule for price (lowest, highest, show range).
- **Missing barcode:** explain it, and offer SKU as the code if the user agrees. Never invent an EAN or UPC number: those must be licensed from GS1.

### 7.7 Connector interface

`ShopifyReader` becomes a `ProductSource`: `search`, `suggest`, `findByCode`, `readForPrint`, `fields`, `health`. CSV, manual entry, WooCommerce and Google Sheets later implement the same interface.

---

## 8. General core: what must change

### 8.1 KSH assumptions to remove

| Today | Where | Becomes |
| --- | --- | --- |
| Fixed fields and `TagData` | `core/tags/types.ts`, `core/templates/fields.ts` | Generic record + field set |
| ₹ and whole-rupee rounding | `draw-ops.ts`, `validate.ts`, `fields.ts`, xlsx, UI | Currency and locale per workspace; decimal-safe money |
| MRP ≥ price required | `validate.ts`, `checks.ts` | Optional rule pack (India retail) |
| `old` / `new` layout | `types.ts`, `validate.ts`, resolver | KSH profile only |
| 300 dpi constant `DOT_MM` | `code128.ts`, used across the core | Printer profile passed into compile |
| 104 mm maximum width | `label.ts` | From printer profile |
| Zebra GX430t text | `config/site.ts`, print guide | Chosen printer |
| Store and legal text | `draw-ops.ts`, `qr-tag-layout.ts`, `builtins.ts` | Brand kit fields |
| India time zone | `server/time.ts` | Workspace time zone |
| DejaVu Sans only | fonts, metrics, PDF | Font library |
| Classic layouts in code | `qr-tag-layout.ts`, `fitted-layout.ts`, `tag-layout.ts` | Templates; keep code and goldens until replaced |

### 8.2 Field system

- Types: text, number, money, date, URL, boolean, image.
- Standard ids: `code`, `sku`, `name`, `price`, `comparePrice`, `variant`, `vendor`, `category`, `stock`, `batch`, `expiry`, `serial`. Any custom field can be added.
- Built-in values: today, print date, page number, serial counter, workspace fields, brand lines.
- Derived values from a fixed list: discount amount, discount percent, unit price, date + N days. **No free expressions, no eval.**
- Empty-value handling: hide the element, hide prefix and suffix, or print a fallback.
- A missing field at print time is an error naming the label and the fix.

### 8.3 Template schema version 2

Add printer profile or dpi, sheet layout, font id, more symbologies, human-readable text options, colour mode, greyscale rules and brand-asset references. Use the existing `MIGRATIONS` mechanism in `schema.ts`; **version 1 documents must keep opening**, and tests must prove it. Old jobs keep the version they used.

### 8.4 Checks become rule packs

| Pack | Rules |
| --- | --- |
| **Always on** | Code fits, whole dots, quiet zone, valid content, inside the label, fields exist |
| **Scan code** | A code holds exactly the chosen scan field (needed for POS labels) |
| **India retail** | MRP, "Incl. of all taxes", manufacturer/marketer, country of origin (warnings, not legal advice) |
| **Food** (later) | Batch, expiry |
| **GS1** (later) | Application identifiers, check digits |

---

## 9. Barcodes and QR **[PROPOSED]**

bwip-js already supports these. Check exact names and options in the installed version. Minimum sizes must come from the relevant standard and from real print tests.

| Type | Used for | Input rule | Phase |
| --- | --- | --- | --- |
| QR | Everything | Length by error correction | Exists |
| Code 128 | SKU | Printable ASCII | Exists |
| EAN-13 | Retail | 12–13 digits, check digit | Exists |
| EAN-8, UPC-A, UPC-E | Retail | Digits, check digit | 4 |
| Code 39, Code 93 | Industry | Limited characters | 4 |
| ITF-14 | Cartons | 14 digits | 4 |
| GS1-128 | Logistics | Application identifiers | 4 |
| Data Matrix, GS1 Data Matrix | Small items, pharma | Text / AIs | 4 |
| PDF417, Aztec | Documents, tickets | Text | 4 |
| Codabar, ISBN, Micro QR | Special | Per type | Later |
| GS1 Digital Link QR | Retail 2D | GTIN + URL | Later |

**QR content builders:** URL, text, Wi-Fi, contact, phone, email, WhatsApp, location, UPI payment.

Technical changes:

- `MatrixOp` is square (`n × n`). PDF417 and rectangular Data Matrix need rows × columns and non-square modules.
- A registry per type: encode, validate, minimum dots, quiet zone, human-readable text, example, plain-language help. UI, checks and renderer all read it.
- Keep decode tests: rasterise every type at 203, 300 and 600 dpi and read it back with ZXing. **ZXing does not read every type in the list;** where it cannot, use another decoder or real scans, and say so in the test.
- A **"Which code should I use?"** helper: "sold in shops", "internal SKU", "open a web page", "carton", "take payment".

---

## 10. Printing

| Output | Phase | Note |
| --- | --- | --- |
| PDF, one label per page | Exists | Keep the Form XObject reuse |
| PDF on A4/Letter sheets | 4 | Presets, start position, printer offset |
| PNG, SVG | 4 | Single codes and labels |
| Printer profiles 203/300/600 dpi | 1 | Changing dpi must re-run all checks |
| ZPL | After launch | Server-made ZPL compared with the PDF |
| Direct print | After launch | Zebra Browser Print or QZ Tray; compare licences first |

**Calibration wizard:** print a test label with a ruler and codes; the user reports the measured size and scan result; the profile saves offset and scale. Wrong scaling ("fit to page") is the most common user mistake, so the print guide must show it with pictures.

**Languages:** DejaVu covers Latin text but not Hindi. Devanagari, Arabic and similar scripts need **text shaping**. Current measurement adds glyph widths, which is not enough. Make a short technical spike (Phase 4) before promising any such language. Check each font's licence for PDF embedding.

---

## 11. Experience for non-technical people **[OWNER]: it must be operable by them**

### 11.1 Rules **[PROPOSED]**

1. Plain words. "Scan code", not "ScanIdentifier"; "White border", not "quiet zone".
2. Every error says what is wrong, where, and one button that fixes it.
3. Nothing is empty: demo data and a ready template from the first screen.
4. Safe by default: undo, autosave, drafts, confirm before big runs.
5. Simple mode first (change text, logo, size, fields); the full editor is one click away.
6. Keyboard and scanner work everywhere; large targets on print screens.
7. Accessible (target WCAG 2.2 AA).
8. Editing needs a desktop; search, print and templates work on a phone or tablet.

### 11.2 Screens

| Screen | Content |
| --- | --- |
| Public home | What it does, try without an account |
| Quick code maker | One QR or barcode, download |
| Sign up / sign in | Email code, Google |
| Onboarding | 4 questions: what you sell, source, label size, printer |
| Home | Print, design, recent jobs, setup checklist |
| Print | Source tabs (Shopify, File, Type), list, preview, print |
| Templates | Ready-made, published, drafts; search by size and industry |
| Editor | Existing editor, improved |
| History | Jobs, filter, reprint |
| Connections | Shopify status, last check, reconnect |
| Settings | Company, brand kit, printers, fields, members, privacy, plan |
| Help | Short guides, printer setup, "my code does not scan" |

### 11.3 First five minutes (measured in testing)

Sign up → choose business type → connect Shopify or upload a file → see a real product on a good label → test print. **Target: 4 of 5 outside testers finish unaided in 5 minutes.**

### 11.4 Editor improvements after the existing features

Fonts, real-size preview, live data switcher, brand kit, style presets, smart resize to another label size, template variables for company lines, comments for teams (later), AI draft (later). **Keep the own-SVG canvas:** Konva, Fabric and pdfme were rejected because a second renderer can differ from the print.

---

## 12. Non-functional requirements **[PROPOSED]**

| Area | Target |
| --- | --- |
| Print speed | 2,000 labels under 5 s |
| Editor | Dragging at 60 fps with 100 elements; re-layout under 8 ms |
| Search | Suggestions under 800 ms (p95) |
| Large jobs | Move PDF making to a background job above a measured limit |
| Availability | 99.5% to start; code maker and file printing work when Shopify is down |
| Backup | Daily, plus a restore actually tested |
| Security | Isolation tests, encrypted tokens, rate limits, CSP, dependency audit, OWASP review before launch |
| Uploads | Size and row limits; PNG/JPG re-encoded; no SVG; spreadsheet formulas not executed; CSV export safe from formula injection |
| Privacy | No customer data from Shopify; policy; export and delete workspace |
| Monitoring | Error tracking, uptime check, failed webhook and token alerts; no secrets or product data in logs |
| Browsers | Current Chrome, Edge, Safari, Firefox; printing verified on Chrome and Edge, Windows and Mac |

---

## 13. Phases

Rough estimates for one developer with Claude Code. They are not promises.

| Phase | Work | Done when | Estimate |
| --- | --- | --- | --- |
| **0 Foundation** | Clone, sanitise, rename, new projects, CI, 3 environments | Builds and tests pass; a search for KSH names and IDs finds only the archive/profile; no old secret exists | 2–3 days |
| **1 General core** | Sections 8 and printer profiles | Shoe shop, grocery and KSH-profile samples all print; v1 templates open; goldens unchanged for the KSH profile | 1–2 weeks |
| **2 Accounts and data** | Supabase Auth, workspaces, roles, PIN devices, templates, versions, history, storage (includes old M5) | Isolation suite passes; same template on two computers; reprint identical after an edit | 2 weeks |
| **3 Shopify** | Section 7 | A fresh development store prints in under 5 minutes; refresh, uninstall and reconnect tested; print-time re-check works | 2 weeks |
| **4 Codes and output** | Sections 9 and 10, quick code maker | Every type passes automatic decode or a recorded real scan | 1–2 weeks |
| **5 Finish** | Onboarding, gallery (20+ templates), help, monitoring, Playwright, accessibility, privacy (includes old M6) | 4 of 5 outside testers succeed; no open critical bug | 2 weeks |
| **6 Launch** | Printer tests (old M7), Shopify review, website | Listed and live | 1–2 weeks + review |

Total about 9–12 weeks plus review time. **If it slips, cut in this order:** PDF417/Aztec, GS1-128, serial numbers, simple mode extras, fonts beyond a small set. **Never cut:** isolation tests, print-time re-check, decode tests, backups.

Start the Shopify Partner account and App Store requirements check in Phase 0, because they have waiting time.

**After launch:** ZPL and direct printing, bulk by collection, price-change list, phone scan check, WooCommerce, Google Sheets, public API, embedded Shopify view, dynamic QR, AI draft, KSH moving onto the product.

---

## 14. Risks

| Risk | What it causes | Protection |
| --- | --- | --- |
| Data leak between companies | Loss of trust, legal trouble | 6.2 before any outside user |
| New repo touches KSH live systems | Store stops printing | Section 4 |
| Shopify rejects the app | Launch delay | Requirements checklist in Phase 3, `app-store-review` check |
| Codes do not scan on other printers | Product fails at its main job | Dot rules, dpi tests, calibration, several real printers |
| Print scaling errors | Wrong sizes | Calibration and picture guide |
| Scope too large | Never launches | P1 list only until launch |
| Shopify rules change | Connection breaks | Re-check before each phase; watch the changelog |
| Price or legal text wrong | Customer complaint | Re-check at print, rule packs, clear disclaimer |
| Dependency on one person | Slow support | Help pages, error monitoring, clear docs |
| Low memory on the dev PC | Dev server stops | Run the dev server only while testing; Playwright with one worker |

---

## 15. Brainstorm agenda for the first session

Ask these in small groups, give the recommendation, and write the answers in `docs/DECISIONS_LOG.md`.

| # | Question | Recommendation |
| --- | --- | --- |
| Q1 | Product name and domain? | Short, available as .com or .in, no "KSH", no "Shopify" |
| Q2 | Shopify only, or anyone with a file too? | Both; Shopify is the main path |
| Q3 | Free, paid, or free first? | Free beta, decide pricing after 10 active shops |
| Q4 | Standalone website or inside Shopify admin? | Standalone first |
| Q5 | India first or worldwide? | India first; currency and language flexible from the start |
| Q6 | Which printers must work on day one? | Zebra 203/300 dpi and A4 sheets; list what testers own |
| Q7 | Which industries get templates first? | Clothing, grocery, cosmetics, jewellery, general SKU |
| Q8 | May designers publish, or only admins? | Workspace setting, admins only by default (KSH rule today) |
| Q9 | Public quick code maker without login? | Yes: useful and brings visitors |
| Q10 | Sign-in methods? | Email code + Google; PIN for shop devices |
| Q11 | Public or private repo; keep git history? | Private, keep history. If public: clean history |
| Q12 | Monthly budget for hosting and services? | Decide before Phase 2; list real prices then |
| Q13 | Who are the first 3–5 outside testers? | One Shopify clothing shop, one shop without Shopify, one shop with A4 sheets |
| Q14 | Must KSH get custom templates before the product is ready? | Only if the store needs it; then finish M5–M7 in the KSH repo |
| Q15 | Languages on labels and in the app? | English app; label languages after the shaping spike |
| Q16 | Where may customer data be stored? | Pick the region closest to the first users and state it in the privacy policy |

Also brainstorm: the one thing people should remember about this product; what a non-technical person found hard in the KSH app; which competitors to study (**no competitor research has been done yet**); and what success looks like in 3 and 12 months.

---

## 16. Working rules for Claude Code

**Before coding**

1. Read `AGENTS.md`, this file, `docs/07_TEMPLATE_STUDIO.md` and `docs/DECISIONS_LOG.md`.
2. Read the relevant guide in `node_modules/next/dist/docs/` before writing Next.js code.
3. Use the Shopify Dev MCP for Shopify fields and rules, and Supabase docs for Supabase. Do not rely on memory.
4. One phase at a time: short plan → owner's OK → build → show.

**Code rules that must not break**

1. `src/core` stays free of React, Next and browser code.
2. One renderer: screen = PDF. No second drawing engine.
3. Codes are whole printer dots with their white border.
4. No expressions or `eval` in templates. No SVG uploads. No remote images in templates.
5. The browser never decides prices for connected shops.
6. Workspace id comes from the session only.
7. Published template versions and print snapshots never change.
8. `npm run check` and `npm run build` pass before a phase is called done. Report failures honestly.

**Useful facts learned while building KSH**

- Import `bwip-js/browser` everywhere; the main export does not resolve in TypeScript.
- Embed fonts whole (`subset: false`); pdf-lib's subsetter has glyph bugs and the ₹ sign must not break.
- Prisma is only the typed client. SQL migrations are the source of truth, and `schema.prisma` must match.
- The pooler needs a small pool. `sslmode` in the URL overrides the CA setting, so it is removed in code.
- `proxy.ts` is Next 16's middleware and only redirects. The real check is on every page and route.
- Fonts used by server PDF routes must be listed in `outputFileTracingIncludes`.
- `Permissions-Policy: camera=()` in `next.config.ts` must change for phone scanning (U18).
- Keep TypeScript on 6.0.x until `next build` supports 7.
- Fast scanners send code + Enter quickly; keep the tested scanner handling in Search & print.
- Vercel Hobby is not for commercial use (docs/05 D8). Keep functions in the same region as the database.

**Commands:** `npm install` · `npm run dev` · `npm run check` · `npm run build` · `npm test`

---

## 17. Environment for the new product **[PROPOSED]**

Names only. Never put values in the repo.

| Variable | Use |
| --- | --- |
| `APP_URL` | Public address |
| `DATABASE_URL` | Runtime role, transaction pooler |
| `MIGRATION_DATABASE_URL` | Migrations only; not in the runtime environment |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | Auth and Storage |
| `SUPABASE_SECRET_KEY` | Server only, if truly needed |
| `SESSION_SECRET` | Shop-device sessions |
| `TOKEN_ENCRYPTION_KEYS` | Connection tokens, with key ids |
| `SHOPIFY_CLIENT_ID`, `SHOPIFY_CLIENT_SECRET`, `SHOPIFY_API_VERSION` | Public app |
| `CRON_SECRET` | Scheduled jobs |
| `ERROR_TRACKING_DSN` | Monitoring |

Per-shop values (store, location, price list) move from environment variables to the database.

**Owner prepares:** name and domain; personal GitHub repo; Supabase project (staging and production); Vercel project; Shopify Partner organization and a development store; support email; privacy policy and terms text; Google sign-in client; testers.

---

## 18. First prompt for the new repository

```
Read docs/08_PRODUCT_MASTER_PLAN.md completely, then AGENTS.md and docs/DECISIONS_LOG.md.
Do not write code yet. Confirm that this folder has no KSH .env.local or .mcp.json, and that
the git remote is my personal repository. Then run the brainstorm in section 15 with me, a few
questions at a time, with your recommendation for each. Record my answers in
docs/DECISIONS_LOG.md. After that, propose a detailed Phase 0 plan and wait for my OK.
```

---

## 19. Sources

Checked 1 December 2026:

- Shopify: [distribution](https://shopify.dev/docs/apps/launch/distribution) · [selecting a method](https://shopify.dev/docs/apps/launch/distribution/select-distribution-method) · [App Store requirements](https://shopify.dev/docs/apps/launch/shopify-app-store/app-store-requirements) · [standalone app sign-in](https://shopify.dev/docs/apps/build/authentication-authorization/authenticate-standalone-apps) · [access tokens](https://shopify.dev/docs/apps/build/authentication-authorization/access-tokens) · [client credentials](https://shopify.dev/docs/apps/build/authentication-authorization/client-credentials-grant) · [IP allowlist](https://shopify.dev/docs/apps/build/dev-dashboard/ip-allowlist) · [privacy webhooks](https://shopify.dev/docs/apps/build/compliance/privacy-law-compliance) · [billing](https://shopify.dev/docs/apps/launch/billing) · [revenue share](https://shopify.dev/docs/apps/launch/distribution/revenue-share)
- Supabase: [pricing](https://supabase.com/pricing) (not read directly; limits above come from secondary sources) · [server-side auth](https://supabase.com/docs/guides/auth/server-side/creating-a-client)
- This repository and a read-only look at the live KSH database structure.
