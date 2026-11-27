import 'server-only';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createFontMetrics, type FontBytes, type FontMetrics } from '@/core/tags';

let loaded: Promise<{ fonts: FontBytes; metrics: FontMetrics }> | null = null;

/** DejaVu Sans + Bold from public/fonts (the same files the browser uses), read once per instance. */
export function serverFonts() {
  loaded ??= Promise.all([
    readFile(join(process.cwd(), 'public', 'fonts', 'DejaVuSans.ttf')),
    readFile(join(process.cwd(), 'public', 'fonts', 'DejaVuSans-Bold.ttf')),
  ])
    .then(([regular, bold]) => {
      const fonts = { regular: new Uint8Array(regular), bold: new Uint8Array(bold) };
      return { fonts, metrics: createFontMetrics(fonts) };
    })
    .catch((e: unknown) => {
      loaded = null;
      throw e;
    });
  return loaded;
}
