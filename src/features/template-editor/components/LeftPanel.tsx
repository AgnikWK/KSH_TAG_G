'use client';
import { useRef, useState, type ReactNode } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  Barcode,
  Eye,
  EyeOff,
  GripVertical,
  Image as ImageIcon,
  Lock,
  LockOpen,
  Minus,
  QrCode,
  Scale,
  Square,
  Type,
} from 'lucide-react';
import { Tabs } from 'radix-ui';
import { useToast } from '@/components/ui/Toaster';
import { FIELDS, MAX_ELEMENTS, extraFieldId, type Issue, type TemplateElement } from '@/core/templates';
import { cn } from '@/lib/utils/cn';
import { fileToLogo } from '../lib/logo';
import { newBarcode, newFieldText, newImage, newLegal, newLine, newQr, newRect, newText } from '../lib/new-element';
import { FIELD_MIME } from './Canvas';
import { useCommands, useEditor, useEditorEnv } from './EditorContext';

const TAB =
  'flex-1 border-b-2 border-transparent py-2.5 text-sm font-medium text-slate-500 hover:text-slate-800 data-[state=active]:border-emerald-700 data-[state=active]:text-emerald-800 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-600';

export function LeftPanel() {
  const count = useEditor((s) => s.doc.elements.length);
  return (
    <Tabs.Root defaultValue="add" className="flex min-h-0 flex-1 flex-col">
      <Tabs.List aria-label="Left panel" className="flex shrink-0 border-b border-slate-200 px-2">
        <Tabs.Trigger value="add" className={TAB}>
          Add
        </Tabs.Trigger>
        <Tabs.Trigger value="layers" className={TAB}>
          Layers <span className="text-xs text-slate-400 tabular-nums">{count}</span>
        </Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content value="add" className="min-h-0 flex-1 overflow-y-auto outline-none">
        <AddPanel />
      </Tabs.Content>
      <Tabs.Content value="layers" className="min-h-0 flex-1 overflow-y-auto outline-none">
        <Layers />
      </Tabs.Content>
    </Tabs.Root>
  );
}

function Tile({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-1 py-3 text-xs font-medium text-slate-700 transition-colors hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-900 focus-visible:outline-2 focus-visible:outline-emerald-600"
    >
      {icon}
      {label}
    </button>
  );
}

function AddPanel() {
  const { geometry, extraColumns } = useEditorEnv();
  const cmd = useCommands();
  const full = useEditor((s) => s.doc.elements.length >= MAX_ELEMENTS);
  const { toast } = useToast();
  const file = useRef<HTMLInputElement>(null);

  const add = (el: TemplateElement) => {
    if (full) toast({ tone: 'warning', title: `A template can have ${MAX_ELEMENTS} elements at most` });
    else cmd.add(el);
  };
  const addLogo = async (f: File) => {
    try {
      const logo = await fileToLogo(f);
      add(newImage(logo.src, logo.pxW, logo.pxH, geometry));
    } catch (e) {
      toast({ tone: 'error', title: 'Could not add the logo', description: e instanceof Error ? e.message : String(e) });
    }
  };
  const chip = (id: string, label: string) => (
    <button
      key={id}
      type="button"
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(FIELD_MIME, id);
        e.dataTransfer.effectAllowed = 'copy';
      }}
      onClick={() => add(newFieldText(id, undefined, geometry))}
      title="Click to add, or drag onto the label"
      className="max-w-full cursor-grab truncate rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-sm text-emerald-900 transition-colors hover:bg-emerald-100 focus-visible:outline-2 focus-visible:outline-emerald-600 active:cursor-grabbing"
    >
      {label}
    </button>
  );
  const heading = 'mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase';
  const icon = 'size-5 text-slate-500';

  return (
    <div className="space-y-5 p-4">
      <section>
        <h3 className={heading}>Product details</h3>
        <p className="mb-2 text-xs text-slate-500">Filled in from each product.</p>
        <div className="flex flex-wrap gap-1.5">{FIELDS.map((f) => chip(f.id, f.label))}</div>
      </section>
      <section>
        <h3 className={heading}>Extra columns</h3>
        {extraColumns.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">{extraColumns.map((c) => chip(extraFieldId(c), c))}</div>
        ) : (
          <p className="text-xs text-slate-500">Open your CSV or Excel file (top bar) to use its other columns, e.g. Brand.</p>
        )}
      </section>
      <section>
        <h3 className={heading}>Codes</h3>
        <div className="grid grid-cols-3 gap-2">
          <Tile icon={<QrCode className={icon} />} label="QR code" onClick={() => add(newQr(geometry))} />
          <Tile icon={<Barcode className={icon} />} label="Code 128" onClick={() => add(newBarcode(geometry, 'code128'))} />
          <Tile icon={<Barcode className={icon} />} label="EAN-13" onClick={() => add(newBarcode(geometry, 'ean13'))} />
        </div>
      </section>
      <section>
        <h3 className={heading}>Text and shapes</h3>
        <div className="grid grid-cols-3 gap-2">
          <Tile icon={<Type className={icon} />} label="Text" onClick={() => add(newText(geometry))} />
          <Tile icon={<Minus className={icon} />} label="Line" onClick={() => add(newLine(geometry))} />
          <Tile icon={<Square className={icon} />} label="Box" onClick={() => add(newRect(geometry))} />
          <Tile icon={<ImageIcon className={icon} />} label="Logo" onClick={() => file.current?.click()} />
          <Tile icon={<Scale className={icon} />} label="Legal line" onClick={() => add(newLegal(geometry))} />
        </div>
        <input
          ref={file}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          aria-hidden
          tabIndex={-1}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void addLogo(f);
            e.target.value = '';
          }}
        />
      </section>
    </div>
  );
}

const ICONS = { text: Type, code: QrCode, line: Minus, rect: Square, image: ImageIcon };

function LayerRow({ el, level, selected }: { el: TemplateElement; level?: Issue['level']; selected: boolean }) {
  const cmd = useCommands();
  const [renaming, setRenaming] = useState(false);
  const { setNodeRef, transform, transition, isDragging, attributes, listeners } = useSortable({ id: el.id });
  const Icon = el.type === 'code' && el.symbology !== 'qr' ? Barcode : ICONS[el.type];
  const tool =
    'flex size-7 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-slate-200 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-emerald-600';
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        'group flex h-9 items-center gap-1 rounded-md pr-1 text-sm',
        selected ? 'bg-emerald-50 text-emerald-900' : 'text-slate-700 hover:bg-slate-100',
        isDragging && 'z-10 bg-white shadow-lg',
      )}
    >
      <button
        type="button"
        aria-label={`Move ${el.name || el.type}`}
        className="flex h-full w-6 shrink-0 cursor-grab touch-none items-center justify-center text-slate-300 hover:text-slate-500 focus-visible:outline-2 focus-visible:outline-emerald-600"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="size-4" aria-hidden />
      </button>
      {renaming ? (
        <input
          autoFocus
          aria-label="Layer name"
          defaultValue={el.name}
          maxLength={60}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={(e) => {
            cmd.update([el.id], { name: e.target.value.trim() });
            setRenaming(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') setRenaming(false);
          }}
          className="h-7 min-w-0 flex-1 rounded border border-emerald-600 bg-white px-1.5 text-sm outline-none"
        />
      ) : (
        <button
          type="button"
          onClick={(e) => (e.shiftKey || e.ctrlKey ? cmd.toggle(el.id) : cmd.select([el.id]))}
          onDoubleClick={() => setRenaming(true)}
          title="Double-click to rename"
          className={cn(
            'flex min-w-0 flex-1 items-center gap-2 text-left outline-none focus-visible:underline',
            el.hidden && 'opacity-45',
          )}
        >
          <Icon className="size-4 shrink-0 text-slate-400" aria-hidden />
          <span className="truncate">{el.name || el.type}</span>
          {level && (
            <span
              className={cn('size-2 shrink-0 rounded-full', level === 'error' ? 'bg-rose-500' : 'bg-amber-500')}
              title={level === 'error' ? 'Has an error' : 'Has a warning'}
            />
          )}
        </button>
      )}
      <button
        type="button"
        aria-label={el.locked ? 'Unlock' : 'Lock'}
        onClick={() => cmd.update([el.id], { locked: !el.locked })}
        className={cn(tool, !el.locked && 'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100')}
      >
        {el.locked ? <Lock className="size-3.5" /> : <LockOpen className="size-3.5" />}
      </button>
      <button
        type="button"
        aria-label={el.hidden ? 'Show' : 'Hide'}
        onClick={() => cmd.update([el.id], { hidden: !el.hidden })}
        className={cn(tool, !el.hidden && 'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100')}
      >
        {el.hidden ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
      </button>
    </li>
  );
}

function Layers() {
  const { issues } = useEditorEnv();
  const cmd = useCommands();
  const elements = useEditor((s) => s.doc.elements);
  const selection = useEditor((s) => s.selection);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  // Top layer first, as it is seen.
  const list = [...elements].reverse();
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const ids = list.map((e) => e.id);
    cmd.reorder(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))).reverse());
  };
  if (list.length === 0) return <p className="p-6 text-center text-sm text-slate-500">Nothing on the label yet.</p>;
  return (
    <DndContext id="layers" sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={list.map((e) => e.id)} strategy={verticalListSortingStrategy}>
        <ul className="space-y-0.5 p-2">
          {list.map((el) => {
            const own = issues.filter((i) => i.elementId === el.id);
            const level = own.some((i) => i.level === 'error') ? 'error' : own[0]?.level;
            return <LayerRow key={el.id} el={el} level={level} selected={selection.includes(el.id)} />;
          })}
        </ul>
      </SortableContext>
    </DndContext>
  );
}
