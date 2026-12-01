# Template Studio: design, save and print custom tags

## Context
Today every tag uses one hard-coded design (`src/core/tags/layout/qr-tag-layout.ts`). The owner wants full label software: choose a ready-made template or design one in a Canva-like editor (drag and drop, QR/barcode, static and dynamic values), save it, and print from it. It must feel fast, look good, and reach production in about a week.

**Decided by the owner:** templates in the shared database · staff draft, admins publish · KSH columns plus any extra columns · PDF output only.

**Rules that must not break**
1. Existing Classic tags print exactly as now; old jobs in History re-download the same.
2. Screen = PDF: both play the same `DrawOp` list.
3. QR/bars are whole 300 dpi printer dots with their quiet zone. The editor cannot produce off-grid codes.
4. `/upload` works with no login or server (built-in templates, or a template file).
5. Search & print keeps the server-side Shopify re-check.

## Architecture
```
Template (JSON, mm) + row data ──compile()──> DrawOp[] ──> PDF (pdf-lib) | SVG preview | SVG editor canvas
```
**`src/core/templates/`** (pure, no React/DOM, like `src/core/tags`)
- `schema.ts`: zod schema with `schemaVersion` and migrations. Page = `LabelSpec`. Elements: `text`, `code` (QR, Code 128, EAN-13), `line`, `rect`, `image`. Common: id, name, x/y/w/h mm, rotation 0/90/180/270, locked, hidden, show-only-if-field-filled.
- `fields.ts`: ScanIdentifier, ProductName, Color, Size, MRP, OurPrice, YouSave, Mfd month, plus file extras. Text is a list of static and field parts (`MRP {{mrp}}`) with a fixed set of formatters (₹, decimals, date, upper case, prefix hidden when empty). No expressions, no `eval`.
- `compile.ts`: bind → fit (shrink / wrap / ellipsis) → ops + issues (error / warning, tied to element id).
- `checks.ts`: publish gate (below). `builtins/`: ready-made templates.

**Reuse:** `labelGeometry`, `LABEL_PRESETS`, `checkCustomSize` (`label/label.ts`); `qrOp`, `barcodeOp`, `formatMrp` (`layout/draw-ops.ts`); `encodeQr`, `chooseQrDots`, `planBarcode`; `createFontMetrics`; XObject sharing in `pdf/render-pdf.ts`; `TagPreview.tsx`; `route`/`readJson`/`HttpError`; `requireUser`; `Toaster`.

**Changes to existing core**
- `draw-ops.ts`, `render-pdf.ts`, `TagPreview.tsx`: add `rect` and `image` ops, rotation, extra fonts (embed only those used).
- `render-pdf.ts`: accept a `layout(tag) → ops` function; default stays `layoutTag`.
- `csv/validate.ts`: split data checks (name, prices, copies) from code-fit checks. With a template, fit errors come from `compile`, not `tag.barcodeDots`.
- `csv/parse.ts`, `types.ts`: `RawRow.extra` keeps unknown columns (ignored today).
- Classic stays a code template. An editable "Classic copy" ships as JSON beside it.

## Packages
| Need | Choice | Why |
|---|---|---|
| Canvas | **Own SVG layer** (pointer events, pure geometry functions) | Reuses the print ops, so there is one renderer. Labels hold tens of elements and rotation is only 90° steps, so the maths stays small |
| Editor state | **zustand** + own patch history | Narrow subscriptions: dragging re-renders one element |
| Menus, dialogs, popovers, tooltips, selects | **radix-ui**, styled with existing Tailwind tokens | Accessible; matches current UI |
| Layer reordering | **@dnd-kit/core + sortable** | Keyboard support |
| Browser tests | **@playwright/test** (dev) | Drag and print flows need a real browser |
| Already installed | pdf-lib, fontkit, bwip-js, zod, lucide, Prisma | No new PDF or barcode library |

Not used: Konva/Fabric (second renderer, so screen and print can differ), react-moveable (last release activity 2023), pdfme (own text and barcode layout, would replace our dot-exact codes). Versions pinned when installed; each is confirmed with React 19 first.

## Product and UX
**Pages:** `/templates` (gallery: Built-in, Published, My drafts; preview with real data; duplicate, export/import JSON, archive), `/templates/[id]/edit` (editor), and a template picker on Upload CSV and Search & print that replaces the size-only picker (Classic keeps its size options).

**Editor layout**
- Top: name, undo/redo, zoom, sample row switcher, saved state, Test print, Publish.
- Left: Add (text, field chips, QR, barcode, shapes, logo) and Layers.
- Centre: label at true proportion with mm rulers, safe margin, optional dot grid.
- Right: properties of the selection (position in mm, font, fit rule, content, QR size and error correction); label settings when nothing is selected.
- Desktop only for editing (≥ 1024 px); smaller screens get the gallery and preview.

**Interactions:** drag, resize, marquee and multi-select, snap with guides, align/distribute, arrow nudge (one dot; Shift = 1 mm), copy/paste/duplicate, group move, lock, hide, right-click menu, zoom/pan, double-click to edit text, drag a field chip onto the canvas. Codes resize in whole-dot steps and show their quiet zone; too-small codes turn red with the reason.

**Dynamic data:** sample data, the loaded CSV, or a "longest values" stress row. Fields missing from a file are flagged before printing. Templates using extra columns are disabled in Search & print, with the reason shown.

**Publish gate.** Errors block: no code holding exactly ScanIdentifier; code too small, off the label, or quiet zone covered; invalid size; no MRP or Our price field. Warnings need confirming: typed-in price, text clipped by the stress row, missing legal lines, grey tones.

**Speed and safety targets:** drag at 60 fps with 100 elements (transform-only during drag, commit on release); re-layout under 8 ms; undo 100 steps; autosave after 1.5 s plus a local crash copy; warning before leaving unsaved work; error boundary that keeps the draft.

## Database and API
New migration in `supabase/migrations/` (additive), mirrored in `prisma/schema.prisma`:
- `ksh.templates`: name, owner, status (draft/published/archived), draft `doc` jsonb, `revision`, `published_version_id`.
- `ksh.template_versions`: immutable published `doc`, number, author, date.
- `ksh.print_jobs`: nullable `template_version_id` (null = Classic), so reprints use the exact design.
- Same pattern as now: RLS, `ksh_app` policies, no DELETE (archive instead).

Routes: `/api/templates`, `/[id]`, `/[id]/publish`, `/[id]/archive`. Owner or admin edits; admin publishes. zod re-validates on the server; documents ≤ 300 KB. Saves send `revision`; a stale one returns 409 with "keep mine as a copy / load theirs". Logos are converted to 1-bit PNG in the browser and stored in the document; no SVG uploads. Job requests send `templateVersionId`; the server loads and compiles it. `next.config.ts` file tracing is extended to new fonts, `proxy.ts` to `/templates`.

**Warning:** local `.env.local` points at the live database. M1–M4 use a template repository interface with an in-memory version and never touch it. For M5 I will ask which separate test database to use. The live migration runs only at release, with the owner's explicit OK.

## Milestones
Branch `feature/template-studio` from `main`; one or more commits per milestone, `npm run check` green each time. Nothing is merged to `main` before M7.

| # | Day | Work | Done when |
|---|---|---|---|
| M0 | 1 | Branch; `docs/07_TEMPLATE_STUDIO.md`; golden snapshots of Classic ops (all sizes, all samples) | Goldens pass on today's code |
| M1 | 1–2 | Core: schema, fields, compile, new ops, validate split, extra columns | Goldens unchanged; codes decode with ZXing |
| M2 | 2–4 | Editor: canvas, select/drag/resize/snap, properties, history, layers | Classic copy can be rebuilt by hand |
| M3 | 4 | Dynamic text, code options, logo, stress row, checks | Publish gate has tests |
| M4 | 5 | Gallery, 6 built-ins, picker and PDF on Upload CSV | Offline `/upload` prints a template |
| M5 | 5–6 | Database, API, permissions, autosave, Search & print, History | Reprint is identical after the template changes |
| M6 | 6–7 | Playwright, performance, accessibility, bug fixing | Targets met |
| M7 | 7+ | Zebra test prints and phone/POS scans by the owner, live migration, merge, deploy | Owner signs off |

Seven days is tight. If it slips, cut in this order: EAN-13, group, layer drag-reorder, extra fonts. Later: ZPL/direct print, live co-editing, AI design, mobile editing.

Built-ins: Classic (current), Classic copy (editable), Big price, Minimal QR, Code 128 shelf label (100 × 50), Size-first, all 1-bit safe.

## Main risks
- **Unscannable tags:** dot-snapped codes, publish gate, ZXing tests, real Zebra prints before release.
- **Regression in live printing:** goldens, Classic path untouched by default, nullable column.
- **Text differs between screen and PDF:** both use `createFontMetrics` widths; editing uses an overlay input, committed text is re-measured.
- **Low memory on the dev PC** (it stopped the dev server before): run the dev server only while testing and Playwright with one worker.

## Verification
- `npm run check` and `npm run build`; CI must pass on the pull request.
- Unit: schema migrations, every formatter, fit rules, geometry/snap/history, checks, permissions, 409 conflicts.
- Golden Classic ops, and PDF bytes with metadata dates normalised. Rasterise and decode every built-in × sample × rotation.
- Playwright: build a template from blank → publish as admin → print from CSV; staff cannot publish; offline `/upload`; undo through 100 steps.
- In Chrome: walk each screen at 1280 and 1920 px, no console errors; performance trace of a 100-element drag.
- Load: 2,000 labels in under 5 s.
- Physical: 51 × 32, 100 × 50 and 75 × 125 at Actual size, scanned with a phone and Shopify POS.
