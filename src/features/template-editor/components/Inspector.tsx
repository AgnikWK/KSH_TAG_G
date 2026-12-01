'use client';
import { useRef } from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalSpaceAround,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalSpaceAround,
  ArrowDownToLine,
  ArrowUpToLine,
  Bold,
  CircleAlert,
  Copy,
  RotateCw,
  Strikethrough,
  TextAlignCenter,
  TextAlignEnd,
  TextAlignStart,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { DOT_MM, LABEL_LIMITS, LABEL_PRESETS, checkCustomSize, presetFor } from '@/core/tags';
import {
  FIELDS,
  FORMATS,
  extraFieldId,
  fieldDef,
  token,
  usedFields,
  type CodeElement,
  type TemplateElement,
  type TextElement,
} from '@/core/templates';
import { cn } from '@/lib/utils/cn';
import { useToast } from '@/components/ui/Toaster';
import { useCommands, useEditor, useEditorEnv } from './EditorContext';
import { IconButton, NumberInput, Row, Section, Segmented, Select, inputClass } from './inputs';

export function Inspector() {
  const elements = useEditor((s) => s.doc.elements);
  const selection = useEditor((s) => s.selection);
  const picked = elements.filter((e) => selection.includes(e.id));
  return (
    <>
      {picked.length === 0 ? <LabelSettings /> : <ElementSettings key={selection.join()} picked={picked} />}
      <IssueList />
    </>
  );
}

// ---- nothing selected: the label --------------------------------------------------------------

function LabelSettings() {
  const cmd = useCommands();
  const label = useEditor((s) => s.doc.label);
  const { toast } = useToast();
  const preset = presetFor(label);
  const setSize = (widthMm: number, lengthMm: number) => {
    const problem = checkCustomSize(widthMm, lengthMm);
    if (problem) toast({ tone: 'warning', title: problem });
    else cmd.setLabel({ ...label, widthMm: Math.round(widthMm * 10) / 10, lengthMm: Math.round(lengthMm * 10) / 10 });
  };
  return (
    <>
      <Section title="Label">
        <Row label="Size">
          {(id) => (
            <Select
              id={id}
              value={preset?.id ?? 'custom'}
              options={[
                ...LABEL_PRESETS.map((p) => ({ value: p.id, label: `${p.widthMm} × ${p.lengthMm} mm` })),
                { value: 'custom', label: 'Custom' },
              ]}
              onChange={(v) => {
                const p = LABEL_PRESETS.find((x) => x.id === v);
                if (p) setSize(p.widthMm, p.lengthMm);
              }}
            />
          )}
        </Row>
        <div className="grid grid-cols-2 gap-2">
          <NumberInput
            label="Width across the printer"
            value={label.widthMm}
            min={LABEL_LIMITS.minMm}
            max={LABEL_LIMITS.maxWidthMm}
            prefix="W"
            suffix="mm"
            onChange={(v) => setSize(v, label.lengthMm)}
          />
          <NumberInput
            label="Length along the feed"
            value={label.lengthMm}
            min={LABEL_LIMITS.minMm}
            max={LABEL_LIMITS.maxLengthMm}
            prefix="L"
            suffix="mm"
            onChange={(v) => setSize(label.widthMm, v)}
          />
        </div>
        <Row label="Read">
          {() => (
            <Segmented
              label="Orientation"
              value={label.orientation}
              options={[
                { value: 'horizontal', label: 'Horizontal' },
                { value: 'vertical', label: 'Vertical' },
              ]}
              onChange={(orientation) => cmd.setLabel({ ...label, orientation })}
            />
          )}
        </Row>
        <p className="text-xs text-slate-500">Width across the printer × length, as on the roll. Elements keep their place.</p>
      </Section>
      <Section title="Keys">
        <dl className="grid grid-cols-[1fr_auto] gap-y-1 text-xs text-slate-600">
          {[
            ['Move one printer dot / 1 mm', '← ↑ → ↓ / Shift'],
            ['Undo / redo', 'Ctrl Z / Ctrl Y'],
            ['Duplicate', 'Ctrl D'],
            ['Select all', 'Ctrl A'],
            ['No snapping while dragging', 'Alt'],
            ['Zoom', 'Ctrl wheel'],
          ].map(([what, key]) => (
            <div key={what} className="contents">
              <dt>{what}</dt>
              <dd className="text-right text-slate-400">{key}</dd>
            </div>
          ))}
        </dl>
      </Section>
    </>
  );
}

// ---- elements ---------------------------------------------------------------------------------

/** The common value, or null when the selected elements differ. */
function same<T>(values: T[]): T | null {
  return values.every((v) => v === values[0]) ? values[0] : null;
}

function ElementSettings({ picked }: { picked: TemplateElement[] }) {
  const { extraColumns } = useEditorEnv();
  const cmd = useCommands();
  const ids = picked.map((e) => e.id);
  const one = picked.length === 1 ? picked[0] : null;
  const locked = picked.every((e) => e.locked);
  const set = (patch: Record<string, unknown>, merge?: string) => cmd.update(ids, patch, merge);
  const number = (key: 'x' | 'y' | 'w' | 'h', prefix: string, label: string) => (
    <NumberInput
      label={label}
      prefix={prefix}
      suffix="mm"
      step={0.1}
      min={key === 'w' || key === 'h' ? 0.1 : -300}
      max={600}
      disabled={locked}
      value={same(picked.map((e) => e[key]))}
      onChange={(v) => set({ [key]: v }, `${key}-${ids.join()}`)}
    />
  );
  const fields = [
    { value: '', label: 'Always' },
    ...FIELDS.map((f) => ({ value: f.id, label: `${f.label} has a value` })),
    ...extraColumns.map((c) => ({ value: extraFieldId(c), label: `${c} has a value` })),
  ];
  const texts = picked.filter((e): e is TextElement => e.type === 'text');

  return (
    <>
      <Section
        title={one ? one.name || one.type : `${picked.length} elements`}
        action={
          <div className="flex">
            <IconButton label="Duplicate" shortcut="Ctrl D" onClick={cmd.duplicate}>
              <Copy className="size-4" />
            </IconButton>
            <IconButton
              label="Delete"
              shortcut="Del"
              disabled={locked}
              onClick={() => cmd.remove(ids)}
              className="hover:text-rose-700"
            >
              <Trash2 className="size-4" />
            </IconButton>
          </div>
        }
      >
        {locked && (
          <p className="rounded-md bg-slate-100 px-2.5 py-1.5 text-xs text-slate-600">Locked. Unlock it in Layers to move it.</p>
        )}
        <div className="flex items-center justify-between">
          {(
            [
              ['left', 'Align left', AlignStartVertical],
              ['center', 'Align centre', AlignCenterVertical],
              ['right', 'Align right', AlignEndVertical],
              ['top', 'Align top', AlignStartHorizontal],
              ['middle', 'Align middle', AlignCenterHorizontal],
              ['bottom', 'Align bottom', AlignEndHorizontal],
            ] as const
          ).map(([how, label, Icon]) => (
            <IconButton key={how} label={one ? `${label} of label` : label} disabled={locked} onClick={() => cmd.align(how)}>
              <Icon className="size-4" />
            </IconButton>
          ))}
          <IconButton label="Equal gaps across" disabled={picked.length < 3} onClick={() => cmd.distribute('x')}>
            <AlignHorizontalSpaceAround className="size-4" />
          </IconButton>
          <IconButton label="Equal gaps down" disabled={picked.length < 3} onClick={() => cmd.distribute('y')}>
            <AlignVerticalSpaceAround className="size-4" />
          </IconButton>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {number('x', 'X', 'Left')}
          {number('y', 'Y', 'Top')}
          {number('w', 'W', 'Width')}
          {number('h', 'H', 'Height')}
        </div>
        <div className="flex items-center gap-1">
          <IconButton label="Turn 90°" shortcut="R" disabled={locked} onClick={cmd.rotate}>
            <RotateCw className="size-4" />
          </IconButton>
          {one && <span className="text-sm text-slate-500 tabular-nums">{one.rotation}°</span>}
          <span className="flex-1" />
          <IconButton label="Bring to front" onClick={() => cmd.order('front')}>
            <ArrowUpToLine className="size-4" />
          </IconButton>
          <IconButton label="Send to back" onClick={() => cmd.order('back')}>
            <ArrowDownToLine className="size-4" />
          </IconButton>
        </div>
      </Section>

      {one?.type === 'text' && <TextContent el={one} />}
      {texts.length === picked.length && <TextStyle els={texts} />}
      {one?.type === 'code' && <CodeSettings el={one} />}
      {one && (one.type === 'line' || one.type === 'rect') && (
        <Section title={one.type === 'line' ? 'Line' : 'Box'}>
          {one.type === 'rect' && (
            <Row label="Fill">
              {() => (
                <Segmented
                  label="Fill"
                  value={one.fill}
                  options={[
                    { value: 'none', label: 'None' },
                    { value: 'black', label: 'Black' },
                    { value: 'white', label: 'White' },
                  ]}
                  onChange={(fill) => set({ fill })}
                />
              )}
            </Row>
          )}
          <Row label="Thickness">
            {(id) => (
              <NumberInput
                id={id}
                value={one.strokePt}
                min={one.type === 'line' ? 0.25 : 0}
                max={20}
                step={0.25}
                suffix="pt"
                onChange={(strokePt) => set({ strokePt }, `stroke-${one.id}`)}
              />
            )}
          </Row>
        </Section>
      )}
      {one?.type === 'image' && (
        <Section title="Logo">
          <p className="text-xs text-slate-500">Printed in black and white. It keeps its proportions inside the box.</p>
        </Section>
      )}
      <Section title="Show">
        <Row label="Print">
          {(id) => (
            <Select
              id={id}
              value={same(picked.map((e) => e.showIf)) ?? ''}
              options={withCurrent(fields, one?.showIf)}
              onChange={(showIf) => set({ showIf })}
            />
          )}
        </Row>
      </Section>
    </>
  );
}

/** A value saved earlier (e.g. a column of another file) stays in the list. */
function withCurrent(options: Array<{ value: string; label: string }>, current?: string) {
  if (!current || options.some((o) => o.value === current)) return options;
  return [...options, { value: current, label: `${fieldDef(current)?.label ?? current} has a value` }];
}

function TextContent({ el }: { el: TextElement }) {
  const { extraColumns } = useEditorEnv();
  const cmd = useCommands();
  const box = useRef<HTMLTextAreaElement>(null);
  const set = (content: string) => cmd.update([el.id], { content: content.slice(0, 1000) }, `type-${el.id}`);

  const insert = (text: string) => {
    const t = box.current;
    const from = t?.selectionStart ?? el.content.length;
    const to = t?.selectionEnd ?? el.content.length;
    set(el.content.slice(0, from) + text + el.content.slice(to));
    requestAnimationFrame(() => {
      t?.focus();
      t?.setSelectionRange(from + text.length, from + text.length);
    });
  };
  const formatted = usedFields(el.content).flatMap((id) => {
    const def = fieldDef(id);
    return def ? [{ id, def }] : [];
  });

  return (
    <Section title="Text">
      <textarea
        ref={box}
        aria-label="Text with fields"
        value={el.content}
        maxLength={1000}
        rows={3}
        spellCheck={false}
        onChange={(e) => set(e.target.value)}
        className={cn(inputClass, 'h-auto resize-y py-1.5 font-mono text-[13px] leading-snug')}
      />
      <select
        aria-label="Insert a field"
        value=""
        onChange={(e) => e.target.value && insert(token(e.target.value))}
        className={inputClass}
      >
        <option value="">+ Insert field…</option>
        {FIELDS.map((f) => (
          <option key={f.id} value={f.id}>
            {f.label}
          </option>
        ))}
        {extraColumns.map((c) => (
          <option key={c} value={extraFieldId(c)}>
            {c} (extra column)
          </option>
        ))}
      </select>
      {formatted.map(({ id, def }) => (
        <Row key={id} label={def.label}>
          {(rowId) => (
            <Select
              id={rowId}
              value={formatOf(el.content, id)}
              options={[{ value: '', label: 'As usual' }, ...FORMATS[def.kind].map((f) => ({ value: f.id, label: f.label }))]}
              onChange={(format) => set(setFormat(el.content, id, format))}
            />
          )}
        </Row>
      ))}
    </Section>
  );
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const tokenRe = (id: string, flags = '') => new RegExp(`\\{\\{\\s*${escape(id)}\\s*(?:\\|([^{}|]*))?\\}\\}`, flags);
const formatOf = (content: string, id: string) => tokenRe(id).exec(content)?.[1]?.trim() ?? '';
const setFormat = (content: string, id: string, format: string) => content.replace(tokenRe(id, 'g'), () => token(id, format));

function TextStyle({ els }: { els: TextElement[] }) {
  const cmd = useCommands();
  const ids = els.map((e) => e.id);
  const key = ids.join();
  const set = (patch: Partial<TextElement>, merge?: string) => cmd.update(ids, patch, merge);
  const val = <K extends keyof TextElement>(k: K) => same(els.map((e) => e[k]));
  const bold = els.every((e) => e.bold);
  const strike = els.every((e) => e.strike);
  return (
    <Section title="Style">
      <div className="flex items-center gap-2">
        <div className="w-24">
          <NumberInput
            label="Text size"
            value={val('sizePt')}
            min={3}
            max={200}
            step={0.5}
            suffix="pt"
            onChange={(sizePt) => set({ sizePt }, `size-${key}`)}
          />
        </div>
        <IconButton label="Bold" shortcut="Ctrl B" active={bold} onClick={() => set({ bold: !bold })}>
          <Bold className="size-4" />
        </IconButton>
        <IconButton label="Strike through" active={strike} onClick={() => set({ strike: !strike })}>
          <Strikethrough className="size-4" />
        </IconButton>
        <div className="flex-1">
          <Segmented
            label="Colour"
            value={val('color')}
            options={[
              { value: 'black', label: 'Black' },
              { value: 'white', label: 'White' },
            ]}
            onChange={(color) => set({ color })}
          />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Segmented
          label="Align text"
          value={val('align')}
          options={[
            { value: 'left', label: 'Left', icon: <TextAlignStart className="size-4" /> },
            { value: 'center', label: 'Centre', icon: <TextAlignCenter className="size-4" /> },
            { value: 'right', label: 'Right', icon: <TextAlignEnd className="size-4" /> },
          ]}
          onChange={(align) => set({ align })}
        />
        <Segmented
          label="Vertical place in the box"
          value={val('valign')}
          options={[
            { value: 'top', label: 'Top' },
            { value: 'middle', label: 'Mid' },
            { value: 'bottom', label: 'Low' },
          ]}
          onChange={(valign) => set({ valign })}
        />
      </div>
      <Row label="Too long">
        {(id) => (
          <Select
            id={id}
            value={val('fit') ?? 'shrink'}
            options={[
              { value: 'shrink', label: 'Make smaller' },
              { value: 'wrap', label: 'More lines, then smaller' },
              { value: 'clip', label: 'Cut with …' },
            ]}
            onChange={(fit) => set({ fit })}
          />
        )}
      </Row>
      {val('fit') !== 'clip' && (
        <Row label="Not below">
          {(id) => (
            <NumberInput
              id={id}
              value={val('minSizePt')}
              min={3}
              max={200}
              step={0.5}
              suffix="pt"
              onChange={(minSizePt) => set({ minSizePt }, `min-${key}`)}
            />
          )}
        </Row>
      )}
      <Row label="Line height">
        {(id) => (
          <NumberInput
            id={id}
            value={val('lineHeight')}
            min={0.8}
            max={3}
            step={0.1}
            onChange={(lineHeight) => set({ lineHeight }, `lh-${key}`)}
          />
        )}
      </Row>
      <Row label="Letter gap">
        {(id) => (
          <NumberInput
            id={id}
            value={val('tracking')}
            min={0}
            max={20}
            step={0.1}
            suffix="pt"
            onChange={(tracking) => set({ tracking }, `tr-${key}`)}
          />
        )}
      </Row>
    </Section>
  );
}

function CodeSettings({ el }: { el: CodeElement }) {
  const { extraColumns } = useEditorEnv();
  const cmd = useCommands();
  const set = (patch: Partial<CodeElement>, merge?: string) => cmd.update([el.id], patch, merge);
  const qr = el.symbology === 'qr';
  const min = qr ? 5 : el.symbology === 'ean13' ? 4 : 3;
  const fields = [
    { value: token('scanIdentifier'), label: 'Scan code (for billing)' },
    ...FIELDS.filter((f) => f.id !== 'scanIdentifier').map((f) => ({ value: token(f.id), label: f.label })),
    ...extraColumns.map((c) => ({ value: token(extraFieldId(c)), label: `${c} (extra column)` })),
  ];
  const known = fields.some((f) => f.value === el.content);
  return (
    <Section title="Code">
      <Row label="Type">
        {(id) => (
          <Select
            id={id}
            value={el.symbology}
            options={[
              { value: 'qr', label: 'QR code' },
              { value: 'code128', label: 'Code 128' },
              { value: 'ean13', label: 'EAN-13' },
            ]}
            onChange={(symbology) => set({ symbology, dots: 0 })}
          />
        )}
      </Row>
      <Row label="Holds">
        {(id) => (
          <Select
            id={id}
            value={known ? el.content : 'typed'}
            options={[...fields, { value: 'typed', label: 'Typed text' }]}
            onChange={(v) => set({ content: v === 'typed' ? '' : v })}
          />
        )}
      </Row>
      {!known && (
        <input
          aria-label="Text in the code"
          value={el.content}
          maxLength={500}
          placeholder="https://… or any text"
          onChange={(e) => set({ content: e.target.value }, `type-${el.id}`)}
          className={inputClass}
        />
      )}
      {qr && (
        <Row label="Damage-safe">
          {(id) => (
            <Select
              id={id}
              value={el.ecl}
              options={[
                { value: 'L', label: 'Low (7%), smallest' },
                { value: 'M', label: 'Normal (15%)' },
                { value: 'Q', label: 'High (25%)' },
                { value: 'H', label: 'Highest (30%)' },
              ]}
              onChange={(ecl) => set({ ecl })}
            />
          )}
        </Row>
      )}
      <Row label={qr ? 'Square' : 'Thin bar'}>
        {(id) => (
          <Select
            id={id}
            value={el.dots}
            options={[
              { value: 0, label: 'Fill the box' },
              ...Array.from({ length: (qr ? 24 : 10) - min + 1 }, (_, i) => i + min).map((d) => ({
                value: d,
                label: `${d} dots (${(d * DOT_MM).toFixed(2)} mm)`,
              })),
            ]}
            onChange={(dots) => set({ dots })}
          />
        )}
      </Row>
      <p className="text-xs text-slate-500">The box includes the white border scanners need. Keep other things out of it.</p>
      {el.content === token('scanIdentifier') && <p className="text-xs text-emerald-700">Scans at the billing counter.</p>}
    </Section>
  );
}

function IssueList() {
  const { issues } = useEditorEnv();
  const cmd = useCommands();
  const elements = useEditor((s) => s.doc.elements);
  if (issues.length === 0) return null;
  const name = (id: string | null) => elements.find((e) => e.id === id)?.name;
  return (
    <Section title={`Check (${issues.length})`}>
      <ul className="space-y-1" data-testid="issues">
        {issues.map((i, n) => (
          <li key={n}>
            <button
              type="button"
              disabled={!i.elementId}
              onClick={() => i.elementId && cmd.select([i.elementId])}
              className={cn(
                'flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left text-xs',
                i.level === 'error' ? 'bg-rose-50 text-rose-800' : 'bg-amber-50 text-amber-900',
              )}
            >
              {i.level === 'error' ? (
                <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
              ) : (
                <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
              )}
              <span>
                {name(i.elementId) && <strong className="font-semibold">{name(i.elementId)}: </strong>}
                {i.message}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Section>
  );
}
