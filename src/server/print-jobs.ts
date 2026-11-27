import 'server-only';
import type { PrintJobCreated, PrintJobDetail, PrintJobSummary, PrintKind } from '@/core/print/types';
import {
  expandTags,
  expandedCsvFileName,
  isDefaultLabel,
  labelFileTag,
  parseLabel,
  pdfFileName,
  renderTagsPdf,
  toExpandedCsv,
  validateRow,
  validationFor,
  DEFAULT_LABEL,
  type LabelSpec,
  type ValidatedRow,
} from '@/core/tags';
import type { Prisma } from '@/generated/prisma/client';
import type { SessionUser } from './auth/current';
import { db } from './db';
import { serverFonts } from './fonts';
import { HttpError } from './http';
import type { PlannedItem } from './print-plan';
import { storeWallClock } from './time';

const jobInclude = { user: { select: { username: true, displayName: true } }, items: { orderBy: { position: 'asc' } } } as const;
type JobRow = Prisma.PrintJobGetPayload<{ include: typeof jobInclude }>;

const urls = (id: string) => ({ pdfUrl: `/api/print-jobs/${id}/pdf`, csvUrl: `/api/print-jobs/${id}/csv` });

function jobLabel(job: { label: unknown }): LabelSpec {
  return parseLabel(job.label) ?? DEFAULT_LABEL;
}

function fileNames(kind: PrintKind, createdAt: Date, labels: number, label: LabelSpec) {
  const when = storeWallClock(createdAt);
  const sizeTag = isDefaultLabel(label) ? undefined : labelFileTag(label);
  return {
    pdfFileName: pdfFileName(kind === 'test' ? 'TEST-1-each' : 'print', when, labels, sizeTag),
    csvFileName: expandedCsvFileName(when, labels),
  };
}

/** Save the job and its snapshot (the exact values printed). */
export async function savePrintJob(
  user: SessionUser,
  kind: PrintKind,
  label: LabelSpec,
  items: PlannedItem[],
): Promise<PrintJobCreated> {
  const labelCount = items.reduce((a, p) => a + p.quantity, 0);
  const job = await db().printJob.create({
    data: {
      userId: user.id,
      kind,
      label: { ...label },
      itemCount: items.length,
      labelCount,
      items: {
        create: items.map((p, i) => ({
          position: i + 1,
          scanIdentifier: p.item.scanIdentifier,
          productName: p.item.productName,
          color: p.item.color,
          size: p.item.size,
          mrp: p.item.mrp as number,
          ourPrice: p.item.ourPrice as number,
          quantity: p.quantity,
          family: p.item.family === 'old' ? 'old' : 'new',
          variantIds: p.item.variantIds,
        })),
      },
    },
  });
  const id = job.id.toString();
  return {
    jobId: id,
    kind,
    createdAt: job.createdAt.toISOString(),
    itemCount: items.length,
    labelCount,
    ...urls(id),
    ...fileNames(kind, job.createdAt, labelCount, label),
  };
}

function parseJobId(id: string): bigint {
  if (!/^\d{1,18}$/.test(id)) throw new HttpError(404, 'Print job not found.', 'not_found');
  return BigInt(id);
}

/** Staff see their own jobs; admins see every job. */
async function loadJob(id: string, user: SessionUser): Promise<JobRow> {
  const job = await db().printJob.findUnique({ where: { id: parseJobId(id) }, include: jobInclude });
  if (!job || (user.role !== 'admin' && job.userId !== user.id)) throw new HttpError(404, 'Print job not found.', 'not_found');
  return job;
}

function summary(job: Omit<JobRow, 'items'> & { items: Array<{ scanIdentifier: string }> }): PrintJobSummary {
  return {
    id: job.id.toString(),
    kind: job.kind === 'test' ? 'test' : 'print',
    createdAt: job.createdAt.toISOString(),
    user: { username: job.user.username, displayName: job.user.displayName },
    itemCount: job.itemCount,
    labelCount: job.labelCount,
    label: jobLabel(job),
    codes: job.items.map((i) => i.scanIdentifier),
  };
}

export async function getPrintJob(id: string, user: SessionUser): Promise<PrintJobDetail> {
  const job = await loadJob(id, user);
  return {
    ...summary(job),
    items: job.items.map((i) => ({
      position: i.position,
      scanIdentifier: i.scanIdentifier,
      productName: i.productName,
      color: i.color,
      size: i.size,
      mrp: Number(i.mrp),
      ourPrice: Number(i.ourPrice),
      quantity: i.quantity,
      family: i.family === 'old' ? 'old' : 'new',
    })),
    ...urls(job.id.toString()),
  };
}

export interface JobListQuery {
  user: SessionUser;
  username?: string;
  from?: Date;
  to?: Date;
  code?: string;
  before?: string;
  take?: number;
}

export async function listPrintJobs(q: JobListQuery): Promise<{ jobs: PrintJobSummary[]; nextBefore: string | null }> {
  const take = Math.min(Math.max(q.take ?? 50, 1), 100);
  const where: Prisma.PrintJobWhereInput = {
    ...(q.user.role !== 'admin' ? { userId: q.user.id } : q.username ? { user: { username: q.username.toLowerCase() } } : {}),
    ...(q.from || q.to ? { createdAt: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lt: q.to } : {}) } } : {}),
    ...(q.code ? { items: { some: { scanIdentifier: { equals: q.code, mode: 'insensitive' } } } } : {}),
    ...(q.before && /^\d{1,18}$/.test(q.before) ? { id: { lt: BigInt(q.before) } } : {}),
  };
  const jobs = await db().printJob.findMany({
    where,
    orderBy: { id: 'desc' },
    take: take + 1,
    include: {
      user: { select: { username: true, displayName: true } },
      items: { select: { scanIdentifier: true }, orderBy: { position: 'asc' } },
    },
  });
  const page = jobs.slice(0, take);
  return { jobs: page.map(summary), nextBefore: jobs.length > take ? page[page.length - 1].id.toString() : null };
}

/** Rebuild the tags from the snapshot with the Phase 1 validator (same output every time). */
function snapshotRows(job: JobRow): ValidatedRow[] {
  const opts = validationFor(jobLabel(job));
  return job.items.map((i) => {
    const row = validateRow(
      {
        line: i.position,
        scanIdentifier: i.scanIdentifier,
        productName: i.productName,
        color: i.color,
        size: i.size,
        mrp: Number(i.mrp).toString(),
        ourPrice: Number(i.ourPrice).toString(),
        copies: String(i.quantity),
      },
      `job-${job.id}-${i.position}`,
      opts,
    );
    if (row.status !== 'ready') throw new HttpError(500, `Saved item ${i.scanIdentifier} can no longer be rendered.`, 'snapshot');
    return row;
  });
}

export async function printJobPdf(id: string, user: SessionUser): Promise<{ bytes: Uint8Array; fileName: string }> {
  const job = await loadJob(id, user);
  const label = jobLabel(job);
  const tags = expandTags(snapshotRows(job));
  const { fonts, metrics } = await serverFonts();
  const bytes = await renderTagsPdf(tags, {
    mode: 'print',
    fonts,
    metrics,
    label,
    title: `KSH tags – job ${job.id}`,
    date: storeWallClock(job.createdAt),
  });
  return { bytes, fileName: fileNames(job.kind === 'test' ? 'test' : 'print', job.createdAt, tags.length, label).pdfFileName };
}

export async function printJobCsv(id: string, user: SessionUser): Promise<{ text: string; fileName: string }> {
  const job = await loadJob(id, user);
  const tags = expandTags(snapshotRows(job));
  return {
    text: toExpandedCsv(tags),
    fileName: fileNames(job.kind === 'test' ? 'test' : 'print', job.createdAt, tags.length, jobLabel(job)).csvFileName,
  };
}
