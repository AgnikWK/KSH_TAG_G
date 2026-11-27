/**
 * Label sizes and orientation.
 *
 * A label is described the way Zebra rolls are sold: **width across the printer × length along
 * the feed** (the KSH roll is 75 × 125 mm). The tag design can be horizontal (long side across
 * the reader) or vertical. The print PDF page is always the label as it leaves the printer; when
 * the design and the page disagree, the design is turned 90° on the page (as docs/03 does for
 * the standard 125 × 75 tag on the 75 × 125 roll).
 */
import { MAX_BARCODE_MM } from '../barcode/code128';
import { MAX_QR_DOTS, QR_TARGET_MM } from '../barcode/qr';

export type Orientation = 'horizontal' | 'vertical';

export interface LabelSpec {
  /** Across the printhead (roll width), mm. */
  widthMm: number;
  /** Along the feed (label length), mm. */
  lengthMm: number;
  orientation: Orientation;
}

export interface LabelPreset {
  id: string;
  widthMm: number;
  lengthMm: number;
  note: string;
}

/** Sizes offered in the app. Every size prints a QR code (owner's decision, 27 Nov 2026). */
export const LABEL_PRESETS: readonly LabelPreset[] = [
  { id: '51x32', widthMm: 51, lengthMm: 32, note: 'QR tag (default)' },
  { id: '100x50', widthMm: 100, lengthMm: 50, note: 'Medium QR tag' },
  { id: '75x125', widthMm: 75, lengthMm: 125, note: 'Large QR tag' },
];

/** The small QR tag is the default for both Upload CSV and Search & print. */
export const DEFAULT_LABEL: LabelSpec = { widthMm: 51, lengthMm: 32, orientation: 'horizontal' };

/** Limits for a custom size. The GX430t prints at most 104 mm across. */
export const LABEL_LIMITS = { minMm: 20, maxWidthMm: 104, maxLengthMm: 300 } as const;

/** The exact docs/03 tag (125 × 75 design). */
const STANDARD = { w: 125, h: 75, margin: 6 } as const;

/** Below this short side the QR tag is drawn at its original 51 × 32 size (scale 1); bigger labels scale it up. */
export const COMPACT_BELOW_MM = 40;

/** Every label prints a QR code. Code 128 stays in the code (and its tests) but is no longer used for tags. */
export type Symbology = 'code128' | 'qr';

export interface TagGeometry {
  /** Design size as the tag is read (mm). */
  w: number;
  h: number;
  /** Print page size (mm): the label as it leaves the printer. */
  pageW: number;
  pageH: number;
  /** The design is turned 90° on the print page. */
  rotated: boolean;
  /** The exact docs/03 KSH layout (125 × 75). */
  standard: boolean;
  /** Small tag (short side < 40 mm): the Classic QR tag. */
  compact: boolean;
  /** Which code is printed: always 'qr'. */
  symbology: Symbology;
  /** Most room for the QR side (mm). */
  qrRoomMm: number;
  /** How much the 51 × 32 QR design is scaled up for this label (1 on small labels, up to 2.5). */
  qrScale: number;
  /** Preferred QR size (mm) and the largest square (printer dots) for this label. */
  qrTargetMm: number;
  qrMaxDots: number;
  /** Side margin (mm). */
  marginMm: number;
  /** Most room the barcode may take, quiet zones included (mm). */
  barcodeRoomMm: number;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function labelGeometry(label: LabelSpec = DEFAULT_LABEL): TagGeometry {
  const long = Math.max(label.widthMm, label.lengthMm);
  const short = Math.min(label.widthMm, label.lengthMm);
  const [w, h] = label.orientation === 'horizontal' ? [long, short] : [short, long];
  const standard = w === STANDARD.w && h === STANDARD.h;
  const marginMm = standard ? STANDARD.margin : Math.min(6, Math.max(2, round1(w * 0.048)));
  const compact = !standard && short < COMPACT_BELOW_MM;
  // The QR design was made for 51 × 32; bigger labels get the same design scaled (fonts, gaps, QR).
  const fitScale = w >= h ? Math.min(w / 51, h / 32) : Math.min(w / 32, h / 51);
  const qrScale = compact ? 1 : Math.round(Math.min(2.5, Math.max(1, fitScale)) * 100) / 100;
  // QR room: landscape = the band between the name and the code lines; portrait = the width.
  const qrRoomMm = round1(w >= h ? Math.min(h - 16.5 * qrScale, w * 0.4) : Math.min(w - 8.8 * qrScale, h * 0.4));
  return {
    w,
    h,
    pageW: label.widthMm,
    pageH: label.lengthMm,
    rotated: w !== label.widthMm,
    standard,
    compact,
    symbology: 'qr',
    qrRoomMm,
    qrScale,
    qrTargetMm: Math.round(QR_TARGET_MM * qrScale * 10) / 10,
    qrMaxDots: Math.round(MAX_QR_DOTS * qrScale),
    marginMm,
    barcodeRoomMm: standard ? MAX_BARCODE_MM : round1(w - 2 * marginMm),
  };
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** "51 × 32 mm" (width across the printer × length). */
export function labelName(label: LabelSpec): string {
  return `${fmt(label.widthMm)} × ${fmt(label.lengthMm)} mm`;
}

/** "51x32mm-vertical" for file names. */
export function labelFileTag(label: LabelSpec): string {
  return `${fmt(label.widthMm)}x${fmt(label.lengthMm)}mm${label.orientation === 'vertical' ? '-vertical' : ''}`;
}

export function isDefaultLabel(label: LabelSpec): boolean {
  return sameLabel(label, DEFAULT_LABEL);
}

export function sameLabel(a: LabelSpec, b: LabelSpec): boolean {
  return a.widthMm === b.widthMm && a.lengthMm === b.lengthMm && a.orientation === b.orientation;
}

export function presetFor(label: LabelSpec): LabelPreset | null {
  return LABEL_PRESETS.find((p) => p.widthMm === label.widthMm && p.lengthMm === label.lengthMm) ?? null;
}

/** Check a custom size. Returns a message for the person, or null when it is fine. */
export function checkCustomSize(widthMm: number, lengthMm: number): string | null {
  const { minMm, maxWidthMm, maxLengthMm } = LABEL_LIMITS;
  if (!Number.isFinite(widthMm) || !Number.isFinite(lengthMm)) return 'Type both sizes in mm.';
  if (widthMm < minMm || lengthMm < minMm) return `The smallest size is ${minMm} mm.`;
  if (widthMm > maxWidthMm) return `The printer prints at most ${maxWidthMm} mm across.`;
  if (lengthMm > maxLengthMm) return `The longest label allowed is ${maxLengthMm} mm.`;
  return null;
}

/** Parse a stored/typed label; null when it is not a usable label. */
export function parseLabel(value: unknown): LabelSpec | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  const widthMm = Number(v.widthMm);
  const lengthMm = Number(v.lengthMm);
  const orientation = v.orientation === 'vertical' ? 'vertical' : v.orientation === 'horizontal' ? 'horizontal' : null;
  if (!orientation || checkCustomSize(widthMm, lengthMm)) return null;
  return { widthMm: round1(widthMm), lengthMm: round1(lengthMm), orientation };
}
