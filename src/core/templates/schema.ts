/**
 * A tag template: a JSON document with a label size and a list of elements (first = bottom).
 *
 * Coordinates are mm from the TOP-LEFT of the design, y down (the way the editor works). x, y, w, h
 * are always the box as it is seen on the tag, after rotation, so moving, resizing and snapping
 * never need rotation maths. compile.ts turns a template + one tag into drawing instructions.
 */
import { z } from 'zod';
import { checkCustomSize, parseLabel } from '../tags/label/label';

export const SCHEMA_VERSION = 1;
export const MAX_ELEMENTS = 150;
/** Largest saved template (characters of JSON), logos included. */
export const MAX_DOC_CHARS = 300_000;
export const ROTATIONS = [0, 90, 180, 270] as const;
/** Clockwise, as seen on the tag. */
export type Rotation = (typeof ROTATIONS)[number];

const mm = z.number().min(-300).max(600);
const size = z.number().min(0.1).max(600);

const base = {
  id: z.string().regex(/^[\w-]{1,40}$/),
  name: z.string().max(60).default(''),
  x: mm,
  y: mm,
  w: size,
  h: size,
  rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).default(0),
  locked: z.boolean().default(false),
  hidden: z.boolean().default(false),
  /** Printed only when this field has a value (e.g. "Size" on old SKUs). Empty = always. */
  showIf: z.string().max(80).default(''),
};

const textElement = z.object({
  ...base,
  type: z.literal('text'),
  /** Static text with `{{field}}` / `{{field|format}}` placeholders (tokens.ts). */
  content: z.string().max(1000),
  bold: z.boolean().default(false),
  sizePt: z.number().min(3).max(200),
  /** Never shrunk below this when fitting. */
  minSizePt: z.number().min(3).max(200).default(4),
  align: z.enum(['left', 'center', 'right']).default('left'),
  valign: z.enum(['top', 'middle', 'bottom']).default('top'),
  /** shrink: one line per typed line · wrap: break words, then shrink · clip: keep the size, cut with "…". */
  fit: z.enum(['shrink', 'wrap', 'clip']).default('shrink'),
  lineHeight: z.number().min(0.8).max(3).default(1.1),
  /** Extra space between letters (pt). */
  tracking: z.number().min(0).max(20).default(0),
  strike: z.boolean().default(false),
  color: z.enum(['black', 'white']).default('black'),
});

/** The box of a code includes its white border, so what other elements must keep clear of never depends on the data. */
const codeElement = z.object({
  ...base,
  type: z.literal('code'),
  symbology: z.enum(['qr', 'code128', 'ean13']).default('qr'),
  content: z.string().max(500).default('{{scanIdentifier}}'),
  /** QR error correction. */
  ecl: z.enum(['L', 'M', 'Q', 'H']).default('M'),
  /** Square / narrow-bar size in printer dots; 0 = the biggest that fits the box. */
  dots: z.number().int().min(0).max(40).default(0),
});

const lineElement = z.object({
  ...base,
  type: z.literal('line'),
  /** Drawn along the longer side of the box, through its middle. */
  strokePt: z.number().min(0.25).max(20).default(0.5),
});

const rectElement = z.object({
  ...base,
  type: z.literal('rect'),
  fill: z.enum(['none', 'black', 'white']).default('none'),
  /** Border width; 0 = no border. Drawn inside the box. */
  strokePt: z.number().min(0).max(20).default(0.5),
});

const imageElement = z.object({
  ...base,
  type: z.literal('image'),
  /** Black-and-white PNG made in the browser. No SVG, no remote addresses. */
  src: z
    .string()
    .max(200_000)
    .regex(/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/, 'must be an embedded PNG'),
  /** Pixel size, to keep the proportions. */
  pxW: z.number().int().min(1).max(4000),
  pxH: z.number().int().min(1).max(4000),
});

export const elementSchema = z.discriminatedUnion('type', [textElement, codeElement, lineElement, rectElement, imageElement]);

const labelSchema = z
  .object({ widthMm: z.number(), lengthMm: z.number(), orientation: z.enum(['horizontal', 'vertical']) })
  .superRefine((l, ctx) => {
    const problem = checkCustomSize(l.widthMm, l.lengthMm);
    if (problem) ctx.addIssue({ code: 'custom', message: problem });
  })
  .transform((l) => parseLabel(l) ?? l);

export const templateSchema = z
  .object({
    schemaVersion: z.literal(SCHEMA_VERSION),
    name: z.string().trim().min(1, 'Give the template a name.').max(60),
    label: labelSchema,
    elements: z.array(elementSchema).max(MAX_ELEMENTS, `At most ${MAX_ELEMENTS} elements.`),
  })
  .superRefine((t, ctx) => {
    if (new Set(t.elements.map((e) => e.id)).size !== t.elements.length) {
      ctx.addIssue({ code: 'custom', message: 'Two elements have the same id.' });
    }
  });

export type TemplateDoc = z.infer<typeof templateSchema>;
export type TemplateElement = z.infer<typeof elementSchema>;
export type ElementType = TemplateElement['type'];
export type TextElement = Extract<TemplateElement, { type: 'text' }>;
export type CodeElement = Extract<TemplateElement, { type: 'code' }>;
export type LineElement = Extract<TemplateElement, { type: 'line' }>;
export type RectElement = Extract<TemplateElement, { type: 'rect' }>;
export type ImageElement = Extract<TemplateElement, { type: 'image' }>;

/** Older versions → current, one step at a time: `n` turns a version n document into version n + 1. */
const MIGRATIONS: Record<number, (doc: Record<string, unknown>) => Record<string, unknown>> = {};

export type ParsedTemplate = { ok: true; doc: TemplateDoc } | { ok: false; error: string };

/** Check anything claiming to be a template (file, database, request). */
export function parseTemplate(value: unknown): ParsedTemplate {
  const notTemplate = { ok: false, error: 'This is not a template file.' } as const;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return notTemplate;
  let doc = value as Record<string, unknown>;
  const version = doc.schemaVersion;
  if (typeof version !== 'number') return notTemplate;
  if (version > SCHEMA_VERSION) return { ok: false, error: 'This template was made with a newer version of the app.' };
  for (let v = version; v < SCHEMA_VERSION; v++) {
    const step = MIGRATIONS[v];
    if (!step) return { ok: false, error: `Template version ${version} is not supported.` };
    doc = step(doc);
  }
  const r = templateSchema.safeParse(doc);
  if (!r.success) {
    const issue = r.error.issues[0];
    const where = issue.path.join('.');
    return { ok: false, error: `The template is not valid${where ? ` (${where})` : ''}: ${issue.message}` };
  }
  if (JSON.stringify(r.data).length > MAX_DOC_CHARS) {
    return { ok: false, error: 'The template is too big. Use a smaller logo.' };
  }
  return { ok: true, doc: r.data };
}

/** A new element with the defaults filled in. */
export function makeElement(input: z.input<typeof elementSchema>): TemplateElement {
  return elementSchema.parse(input);
}
