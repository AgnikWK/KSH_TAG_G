/**
 * Draw a tag's shapes (codes, boxes, lines; not text) at 300 dpi, 1 px = 1 printer dot, and scan it
 * with ZXing like a reader would: position, rotation, quiet zone and overlaps all count.
 */
import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  HybridBinarizer,
  MultiFormatReader,
  QRCodeReader,
  RGBLuminanceSource,
} from '@zxing/library';
import { DOT_MM } from '@/core/tags/barcode/code128';
import { quarterTurn, type DrawOp } from '@/core/tags/layout/draw-ops';

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Map2 = (x: number, y: number) => [number, number];

export interface Raster {
  w: number;
  h: number;
  px: Uint8ClampedArray;
  /** Furthest a code edge is from a whole printer dot. */
  offGrid: number;
}

export function rasterize(ops: DrawOp[], W: number, H: number): Raster {
  const w = Math.round(W / DOT_MM);
  const h = Math.round(H / DOT_MM);
  const r: Raster = { w, h, px: new Uint8ClampedArray(w * h).fill(255), offGrid: 0 };
  // Rows are counted from the bottom of the label, where the dot grid starts.
  const paint = (map: Map2, x: number, y: number, bw: number, bh: number, value: number, code: boolean) => {
    const [ax, ay] = map(x, y);
    const [bx, by] = map(x + bw, y + bh);
    const edges = [ax, bx, ay, by].map((v) => v / DOT_MM);
    if (code) for (const e of edges) r.offGrid = Math.max(r.offGrid, Math.abs(e - Math.round(e)));
    const [x0, x1] = [Math.min(edges[0], edges[1]), Math.max(edges[0], edges[1])].map(Math.round);
    const [y0, y1] = [Math.min(edges[2], edges[3]), Math.max(edges[2], edges[3])].map(Math.round);
    for (let yy = Math.max(0, y0); yy < Math.min(h, y1); yy++) {
      for (let xx = Math.max(0, x0); xx < Math.min(w, x1); xx++) r.px[(h - 1 - yy) * w + xx] = value;
    }
  };
  const draw = (list: DrawOp[], map: Map2) => {
    for (const op of list) {
      if (op.kind === 'rect') paint(map, op.x, op.y, op.w, op.h, op.gray ? 255 : 0, false);
      else if (op.kind === 'matrix') {
        for (const [row, col, len] of op.runs) {
          paint(map, op.x + col * op.module, op.y + (op.n - 1 - row) * op.module, len * op.module, op.module, 0, true);
        }
      } else if (op.kind === 'bars') {
        for (const [dx, bw] of op.bars) paint(map, op.x + dx, op.y, bw, op.height, 0, false);
        const [a] = [map(op.x, op.y)];
        const along = quarterTurnAxis(map) === 'x' ? a[0] : a[1];
        r.offGrid = Math.max(r.offGrid, Math.abs(along / DOT_MM - Math.round(along / DOT_MM)));
      } else if (op.kind === 'group') {
        const { c, s } = quarterTurn(op.rotation);
        draw(op.ops, (u, v) => map(op.x + c * u + s * v, op.y - s * u + c * v));
      }
    }
  };
  draw(ops, (x, y) => [x, y]);
  return r;
}

function quarterTurnAxis(map: Map2): 'x' | 'y' {
  const [x0] = map(0, 0);
  const [x1] = map(1, 0);
  return Math.abs(x1 - x0) > 0.5 ? 'x' : 'y';
}

/** Read the code on the raster. Throws when it cannot be read. */
export function scan(r: Raster, format: 'qr' | 'code128' | 'ean13'): string {
  const f = { qr: BarcodeFormat.QR_CODE, code128: BarcodeFormat.CODE_128, ean13: BarcodeFormat.EAN_13 }[format];
  const reader = new MultiFormatReader();
  reader.setHints(
    new Map<DecodeHintType, unknown>([
      [DecodeHintType.POSSIBLE_FORMATS, [f]],
      [DecodeHintType.TRY_HARDER, true],
    ]),
  );
  const source = new RGBLuminanceSource(r.px, r.w, r.h);
  return reader.decode(new BinaryBitmap(new HybridBinarizer(source))).getText();
}

/** Turn the picture 90° clockwise (to scan an upright barcode). */
export function turn(r: Raster): Raster {
  const px = new Uint8ClampedArray(r.px.length);
  for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) px[x * r.h + (r.h - 1 - y)] = r.px[y * r.w + x];
  return { ...r, w: r.h, h: r.w, px };
}

/**
 * Cut out the code with its white border, check that the border really is white, and read it.
 * `rotation` = how the element is turned: the picture is turned upright first (pure mode needs it).
 * (ZXing's JS finder sometimes misses a QR in a pixel-perfect picture, so the place is given.)
 */
export function scanCode(r: Raster, code: { symbol: Box; zone: Box }, format: 'qr' | 'code128' | 'ean13', rotation = 0): string {
  const dot = (v: number) => Math.round(v / DOT_MM);
  // Rows are counted from the bottom, as in rasterize().
  const H = r.h * DOT_MM;
  const rect = (b: Box) => {
    const x0 = Math.max(0, dot(b.x));
    const y1 = Math.min(r.h, r.h - dot(H - b.y - b.h));
    return { x0, x1: Math.min(r.w, dot(b.x + b.w)), y0: Math.max(0, y1 - dot(b.h)), y1 };
  };
  const z = rect(code.zone);
  const s = rect(code.symbol);
  const [w, h] = [z.x1 - z.x0, z.y1 - z.y0];
  const px = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [X, Y] = [x + z.x0, y + z.y0];
      px[y * w + x] = r.px[Y * r.w + X];
      const border = X < s.x0 - 1 || X > s.x1 || Y < s.y0 - 1 || Y > s.y1;
      if (border && px[y * w + x] === 0) throw new Error(`Something is printed on the white border at dot ${X}, ${Y}`);
    }
  }
  let cut: Raster = { ...r, w, h, px };
  for (let a = rotation; a % 360 !== 0; a += 90) cut = turn(cut);
  if (format !== 'qr') return scan(cut, format);
  const source = new RGBLuminanceSource(cut.px, cut.w, cut.h);
  return new QRCodeReader()
    .decode(new BinaryBitmap(new HybridBinarizer(source)), new Map([[DecodeHintType.PURE_BARCODE, true]]))
    .getText();
}
