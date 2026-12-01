import { memo } from 'react';
import { PT_MM, quarterTurn, type DrawOp } from '@/core/tags';

/**
 * Drawing instructions as SVG (units = mm, y flipped: the layout is measured from the bottom-left).
 * The only SVG renderer: the previews and the template editor show exactly what the PDF prints.
 * `height` = design height. Put it inside an <svg className="tag-svg">.
 */
export const DrawOps = memo(function DrawOps({ ops, height }: { ops: readonly DrawOp[]; height: number }) {
  return ops.map((op, i) => <Op key={i} op={op} H={height} />);
});

function Op({ op, H }: { op: DrawOp; H: number }) {
  switch (op.kind) {
    case 'text': {
      const g = Math.round(op.gray * 255);
      return (
        <text
          x={op.x}
          y={H - op.y}
          fontSize={op.size * PT_MM}
          fontWeight={op.font === 'B' ? 700 : 400}
          fill={`rgb(${g},${g},${g})`}
          letterSpacing={op.track ? op.track * PT_MM : undefined}
          textLength={op.width > 0 ? op.width : undefined}
          lengthAdjust={op.track ? 'spacing' : 'spacingAndGlyphs'}
          style={{ whiteSpace: 'pre' }}
        >
          {op.text}
        </text>
      );
    }
    case 'line':
      return <line x1={op.x1} y1={H - op.y1} x2={op.x2} y2={H - op.y2} stroke="#000" strokeWidth={op.widthPt * PT_MM} />;
    case 'matrix':
      return (
        <g fill="#000" shapeRendering="crispEdges">
          {op.runs.map(([row, col, len], j) => (
            <rect
              key={j}
              x={op.x + col * op.module}
              y={H - op.y - (op.n - row) * op.module}
              width={len * op.module}
              height={op.module}
            />
          ))}
        </g>
      );
    case 'rect':
      return <rect x={op.x} y={H - op.y - op.h} width={op.w} height={op.h} fill={op.gray ? '#fff' : '#000'} />;
    case 'image':
      return <image href={op.src} x={op.x} y={H - op.y - op.h} width={op.w} height={op.h} preserveAspectRatio="none" />;
    case 'group': {
      const { c, s } = quarterTurn(op.rotation);
      return (
        <g transform={`matrix(${c} ${s} ${-s} ${c} ${op.x} ${H - op.y})`}>
          <DrawOps ops={op.ops} height={0} />
        </g>
      );
    }
    case 'bars':
      return (
        <g fill="#000" shapeRendering="crispEdges">
          {op.bars.map(([dx, w], j) => (
            <rect key={j} x={op.x + dx} y={H - op.y - op.height} width={w} height={op.height} />
          ))}
        </g>
      );
  }
}
