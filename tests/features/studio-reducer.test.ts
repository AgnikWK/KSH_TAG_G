import { describe, expect, it } from 'vitest';
import {
  initialStudioState,
  selectedRow,
  studioReducer,
  visibleRows,
  type StudioAction,
  type StudioState,
} from '@/features/tag-studio/state/studio-reducer';
import { header, readSample } from '../helpers/fixtures';

const run = (...actions: StudioAction[]): StudioState => actions.reduce(studioReducer, initialStudioState);
const sample = (): StudioAction => ({
  type: 'loaded',
  name: 'sample.csv',
  content: { kind: 'csv', text: readSample('ksh_tags_sample_input.csv') },
  isSample: true,
});

const MIXED = [header, 'A1,Good one,,,100,50,2', ',No code,,,100,50,1', 'A3,Skipped,,,100,50,0', 'A4,Good two,,,200,150,1'].join(
  '\n',
);

describe('studioReducer', () => {
  it('loads a file and selects the first ready row', () => {
    const s = run(sample());
    expect(s.rows).toHaveLength(20);
    expect(s.source).toEqual({ name: 'sample.csv', isSample: true });
    expect(s.selectedId).toBe(s.rows[0].id);
    expect(s.fileErrors).toEqual([]);
  });

  it('a file with missing columns shows file errors and no rows', () => {
    const s = run({ type: 'loaded', name: 'bad.csv', content: { kind: 'csv', text: 'Foo,Bar\n1,2\n' } });
    expect(s.rows).toEqual([]);
    expect(s.fileErrors).toContain('Missing column: ScanIdentifier');
  });

  it('a file with only headers is an error', () => {
    const s = run({ type: 'loaded', name: 'empty.csv', content: { kind: 'csv', text: `${header}\n` } });
    expect(s.fileErrors).toEqual(['No product rows found. Fill at least one row under the header row.']);
  });

  it('loads an Excel table (title rows above the header are fine)', () => {
    const s = run({
      type: 'loaded',
      name: 'tags.xlsx',
      content: {
        kind: 'table',
        rows: [
          ['KSH Tag Studio · Price tag list'],
          ['legend'],
          ['ScanIdentifier', 'ProductName', 'MRP', 'OurPrice', 'Copies'],
          ['A1', 'One', '100', '50', '011'],
        ],
      },
    });
    expect(s.fileErrors).toEqual([]);
    expect(s.rows[0]).toMatchObject({ status: 'ready', copies: 11, raw: { line: 4 } });
  });

  it('loadFailed keeps the reason', () => {
    expect(run({ type: 'loadFailed', name: 'x.xlsx', error: 'Not a CSV' }).fileErrors).toEqual(['Not a CSV']);
  });

  it('setCopies cleans the typed value ("011" → 11)', () => {
    const s0 = run(sample());
    const id = s0.rows[2].id;
    const s1 = studioReducer(s0, { type: 'setCopies', id, value: '011' });
    const row = s1.rows[2];
    expect(row).toMatchObject({ id, copies: 11, copiesText: '11', status: 'ready' });
    expect(s1.rows[0]).toBe(s0.rows[0]); // other rows untouched
  });

  it('setCopies "0" skips the row; "" means 1', () => {
    const s0 = run(sample());
    const id = s0.rows[0].id;
    expect(studioReducer(s0, { type: 'setCopies', id, value: '0' }).rows[0].status).toBe('skipped');
    expect(studioReducer(s0, { type: 'setCopies', id, value: '' }).rows[0]).toMatchObject({ copies: 1, copiesText: '1' });
  });

  it('setAllCopies applies to every row; empty is ignored', () => {
    const s0 = run(sample());
    const s1 = studioReducer(s0, { type: 'setAllCopies', value: '03' });
    expect(s1.rows.every((r) => r.copies === 3)).toBe(true);
    expect(studioReducer(s0, { type: 'setAllCopies', value: '' })).toBe(s0);
  });

  it('filters rows by status and keeps "#" independent of the filter', () => {
    const s = run({ type: 'loaded', name: 'm.csv', content: { kind: 'csv', text: MIXED } });
    expect(visibleRows(s)).toHaveLength(4);
    const errors = studioReducer(s, { type: 'setFilter', filter: 'error' });
    expect(visibleRows(errors).map((r) => r.raw.productName)).toEqual(['No code']);
    // Selection moves into the filtered list.
    expect(selectedRow(errors)?.raw.productName).toBe('No code');
    expect(visibleRows(studioReducer(s, { type: 'setFilter', filter: 'skipped' }))).toHaveLength(1);
    expect(visibleRows(studioReducer(s, { type: 'setFilter', filter: 'ready' }))).toHaveLength(2);
  });

  it('selectRelative moves within the visible rows and stops at the ends', () => {
    let s = run({ type: 'loaded', name: 'm.csv', content: { kind: 'csv', text: MIXED } });
    expect(selectedRow(s)?.raw.productName).toBe('Good one');
    s = studioReducer(s, { type: 'selectRelative', delta: -1 });
    expect(selectedRow(s)?.raw.productName).toBe('Good one');
    s = studioReducer(s, { type: 'selectRelative', delta: 1 });
    expect(selectedRow(s)?.raw.productName).toBe('No code');
    s = studioReducer(s, { type: 'selectRelative', delta: 10 });
    expect(selectedRow(s)?.raw.productName).toBe('Good two');
  });

  it('setLabel re-checks every row for the new size, keeping ids and copies', () => {
    const base = run(sample());
    const s0 = studioReducer(base, { type: 'setCopies', id: base.rows[18].id, value: '4' });
    // Every size prints a QR, so every sample code fits; the QR gets bigger on the big label.
    const big = studioReducer(s0, { type: 'setLabel', label: { widthMm: 75, lengthMm: 125, orientation: 'vertical' } });
    expect(big.rows.every((r) => r.status === 'ready')).toBe(true);
    expect(big.rows[0].tag!.barcodeDots).toBeGreaterThan(s0.rows[0].tag!.barcodeDots);
    expect(big.rows.map((r) => r.id)).toEqual(s0.rows.map((r) => r.id));
    expect(big.rows[18].copies).toBe(4);
    // Too much text for a QR on the small default tag is an error there.
    const long = studioReducer(run(), {
      type: 'loaded',
      name: 'x.csv',
      content: { kind: 'csv', text: `${header}\n${'X'.repeat(200)},Long,,,100,50,1` },
    });
    expect(long.rows[0].errors[0]).toContain('for a QR on 51 × 32 mm');
    // Same label again changes nothing.
    expect(studioReducer(big, { type: 'setLabel', label: { ...big.label } })).toBe(big);
  });

  it('the label is kept when a file is loaded or the list is cleared', () => {
    const label = { widthMm: 75, lengthMm: 125, orientation: 'vertical' } as const;
    const s = studioReducer(run(), { type: 'setLabel', label });
    const loaded = studioReducer(s, sample());
    expect(loaded.label).toEqual(label);
    expect(loaded.rows.filter((r) => r.status === 'ready')).toHaveLength(20);
    expect(studioReducer(loaded, { type: 'clear' }).label).toEqual(label);
  });

  it('the 51 × 32 QR tag accepts every sample code (new and old SKUs)', () => {
    const s = studioReducer(run(sample()), { type: 'setLabel', label: { widthMm: 51, lengthMm: 32, orientation: 'horizontal' } });
    expect(s.rows.every((r) => r.status === 'ready')).toBe(true);
  });

  it('select ignores unknown ids; clear resets everything', () => {
    const s = run(sample());
    expect(studioReducer(s, { type: 'select', id: 'nope' })).toBe(s);
    expect(studioReducer(s, { type: 'clear' })).toEqual({ ...initialStudioState, sourceKey: s.sourceKey + 1 });
  });

  describe('remove and undo', () => {
    const mixed = () => run({ type: 'loaded', name: 'm.csv', content: { kind: 'csv', text: MIXED } });
    const names = (s: StudioState) => s.rows.map((r) => r.raw.productName);

    it('removes only that row and selects the next one (the one above at the end)', () => {
      let s = mixed();
      s = studioReducer(s, { type: 'remove', id: s.rows[0].id });
      expect(names(s)).toEqual(['No code', 'Skipped', 'Good two']);
      expect(selectedRow(s)?.raw.productName).toBe('No code');
      s = studioReducer(s, { type: 'select', id: s.rows[2].id });
      s = studioReducer(s, { type: 'remove', id: s.rows[2].id });
      expect(selectedRow(s)?.raw.productName).toBe('Skipped');
      expect(studioReducer(s, { type: 'remove', id: 'nope' })).toBe(s);
    });

    it('removing another row keeps the selection; row numbers stay those of the file', () => {
      const s0 = mixed();
      const s = studioReducer(s0, { type: 'remove', id: s0.rows[1].id });
      expect(s.selectedId).toBe(s0.selectedId);
      expect(s.rows.map((r) => r.raw.line)).toEqual([s0.rows[0], s0.rows[2], s0.rows[3]].map((r) => r.raw.line));
    });

    it('selects within the filter, and shows all rows when the filter becomes empty', () => {
      const s0 = mixed();
      const ready = studioReducer(s0, { type: 'setFilter', filter: 'ready' });
      expect(selectedRow(studioReducer(ready, { type: 'remove', id: s0.rows[0].id }))?.raw.productName).toBe('Good two');
      const errors = studioReducer(s0, { type: 'setFilter', filter: 'error' });
      const s = studioReducer(errors, { type: 'remove', id: s0.rows[1].id });
      expect(s.filter).toBe('all');
      expect(selectedRow(s)?.raw.productName).toBe('Skipped');
    });

    it('undo puts rows back in file order, in any order, once, with their copies', () => {
      let s0 = mixed();
      s0 = studioReducer(s0, { type: 'setCopies', id: s0.rows[0].id, value: '7' });
      const [a, b] = s0.rows;
      const { sourceKey } = s0;
      let s = [a, b].reduce((x, r) => studioReducer(x, { type: 'remove', id: r.id }), s0);
      s = studioReducer(s, { type: 'restore', row: a, sourceKey });
      s = studioReducer(s, { type: 'restore', row: b, sourceKey });
      expect(names(s)).toEqual(names(s0));
      expect(s.rows[0].copies).toBe(7);
      expect(studioReducer(s, { type: 'restore', row: b, sourceKey })).toBe(s);
    });

    it('undo works after the last row was removed, but never into another list', () => {
      let s0 = mixed();
      s0 = s0.rows.slice(1).reduce((x, r) => studioReducer(x, { type: 'remove', id: r.id }), s0);
      const row = s0.rows[0];
      const empty = studioReducer(s0, { type: 'remove', id: row.id });
      expect(empty).toMatchObject({ rows: [], selectedId: null, filter: 'all' });
      const undo: StudioAction = { type: 'restore', row, sourceKey: s0.sourceKey };
      expect(names(studioReducer(empty, undo))).toEqual(['Good one']);
      const cleared = studioReducer(empty, { type: 'clear' });
      expect(studioReducer(cleared, undo)).toBe(cleared);
      const other = studioReducer(empty, sample());
      expect(studioReducer(other, undo)).toBe(other);
    });
  });
});
