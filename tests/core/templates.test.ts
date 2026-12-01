import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { PNG } from 'pngjs';
import { parseTagCsv } from '@/core/tags/csv/parse';
import { TEMPLATE_VALIDATION, revalidate, validateRows } from '@/core/tags/csv/validate';
import { expandTags } from '@/core/tags/csv/expand';
import { labelGeometry } from '@/core/tags/label/label';
import type { DrawOp, TextOp } from '@/core/tags/layout/draw-ops';
import { renderTagsPdf } from '@/core/tags/pdf/render-pdf';
import {
  BUILTIN_TEMPLATES,
  MAX_ELEMENTS,
  ROTATIONS,
  SAMPLE_OLD_TAG,
  SAMPLE_TAG,
  STRESS_TAG,
  applyTemplate,
  badTokens,
  bindContent,
  blankTemplate,
  compileTemplate,
  makeElement,
  messages,
  neededColumns,
  parseTemplate,
  publishIssues,
  templateLayout,
  usedFields,
  type TemplateDoc,
  type TemplateElement,
} from '@/core/templates';
import { fonts, header, metrics, readSample } from '../helpers/fixtures';
import { rasterize, scan, scanCode, turn } from '../helpers/ops-raster';

const date = new Date(2026, 10, 27);
const ctx = { metrics, date };
const SMALL = { widthMm: 51, lengthMm: 32, orientation: 'horizontal' } as const;
const BIG = { widthMm: 100, lengthMm: 100, orientation: 'horizontal' } as const;
const SAMPLE = validateRows(parseTagCsv(readSample('ksh_tags_sample_input.csv')).rows, TEMPLATE_VALIDATION);

const doc = (elements: TemplateElement[], label: TemplateDoc['label'] = BIG): TemplateDoc => ({
  ...blankTemplate(label),
  elements,
});
const textEl = (content: string, more: object = {}) =>
  makeElement({ type: 'text', id: 't', content, x: 5, y: 5, w: 60, h: 10, sizePt: 10, ...more });
const codeEl = (more: object = {}) => makeElement({ type: 'code', id: 'c', x: 20, y: 20, w: 20, h: 20, ...more });
const texts = (ops: DrawOp[]): TextOp[] => ops.flatMap((o) => (o.kind === 'text' ? [o] : o.kind === 'group' ? texts(o.ops) : []));
const run = (d: TemplateDoc, tag = SAMPLE_TAG) => compileTemplate(d, tag, ctx);
const errors = (d: TemplateDoc, tag = SAMPLE_TAG) => messages(run(d, tag).issues, 'error');

describe('template document', () => {
  it('fills defaults, rounds trips through JSON and rejects what is not a template', () => {
    const d = doc([textEl('Hi'), codeEl()]);
    expect(parseTemplate(JSON.parse(JSON.stringify(d)))).toEqual({ ok: true, doc: d });
    for (const bad of [null, 1, 'x', [], {}, { schemaVersion: '1' }]) expect(parseTemplate(bad).ok).toBe(false);
    expect(parseTemplate({ ...d, schemaVersion: 99 })).toMatchObject({
      ok: false,
      error: expect.stringContaining('newer version'),
    });
    expect(parseTemplate({ ...d, schemaVersion: 0 }).ok).toBe(false);
  });

  it('refuses bad sizes, double ids, too many elements and remote or SVG images', () => {
    const d = doc([textEl('Hi')]);
    expect(parseTemplate({ ...d, label: { ...SMALL, widthMm: 500 } }).ok).toBe(false);
    expect(parseTemplate({ ...d, label: { ...SMALL, widthMm: Number.NaN } }).ok).toBe(false);
    expect(parseTemplate({ ...d, elements: [textEl('a'), textEl('b')] }).ok).toBe(false);
    const many = Array.from({ length: MAX_ELEMENTS + 1 }, (_, i) => textEl('a', { id: `e${i}` }));
    expect(parseTemplate({ ...d, elements: many }).ok).toBe(false);
    for (const src of ['https://x.test/a.png', 'data:image/svg+xml;base64,AAAA', 'data:image/png;base64,"><script>']) {
      const el = { type: 'image', id: 'i', x: 0, y: 0, w: 5, h: 5, src, pxW: 5, pxH: 5 };
      expect(parseTemplate({ ...d, elements: [el] }).ok).toBe(false);
    }
  });
});

describe('fields and placeholders', () => {
  const bind = (c: string, tag = SAMPLE_TAG) => bindContent(c, tag, date).text;

  it('formats every kind of value', () => {
    expect(bind('MRP {{mrp}}')).toBe('MRP ₹1190.00');
    expect(bind('{{mrp|rs0}} {{mrp|n0}} {{mrp|n2}}')).toBe('₹1190 1190 1190.00');
    expect(bind('{{ourPrice}} {{ourPrice|rs2}} {{ ourPrice | n0 }}')).toBe('₹595 ₹595.00 595');
    expect(bind('{{youSave}} {{savePercent}} {{savePercent|pct}}')).toBe('₹595 50 50%');
    expect(bind('{{mfd}} {{mfd|mon-yyyy}} {{mfd|mm/yyyy}}')).toBe('Nov-26 Nov 2026 11/2026');
    expect(bind('{{productName|upper}} {{productName|lower}}')).toBe("MEN'S CASUAL PANTS men's casual pants");
    expect(bind('no {{ braces }')).toBe('no {{ braces }');
  });

  it('the saving is never rounded up', () => {
    expect(bind('{{savePercent|pct}}', { ...SAMPLE_TAG, mrp: 999, ourPrice: 500, youSave: 499 })).toBe('49%');
  });

  it('reads extra columns, and says when one is missing', () => {
    const tag = { ...SAMPLE_TAG, extra: { Brand: 'Acme\nKids' } };
    expect(bindContent('{{x:Brand}}/{{x:Brand|upper}}', tag, date)).toEqual({ text: 'Acme Kids/ACME KIDS', missing: [] });
    expect(bindContent('{{x:Fabric}}', tag, date)).toEqual({ text: '', missing: ['x:Fabric'] });
    expect(bindContent('{{x:constructor}}', tag, date).missing).toEqual(['x:constructor']);
    expect(errors(doc([textEl('{{x:Fabric}}')]), tag)).toEqual(['The data has no "Fabric" column']);
  });

  it('finds unknown fields and formats', () => {
    expect(badTokens('{{mrp}} {{nope}} {{size|rs2}} {{x:Any|upper}}')).toEqual(['{{nope}}', '{{size|rs2}}']);
    expect(usedFields('{{mrp}} {{size}} {{mrp|n0}}')).toEqual(['mrp', 'size']);
    expect(errors(doc([textEl('{{nope}}')]))).toEqual(['Unknown field {{nope}}']);
  });

  it('a value that looks like a placeholder is printed as it is', () => {
    expect(bind('{{productName}}', { ...SAMPLE_TAG, productName: '{{mrp}}' })).toBe('{{mrp}}');
  });
});

describe('extra columns in files', () => {
  it('are kept per row, without the KSH columns; files without them are unchanged', () => {
    const p = parseTagCsv(`${header},Brand,{Fab|ric},Brand,\nA1,One,,,100,50,1, Acme ,Cotton,Other,x`);
    expect(p.extraColumns).toEqual(['Brand', 'Fab ric']);
    expect(p.rows[0].extra).toEqual({ Brand: 'Acme', 'Fab ric': 'Cotton' });
    const row = validateRows(p.rows)[0];
    expect(row.tag?.extra).toEqual({ Brand: 'Acme', 'Fab ric': 'Cotton' });
    expect(revalidate(row).tag?.extra).toEqual(row.tag?.extra);
    const plain = parseTagCsv(`${header}\nA1,One,,,100,50,1`);
    expect(plain.extraColumns).toEqual([]);
    expect('extra' in plain.rows[0]).toBe(false);
  });

  it('a column called __proto__ is only data', () => {
    const row = validateRows(parseTagCsv(`${header},__proto__\nA1,One,,,100,50,1,evil`).rows, TEMPLATE_VALIDATION)[0];
    expect(bindContent('{{x:__proto__}}', row.tag!, date).text).toBe('evil');
    expect(({} as Record<string, unknown>).evil).toBeUndefined();
  });
});

describe('text', () => {
  it('shrinks to fit and never below the minimum, then cuts with a warning', () => {
    const long = 'W'.repeat(40);
    const shrunk = run(doc([textEl(long, { w: 60, minSizePt: 3 })]));
    expect(texts(shrunk.ops)[0].size).toBeLessThan(10);
    expect(texts(shrunk.ops)[0].width).toBeLessThanOrEqual(60.001);
    expect(shrunk.issues).toEqual([]);
    const cut = run(doc([textEl(long, { w: 20, minSizePt: 8 })]));
    expect(texts(cut.ops)[0]).toMatchObject({ size: 8, text: expect.stringMatching(/…$/) });
    expect(messages(cut.issues, 'warning')).toEqual(['Text is shortened to fit its box']);
  });

  it('wraps words inside the box', () => {
    const c = run(doc([textEl('one two three four five six', { w: 20, h: 14, fit: 'wrap' })]));
    const t = texts(c.ops);
    expect(t.length).toBeGreaterThan(1);
    expect(t.map((o) => o.text).join(' ')).toBe('one two three four five six');
    expect(t.every((o) => o.width <= 20.001)).toBe(true);
  });

  it('aligns left, centre and right, top, middle and bottom', () => {
    const at = (more: object) => texts(run(doc([textEl('Hi', more)])).ops)[0];
    const l = at({});
    expect(l.x).toBeCloseTo(5);
    expect(at({ align: 'center' }).x).toBeCloseTo(35 - l.width / 2);
    expect(at({ align: 'right' }).x).toBeCloseTo(65 - l.width);
    expect(at({ valign: 'middle' }).y).toBeLessThan(l.y);
    expect(at({ valign: 'bottom' }).y).toBeLessThan(at({ valign: 'middle' }).y);
  });

  it('show only if: nothing is drawn when the field is empty; hidden draws nothing', () => {
    const d = doc([textEl('Size {{size}}', { showIf: 'size' })]);
    expect(run(d).ops).toEqual([]);
    expect(texts(run(d, SAMPLE_OLD_TAG).ops)[0].text).toBe('Size 0M – 2Y');
    expect(run(doc([textEl('x', { hidden: true })])).ops).toEqual([]);
    const save = doc([textEl('Save', { showIf: 'youSave' })]);
    expect(run(save, { ...SAMPLE_TAG, youSave: 0 }).ops).toEqual([]);
  });

  it('warns about characters the font cannot print', () => {
    expect(messages(run(doc([textEl('हिन्दी')])).issues, 'warning')[0]).toContain('cannot be printed');
  });
});

describe('codes scan, on the dot grid, at every rotation', () => {
  const SPOTS = [
    [12.34, 11.11],
    [20.07, 23.91],
  ];
  for (const rotation of ROTATIONS) {
    it(`QR, Code 128 and EAN-13 turned ${rotation}°`, () => {
      for (const [x, y] of SPOTS) {
        for (const ecl of ['L', 'M', 'Q', 'H'] as const) {
          const c = run(doc([codeEl({ x, y, w: 25.3, h: 22.7, rotation, ecl })]));
          expect(messages(c.issues, 'error')).toEqual([]);
          const r = rasterize(c.ops, 100, 100);
          expect(r.offGrid).toBeLessThan(1e-6);
          expect(scanCode(r, c.elements[0].code!, 'qr', rotation)).toBe(SAMPLE_TAG.scanIdentifier);
        }
        const upright = rotation % 180 !== 0;
        const box = upright ? { w: 15.2, h: 60.3 } : { w: 60.3, h: 15.2 };
        for (const [symbology, content, read] of [
          ['code128', 'BT539-CFE', 'BT539-CFE'],
          ['ean13', '890123456789', '8901234567890'],
        ] as const) {
          const c = run(doc([codeEl({ x, y, ...box, rotation, symbology, content })]));
          expect(messages(c.issues, 'error')).toEqual([]);
          const r = rasterize(c.ops, 100, 100);
          expect(r.offGrid).toBeLessThan(1e-6);
          expect(scan(upright ? turn(r) : r, symbology)).toBe(read);
        }
      }
    });
  }

  it('the reported symbol box is where the code is drawn', () => {
    for (const rotation of ROTATIONS) {
      const c = run(doc([codeEl({ rotation, symbology: 'code128', content: 'AB12', x: 30, y: 10, w: 40, h: 40 })]));
      const b = c.elements[0].code!.symbol;
      const r = rasterize(c.ops, 100, 100);
      const dot = 25.4 / 300;
      let [x0, x1, y0, y1] = [1e9, -1, 1e9, -1];
      r.px.forEach((v, i) => {
        if (v) return;
        const [x, y] = [i % r.w, Math.floor(i / r.w)];
        [x0, x1, y0, y1] = [Math.min(x0, x), Math.max(x1, x + 1), Math.min(y0, y), Math.max(y1, y + 1)];
      });
      for (const [got, want] of [
        [x0 * dot, b.x],
        [x1 * dot, b.x + b.w],
        [y0 * dot, b.y],
        [y1 * dot, b.y + b.h],
      ]) {
        expect(Math.abs(got - want)).toBeLessThan(0.1);
      }
    }
  });

  it('too small, wrong or empty values are errors', () => {
    expect(errors(doc([codeEl({ w: 5, h: 5 })]))[0]).toContain('too small');
    expect(errors(doc([codeEl({ dots: 2 })]))[0]).toContain('at least 5 dots');
    expect(errors(doc([codeEl({ dots: 40 })]))[0]).toContain('too small');
    expect(errors(doc([codeEl({ symbology: 'code128', w: 10 })]))[0]).toContain('too narrow');
    expect(errors(doc([codeEl({ symbology: 'ean13', w: 60 })]))[0]).toContain('not an EAN-13');
    expect(errors(doc([codeEl({ symbology: 'ean13', w: 60, content: '8901234567891' })]))[0]).toContain('not an EAN-13');
    expect(errors(doc([codeEl({ content: '{{color}}' })]))[0]).toContain('nothing to hold');
    expect(errors(doc([codeEl({ content: '₹' })]))[0]).toContain('cannot hold');
    expect(errors(doc([codeEl({ content: 'x'.repeat(500), ecl: 'H' })])).length).toBe(1);
  });

  it('covering the code or its white border, or leaving the label, is an error', () => {
    expect(errors(doc([codeEl(), textEl('Hello', { x: 10, y: 10, h: 5 })]))).toEqual([]);
    expect(errors(doc([codeEl(), textEl('Hello', { x: 20, y: 18, h: 5 })]))[0]).toContain('white border');
    const frame = makeElement({ type: 'rect', id: 'r', x: 10, y: 10, w: 40, h: 40 });
    expect(errors(doc([codeEl(), frame]))).toEqual([]);
    const white = makeElement({ type: 'rect', id: 'w', x: 10, y: 10, w: 40, h: 40, fill: 'white', strokePt: 0 });
    expect(errors(doc([white, codeEl()]))).toEqual([]);
    expect(errors(doc([codeEl(), white]))).toHaveLength(1);
    expect(errors(doc([codeEl({ x: -2 })]))[0]).toContain('outside the label');
    expect(messages(run(doc([textEl('Hello', { x: 98 })])).issues, 'warning')).toContain('Part of this is outside the label');
  });

  it('a row whose code does not fit becomes an error row, and recovers', () => {
    const d = doc([codeEl({ w: 11, h: 11 })]);
    const [row] = validateRows(parseTagCsv(`${header}\n${'X'.repeat(90)},One,,,100,50,3`).rows, TEMPLATE_VALIDATION);
    const bad = applyTemplate(row, d, ctx);
    expect(bad).toMatchObject({ status: 'error', copies: 0, tag: null });
    expect(expandTags([bad])).toEqual([]);
    expect(revalidate(bad, TEMPLATE_VALIDATION)).toMatchObject({ status: 'ready', copies: 3 });
  });
});

describe('built-in templates', () => {
  for (const b of BUILTIN_TEMPLATES) {
    it(`${b.doc.name}: publishable, and every sample tag scans`, () => {
      expect(publishIssues(b.doc, ctx).filter((i) => i.level === 'error')).toEqual([]);
      const { w, h } = labelGeometry(b.doc.label);
      const code = b.doc.elements.find((e) => e.type === 'code')!;
      const symbology = code.type === 'code' ? code.symbology : 'qr';
      for (const tag of [...SAMPLE.map((r) => r.tag!), SAMPLE_TAG, SAMPLE_OLD_TAG, STRESS_TAG]) {
        const c = run(b.doc, tag);
        expect(messages(c.issues, 'error')).toEqual([]);
        const r = rasterize(c.ops, w, h);
        expect(r.offGrid).toBeLessThan(1e-6);
        expect(scanCode(r, c.elements.find((e) => e.code)!.code!, symbology)).toBe(tag.scanIdentifier);
      }
    });

    it(`${b.doc.name}: ordinary products print without warnings`, () => {
      for (const row of SAMPLE) expect(messages(run(b.doc, row.tag!).issues, 'warning')).toEqual([]);
    });
  }
});

describe('publish gate', () => {
  const good = BUILTIN_TEMPLATES[0].doc;
  const without = (name: string): TemplateDoc => ({ ...good, elements: good.elements.filter((e) => e.name !== name) });
  const levels = (d: TemplateDoc, level: 'error' | 'warning') => messages(publishIssues(d, ctx), level);

  it('needs the scan code, MRP and our price on every tag', () => {
    expect(levels(without('QR code'), 'error')).toEqual(['Add a QR or barcode that holds exactly the Scan code']);
    expect(levels(without('MRP'), 'error')).toEqual(['Add the MRP field']);
    expect(levels(without('Our price'), 'error')).toEqual(['Add the Our price field']);
    const sometimes = { ...good, elements: good.elements.map((e) => (e.name === 'MRP' ? { ...e, showIf: 'size' } : e)) };
    expect(levels(sometimes, 'error')).toEqual(['Add the MRP field']);
    const prefixed = {
      ...good,
      elements: good.elements.map((e) => (e.type === 'code' ? { ...e, content: 'X{{scanIdentifier}}' } : e)),
    };
    expect(levels(prefixed, 'error')).toContain('Add a QR or barcode that holds exactly the Scan code');
  });

  it('warns about typed prices and missing legal lines', () => {
    expect(
      levels({ ...good, elements: [...good.elements, textEl('Only Rs. 99', { x: 2, y: 2, w: 10, h: 2, sizePt: 4 })] }, 'warning'),
    ).toContain('A price is typed in: it will be the same on every tag');
    expect(levels(without('Legal line'), 'warning')).toEqual(
      expect.arrayContaining(['No "Mfg/Mkt" line with the company name', 'No "Country of Origin" line']),
    );
    expect(levels(without('Tax line'), 'warning')).toContain('No "Incl. of all taxes" line next to the MRP');
  });

  it('knows which extra columns a template needs, and does not block on them', () => {
    const d = { ...good, elements: [...good.elements, textEl('{{x:Brand}}', { x: 40, y: 22, w: 8, h: 2, sizePt: 4 })] };
    expect(neededColumns(d)).toEqual(['Brand']);
    expect(levels(d, 'error')).toEqual([]);
  });
});

describe('template PDF', () => {
  it('one page per copy in the label size; logos are embedded once; groups draw', async () => {
    const png = new PNG({ width: 4, height: 2 });
    png.data.fill(255);
    const src = `data:image/png;base64,${PNG.sync.write(png).toString('base64')}`;
    const image = makeElement({ type: 'image', id: 'i', x: 2, y: 2, w: 8, h: 8, src, pxW: 4, pxH: 2, rotation: 90 });
    const d = doc([image, textEl('{{productName}}', { rotation: 270, x: 60, y: 10, w: 8, h: 60 }), codeEl({ x: 30, y: 60 })]);
    expect(parseTemplate(d).ok).toBe(true);
    const tags = expandTags(SAMPLE, 2);
    const bytes = await renderTagsPdf(tags, { mode: 'print', fonts, metrics, label: d.label, layout: templateLayout(d, ctx) });
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(40);
    expect(pdf.getPage(0).getWidth()).toBeCloseTo((100 * 72) / 25.4, 3);
    const raw = [...pdf.context.enumerateIndirectObjects()].map(([, o]) => o.toString());
    expect(raw.filter((o) => o.includes('/Subtype /Image')).length).toBe(1);
  });

  it('2,000 labels of 200 products render quickly', async () => {
    const d = BUILTIN_TEMPLATES[0].doc;
    const rows = Array.from({ length: 200 }, (_, i) => ({ ...SAMPLE[i % 20].tag!, scanIdentifier: `CODE-${i}-MKI-26` }));
    const tags = rows.flatMap((t) => Array.from({ length: 10 }, () => t));
    const t0 = performance.now();
    await renderTagsPdf(tags, { mode: 'print', fonts, metrics, label: d.label, layout: templateLayout(d, ctx) });
    // About 1.5 s alone; the limit leaves room for a busy test machine.
    expect(performance.now() - t0).toBeLessThan(20_000);
  });

  it('laying out 100 elements takes a few milliseconds', () => {
    const els = Array.from({ length: 100 }, (_, i) =>
      textEl('{{productName}} {{mrp}}', { id: `e${i}`, x: (i % 10) * 10, y: Math.floor(i / 10) * 10, w: 9, h: 9, fit: 'wrap' }),
    );
    const d = doc(els);
    run(d);
    const times = Array.from({ length: 20 }, () => {
      const t0 = performance.now();
      run(d);
      return performance.now() - t0;
    });
    // The best run: the others measure how busy the machine is.
    expect(Math.min(...times)).toBeLessThan(8);
  });
});
