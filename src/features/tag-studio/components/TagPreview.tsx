'use client';
import { DrawOps } from '@/components/tags/DrawOps';
import type { DrawOp } from '@/core/tags';

/** Live tag preview: the same drawing instructions as the PDF, as an SVG. */
export function TagPreview({
  ops,
  width,
  height,
  className,
}: {
  ops: DrawOp[];
  width: number;
  height: number;
  className?: string;
}) {
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className={`tag-svg block w-full bg-white ${className ?? ''}`}
      role="img"
      aria-label="Tag preview"
      textRendering="geometricPrecision"
    >
      <DrawOps ops={ops} height={height} />
    </svg>
  );
}
