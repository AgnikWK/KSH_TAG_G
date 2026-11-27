/**
 * JSON contract between the Search & print page and the server (shared types, no runtime code).
 */
import type { ResolvedItem } from '../shopify/types';
import type { LabelSpec } from '../tags/label/label';

export type PrintKind = 'print' | 'test';

/** Most labels in one job (2,000 labels render in about 2 s; see DECISIONS_LOG P1-23). */
export const MAX_JOB_LABELS = 2000;
/** Most products in one job. */
export const MAX_JOB_ITEMS = 200;

export interface SearchResponse {
  query: string;
  exact: boolean;
  items: ResolvedItem[];
  mode: 'live' | 'mock';
}

/** What the browser showed for an item; the server compares it with live Shopify data. */
export interface ShownValues {
  productName: string;
  color: string;
  size: string;
  ourPrice: number | null;
  mrp: number | null;
}

export interface PrintJobRequest {
  kind: PrintKind;
  label: LabelSpec;
  items: Array<{ scanIdentifier: string; quantity: number; shown: ShownValues }>;
}

export interface PrintJobCreated {
  jobId: string;
  kind: PrintKind;
  createdAt: string;
  itemCount: number;
  labelCount: number;
  pdfUrl: string;
  csvUrl: string;
  pdfFileName: string;
  csvFileName: string;
}

export interface ItemChange {
  scanIdentifier: string;
  field: keyof ShownValues;
  before: string;
  after: string;
}

/** 409 body: Shopify changed since the search, or an item can no longer be printed. Nothing was saved. */
export interface PrintJobConflict {
  error: string;
  code: 'changed';
  details: {
    changes: ItemChange[];
    problems: Array<{ scanIdentifier: string; reasons: string[] }>;
    /** Fresh data for every requested code (null = no longer in Shopify). */
    items: Record<string, ResolvedItem | null>;
  };
}

export interface PrintJobSummary {
  id: string;
  kind: PrintKind;
  createdAt: string;
  user: { username: string; displayName: string };
  itemCount: number;
  labelCount: number;
  label: LabelSpec;
  codes: string[];
}

export interface PrintJobDetail extends PrintJobSummary {
  items: Array<{
    position: number;
    scanIdentifier: string;
    productName: string;
    color: string;
    size: string;
    mrp: number;
    ourPrice: number;
    quantity: number;
    family: 'old' | 'new';
  }>;
  pdfUrl: string;
  csvUrl: string;
}

export interface HealthCheck {
  ok: boolean;
  label: string;
  detail: string;
}

export interface HealthResponse {
  ok: boolean;
  mode: 'live' | 'mock';
  checks: { shopify: HealthCheck; location: HealthCheck; priceList: HealthCheck; database: HealthCheck };
  checkedAt: string;
}
