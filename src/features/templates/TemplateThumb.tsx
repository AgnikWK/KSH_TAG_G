'use client';
import { useMemo } from 'react';
import { DrawOps } from '@/components/tags/DrawOps';
import {
  labelGeometry,
  layoutTag,
  validateRow,
  validationFor,
  type FontMetrics,
  type LabelSpec,
  type TagData,
} from '@/core/tags';
import { SAMPLE_TAG, compileTemplate, withExtras, type TemplateDoc } from '@/core/templates';

/** A template drawn with a sample product. */
export function TemplateThumb({
  doc,
  metrics,
  tag = SAMPLE_TAG,
}: {
  doc: TemplateDoc;
  metrics: FontMetrics | null;
  tag?: TagData;
}) {
  const g = useMemo(() => labelGeometry(doc.label), [doc.label]);
  const ops = useMemo(
    () => (metrics ? compileTemplate(doc, withExtras(tag, doc), { metrics, date: new Date() }).ops : []),
    [doc, metrics, tag],
  );
  return <Thumb ops={ops} w={g.w} h={g.h} label={`Preview of ${doc.name}`} />;
}

/** The Classic tag drawn with the same sample product. */
export function ClassicThumb({ label, metrics }: { label: LabelSpec; metrics: FontMetrics | null }) {
  const g = useMemo(() => labelGeometry(label), [label]);
  const ops = useMemo(() => {
    if (!metrics) return [];
    const s = SAMPLE_TAG;
    const raw = { ...s, line: 1, mrp: String(s.mrp), ourPrice: String(s.ourPrice), copies: '1' };
    const row = validateRow(raw, 'thumb', validationFor(label));
    return row.tag ? layoutTag(row.tag, metrics, g).ops : [];
  }, [label, metrics, g]);
  return <Thumb ops={ops} w={g.w} h={g.h} label="Preview of Classic" />;
}

function Thumb({ ops, w, h, label }: { ops: Parameters<typeof DrawOps>[0]['ops']; w: number; h: number; label: string }) {
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      aria-label={label}
      className="tag-svg h-full max-h-full w-auto max-w-full bg-white shadow-sm ring-1 ring-slate-200"
      style={{ aspectRatio: `${w} / ${h}` }}
    >
      <DrawOps ops={ops} height={h} />
    </svg>
  );
}
