import { describe, expect, it } from 'vitest';
import { BUILTIN_TEMPLATES, makeElement } from '@/core/templates';
import {
  initialStudioState,
  studioReducer,
  type StudioAction,
  type StudioState,
} from '@/features/tag-studio/state/studio-reducer';
import { header, metrics } from '../helpers/fixtures';

const ctx = { metrics, date: new Date(2026, 10, 27) };
const base = BUILTIN_TEMPLATES[0].doc;
const CSV = [`${header},Brand`, 'A1,One,,,100,50,2,Acme', `${'X'.repeat(80)},Long code,,,100,50,1,Acme`].join('\n');
const run = (...actions: StudioAction[]): StudioState => actions.reduce(studioReducer, initialStudioState);
const load: StudioAction = { type: 'loaded', name: 'x.csv', content: { kind: 'csv', text: CSV } };
const use = (doc = base): StudioAction => ({ type: 'setTemplate', template: { key: 'k', doc, ctx } });
const withText = (content: string) => ({
  ...base,
  elements: [...base.elements, makeElement({ type: 'text', id: 'extra', content, x: 40, y: 22, w: 8, h: 2, sizePt: 4 })],
});

describe('a template in Upload CSV', () => {
  it('a code that does not fit the template is an error row, whichever comes first: file or template', () => {
    for (const s of [run(load, use()), run(use(), load)]) {
      expect(s.rows.map((r) => r.status)).toEqual(['ready', 'error']);
      expect(s.rows[1].errors[0]).toContain('too small');
      expect(s.extraColumns).toEqual(['Brand']);
    }
  });

  it('going back to Classic gives exactly the rows Classic gives', () => {
    const plain = run(load).rows.map((r) => ({ ...r, id: '' }));
    const back = run(load, use(), { type: 'setTemplate', template: null }).rows.map((r) => ({ ...r, id: '' }));
    expect(back).toEqual(plain);
  });

  it('editing copies keeps the template check, and undo of a removal checks again', () => {
    const s = run(load, use());
    const bad = s.rows[1].id;
    expect(studioReducer(s, { type: 'setCopies', id: bad, value: '5' }).rows[1].status).toBe('error');
    expect(studioReducer(s, { type: 'setAllCopies', value: '3' }).rows.map((r) => r.status)).toEqual(['ready', 'error']);
    const classic = run(load, { type: 'setLabel', label: { widthMm: 100, lengthMm: 50, orientation: 'horizontal' } });
    const row = classic.rows[1];
    let t = studioReducer(classic, { type: 'remove', id: row.id });
    t = studioReducer(t, use());
    t = studioReducer(t, { type: 'restore', row, sourceKey: t.sourceKey });
    expect(t.rows[1].status).toBe('error');
  });

  it('a missing column stops every row; a present one prints', () => {
    expect(run(load, use(withText('{{x:Brand}}'))).rows[0].status).toBe('ready');
    const s = run(load, use(withText('{{x:Fabric}}')));
    expect(s.rows[0].errors).toEqual(['The data has no "Fabric" column']);
  });

  it('the template is kept when another file is loaded or the list is cleared', () => {
    expect(run(use(), load, { type: 'clear' }).template?.key).toBe('k');
  });
});
