import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import type { PrintJobRequest } from '@/core/print/types';
import { resolveVariants, type ResolvedItem } from '@/core/shopify';
import {
  DEFAULT_LABEL,
  expandTags,
  labelGeometry,
  layoutTag,
  renderTagsPdf,
  toExpandedCsv,
  validateRow,
  type LabelSpec,
  type MatrixOp,
} from '@/core/tags';
import { afterFailedLogin, isLocked, lockMinutesLeft, normaliseUsername, pinProblem, usernameProblem } from '@/server/auth/rules';
import { signSession, verifySession } from '@/server/auth/session';
import { diffShown, parsePrintRequest, planPrintJob } from '@/server/print-plan';
import { MOCK_VARIANTS } from '@/server/shopify/fixtures';
import { storeWallClock } from '@/server/time';
import { decodeMatrixOp } from '../helpers/barcode-raster';
import { fonts, metrics } from '../helpers/fixtures';

const items = resolveVariants(MOCK_VARIANTS);
const pant = items.find((i) => i.scanIdentifier === '15-M-PANT-MKI-26-Q20-HYS-11')!;
const bt = items.find((i) => i.scanIdentifier === 'bt539cfe')!;
const shown = (i: ResolvedItem) => ({
  productName: i.productName,
  color: i.color,
  size: i.size,
  ourPrice: i.ourPrice,
  mrp: i.mrp,
});
const req = (
  list: Array<[ResolvedItem, number]>,
  kind: 'print' | 'test' = 'print',
  label: LabelSpec = DEFAULT_LABEL,
): PrintJobRequest =>
  parsePrintRequest({
    kind,
    label,
    items: list.map(([i, q]) => ({ scanIdentifier: i.scanIdentifier, quantity: q, shown: shown(i) })),
  });
const fresh = (...list: ResolvedItem[]) => new Map(list.map((i) => [i.scanIdentifier, i]));

describe('generate request validation', () => {
  it('quantity must be a whole number 1–999', () => {
    for (const q of [0, 1000, 1.5, -1]) expect(() => req([[pant, q]])).toThrow(/1 to 999/);
  });
  it('refuses an empty list, duplicates, unknown labels and > 2,000 labels', () => {
    expect(() => parsePrintRequest({ kind: 'print', label: DEFAULT_LABEL, items: [] })).toThrow(/at least one/);
    expect(() =>
      req([
        [pant, 1],
        [{ ...pant, scanIdentifier: pant.scanIdentifier.toLowerCase() }, 1],
      ]),
    ).toThrow(/twice/);
    expect(() => parsePrintRequest({ kind: 'print', label: { widthMm: 5 }, items: [] })).toThrow();
    const many = Array.from({ length: 3 }, (_, k) => [{ ...pant, scanIdentifier: `c${k}` }, 999] as [ResolvedItem, number]);
    expect(() => req(many)).toThrow(/too many/);
  });
  it('Test print = 1 of each', () => {
    expect(req([[pant, 7]], 'test').items[0].quantity).toBe(1);
  });
});

describe('generate re-reads Shopify (the browser never decides prices)', () => {
  it('unchanged data → plan with the Phase 1 rows', () => {
    const plan = planPrintJob(req([[pant, 2]]), fresh(pant));
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.labelCount).toBe(2);
    expect(plan.items[0].row.tag).toMatchObject({ ourPrice: 595, mrp: 1190, youSave: 595, layout: 'new' });
  });
  it('a price change since the search stops the job and reports it', () => {
    const plan = planPrintJob(req([[pant, 2]]), fresh({ ...pant, ourPrice: 599 }));
    expect(plan.ok).toBe(false);
    if (plan.ok) return;
    expect(plan.changes).toEqual([{ scanIdentifier: pant.scanIdentifier, field: 'ourPrice', before: '₹595', after: '₹599' }]);
    expect(plan.items[pant.scanIdentifier]?.ourPrice).toBe(599);
  });
  it('a tampered request (browser says ₹1) is caught the same way', () => {
    const r = req([[pant, 1]]);
    r.items[0].shown.ourPrice = 1;
    expect(planPrintJob(r, fresh(pant)).ok).toBe(false);
  });
  it('blocked or vanished products are problems, nothing is saved', () => {
    const plan = planPrintJob(
      req([
        [bt, 1],
        [pant, 1],
      ]),
      new Map([
        [bt.scanIdentifier, bt],
        [pant.scanIdentifier, null],
      ]),
    );
    expect(plan.ok).toBe(false);
    if (plan.ok) return;
    expect(plan.problems).toEqual([
      { scanIdentifier: 'bt539cfe', reasons: ['No MRP'] },
      { scanIdentifier: pant.scanIdentifier, reasons: ['Not found in Shopify any more'] },
    ]);
  });
  it('money compares to the paisa', () => {
    expect(diffShown('x', { ...shown(pant), ourPrice: 595.001 }, pant)).toEqual([]);
  });
});

describe('acceptance: 15-M-PANT… quantity 2 → same QR tags as Upload CSV', () => {
  const csvRow = validateRow({
    line: 1,
    scanIdentifier: '15-M-PANT-MKI-26-Q20-HYS-11',
    productName: "Men's Pant",
    color: '',
    size: '',
    mrp: '1190',
    ourPrice: '595',
    copies: '2',
  });

  it('expanded CSV: 2 rows, byte-identical to the Upload CSV export of the same row', () => {
    const plan = planPrintJob(req([[pant, 2]]), fresh(pant));
    if (!plan.ok) throw new Error('plan failed');
    const csv = toExpandedCsv(expandTags(plan.items.map((p) => p.row)));
    expect(csv).toBe(toExpandedCsv(expandTags([csvRow])));
    expect(csv.trimEnd().split('\r\n')).toHaveLength(3);
    expect(csv.split('\r\n')[1]).toBe("15-M-PANT-MKI-26-Q20-HYS-11,Men's Pant,,,1190,595,595,SKU : 15-M-PANT-MKI-26-Q20-HYS-11");
  });

  it.each<[string, LabelSpec, [number, number]]>([
    ['51 × 32 (default)', DEFAULT_LABEL, [51, 32]],
    ['75 × 125', { widthMm: 75, lengthMm: 125, orientation: 'horizontal' }, [75, 125]],
  ])('print PDF on %s: 2 pages; the tag carries a QR code (no line barcode) that decodes to the code', async (_, label, size) => {
    const plan = planPrintJob(req([[pant, 2]], 'print', label), fresh(pant));
    if (!plan.ok) throw new Error('plan failed');
    const tags = expandTags(plan.items.map((p) => p.row));
    const doc = await PDFDocument.load(await renderTagsPdf(tags, { mode: 'print', fonts, metrics, label }));
    expect(doc.getPageCount()).toBe(2);
    const { width, height } = doc.getPage(0).getSize();
    expect([Math.round((width * 25.4) / 72), Math.round((height * 25.4) / 72)]).toEqual(size);
    const ops = layoutTag(tags[0], metrics, labelGeometry(label)).ops;
    expect(ops.some((o) => o.kind === 'bars')).toBe(false);
    const qr = ops.find((o): o is MatrixOp => o.kind === 'matrix')!;
    expect(decodeMatrixOp(qr)).toBe('15-M-PANT-MKI-26-Q20-HYS-11');
  });
});

describe('login rules', () => {
  const now = new Date('2026-11-27T10:00:00Z');
  it('5 wrong PINs in a row lock the account for 15 minutes', () => {
    let s = { failedAttempts: 0, lockedUntil: null as Date | null };
    for (let i = 1; i <= 4; i++) {
      const r = afterFailedLogin(s, now);
      expect(r).toMatchObject({ locked: false, triesLeft: 5 - i });
      s = r;
    }
    const locked = afterFailedLogin(s, now);
    expect(locked.locked).toBe(true);
    expect(isLocked(locked, new Date(now.getTime() + 14 * 60_000))).toBe(true);
    expect(lockMinutesLeft(locked, new Date(now.getTime() + 60_000))).toBe(14);
    expect(isLocked(locked, new Date(now.getTime() + 15 * 60_000))).toBe(false);
    // After the lock runs out, counting starts again.
    expect(afterFailedLogin(locked, new Date(now.getTime() + 16 * 60_000))).toMatchObject({ locked: false, triesLeft: 4 });
  });
  it('PIN digits only, 4–8, leading zeros kept; usernames lower-case', () => {
    expect(pinProblem('00221')).toBeNull();
    expect(pinProblem('123')).toMatch(/4–8/);
    expect(pinProblem('12a4')).toMatch(/digits/);
    expect(normaliseUsername('  KSHtag ')).toBe('kshtag');
    expect(usernameProblem('kshtag')).toBeNull();
    expect(usernameProblem('a b')).not.toBeNull();
  });
});

describe('session cookie', () => {
  const secret = 'x'.repeat(40);
  it('round-trips and rejects tampering, other secrets and expiry', async () => {
    const t = await signSession({ userId: '7', role: 'admin', version: 3 }, secret);
    expect(await verifySession(t, secret)).toEqual({ userId: '7', role: 'admin', version: 3 });
    expect(await verifySession(t, 'y'.repeat(40))).toBeNull();
    expect(await verifySession(`${t.slice(0, -2)}xx`, secret)).toBeNull();
    expect(await verifySession(t, secret, new Date(Date.now() + 13 * 3600_000))).toBeNull();
    expect(await verifySession(undefined, secret)).toBeNull();
  });
});

describe('store time (India) for file names and Mfd', () => {
  it('uses Asia/Kolkata wall-clock time whatever the server zone is', () => {
    const d = storeWallClock(new Date('2026-11-30T20:00:00Z')); // 1 Dec 01:30 IST
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([2026, 11, 1, 1, 30]);
  });
});
