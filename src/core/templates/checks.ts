/** The publish gate: what must be right before a template is offered to everyone. */
import type { TagData } from '../tags/types';
import { compileTemplate, type CompileContext, type Issue } from './compile';
import { FIELDS, extraColumn, hasValue, isExtraField } from './fields';
import type { TemplateDoc, TemplateElement } from './schema';
import { parseContent, usedFields } from './tokens';

/** Ordinary tags, used as editor sample data. */
export const SAMPLE_TAG: TagData = {
  scanIdentifier: '15-M-PANT-MKI-26-Q20-HYS-11',
  productName: "Men's Casual Pants",
  color: '',
  size: '',
  layout: 'new',
  mrp: 1190,
  ourPrice: 595,
  youSave: 595,
  skuLine: 'SKU : 15-M-PANT-MKI-26-Q20-HYS-11',
  barcodeDots: 0,
};

export const SAMPLE_OLD_TAG: TagData = {
  scanIdentifier: 'bt539cfe',
  productName: 'Baby Boys Casual T-shirt Shorts',
  color: 'Red',
  size: '0M – 2Y',
  layout: 'old',
  mrp: 998,
  ourPrice: 282,
  youSave: 716,
  skuLine: 'SKU : bt539cfe  |  Color : Red  |  Size : 0M – 2Y',
  barcodeDots: 0,
};

/** Long but realistic values: every box should still look right. */
export const STRESS_TAG: TagData = {
  scanIdentifier: '15-M-SHIRT-MKI-26-Q200-HYS-11',
  productName: "Men's Premium Cotton Full Sleeve Casual Checked Shirt",
  color: 'Navy Blue Melange',
  size: '18 – 24 Months',
  layout: 'old',
  mrp: 12999.5,
  ourPrice: 10499,
  youSave: 2501,
  skuLine: '',
  barcodeDots: 0,
};

/** Fields an element depends on. */
export function elementFields(el: TemplateElement): string[] {
  const ids = el.type === 'text' || el.type === 'code' ? usedFields(el.content) : [];
  return el.showIf ? [...new Set([...ids, el.showIf])] : ids;
}

/** Extra columns the template needs, e.g. ["Brand"]. Hidden elements do not count. */
export function neededColumns(doc: TemplateDoc): string[] {
  const ids = doc.elements
    .filter((e) => !e.hidden)
    .flatMap((e) => (e.type === 'text' || e.type === 'code' ? usedFields(e.content) : []));
  return [...new Set(ids.filter(isExtraField).map(extraColumn))];
}

/** The tag with a stand-in for every extra column the template uses, so missing columns do not hide other problems. */
export function withExtras(tag: TagData, doc: TemplateDoc): TagData {
  const cols = doc.elements.flatMap(elementFields).filter(isExtraField).map(extraColumn);
  if (cols.length === 0) return tag;
  return { ...tag, extra: { ...Object.fromEntries(cols.map((c) => [c, c])), ...tag.extra } };
}

const PRICE_TEXT = /(₹|\brs\.?|\binr\b)\s*\d|\d+\.\d{2}\b/i;

export function publishIssues(doc: TemplateDoc, ctx: CompileContext): Issue[] {
  const issues: Issue[] = [];
  const general = (level: Issue['level'], message: string) => issues.push({ elementId: null, level, message });
  const shown = doc.elements.filter((e) => !e.hidden);
  const texts = shown.filter((e) => e.type === 'text');

  // Must be on every tag, so "show only if" does not count.
  const codes = shown.filter((e) => e.type === 'code' && e.content.trim() === '{{scanIdentifier}}' && !e.showIf);
  if (codes.length === 0) general('error', 'Add a QR or barcode that holds exactly the Scan code');
  const always = new Set(texts.filter((e) => !e.showIf).flatMap((e) => usedFields(e.content)));
  if (!always.has('mrp')) general('error', 'Add the MRP field');
  if (!always.has('ourPrice')) general('error', 'Add the Our price field');

  for (const el of doc.elements) {
    if (el.showIf && !isExtraField(el.showIf) && !FIELDS.some((f) => f.id === el.showIf)) {
      issues.push({ elementId: el.id, level: 'error', message: `"Show only if" uses an unknown field (${el.showIf})` });
    }
  }
  for (const el of texts) {
    const typed = parseContent(el.content)
      .map((p) => (p.kind === 'text' ? p.text : ' '))
      .join('');
    if (PRICE_TEXT.test(typed)) {
      issues.push({ elementId: el.id, level: 'warning', message: 'A price is typed in: it will be the same on every tag' });
    }
  }
  const allText = texts
    .map((e) => e.content)
    .join(' ')
    .toLowerCase();
  if (!/mfg|mkt|market|manufactur/.test(allText)) general('warning', 'No "Mfg/Mkt" line with the company name');
  if (!/country of origin/.test(allText)) general('warning', 'No "Country of Origin" line');
  if (!/tax/.test(allText)) general('warning', 'No "Incl. of all taxes" line next to the MRP');

  const seen = new Set<string>();
  for (const [tag, suffix] of [
    [SAMPLE_TAG, ''],
    [SAMPLE_OLD_TAG, ''],
    [STRESS_TAG, ' (with long values)'],
  ] as const) {
    for (const i of compileTemplate(doc, withExtras(tag, doc), ctx).issues) {
      const key = `${i.elementId}|${i.message}`;
      if (seen.has(key)) continue;
      seen.add(key);
      issues.push({ ...i, message: i.message + suffix });
    }
  }
  return issues;
}

/** Elements that print nothing for this tag because of "show only if" (the editor draws them faded). */
export function skippedElements(doc: TemplateDoc, tag: TagData, date: Date): Set<string> {
  return new Set(doc.elements.filter((e) => e.showIf && !hasValue(e.showIf, tag, date)).map((e) => e.id));
}
