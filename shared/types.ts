export type ExtractedRow = Record<string, string>;

export interface ExtractedDataset {
  id: string;
  sourceUrl: string;
  pageTitle: string;
  selectorHint: string;
  candidateIndex: number;
  totalCandidates: number;
  columns: string[];
  rows: ExtractedRow[];
  extractedAt: number;
}

export type PaginationMode = 'next-button' | 'scroll';

export type ExtractorCommand =
  | { type: 'START_PICKER' }
  | { type: 'STOP_PICKER' }
  | { type: 'AUTO_DETECT'; candidateIndex?: number }
  | { type: 'PICK_NEXT_BUTTON' }
  | {
      type: 'START_PAGINATION';
      mode: PaginationMode;
      maxPages: number;
      candidateIndex?: number;
    }
  | { type: 'STOP_PAGINATION' };

export type ExtractorEvent =
  | { type: 'EXTRACTION_RESULT'; payload: ExtractedDataset }
  | { type: 'EXTRACTION_ERROR'; error: string }
  | { type: 'PICKER_CANCELLED' }
  | { type: 'NEXT_BUTTON_PICKED'; label: string }
  | {
      type: 'PAGINATION_BATCH';
      page: number;
      columns: string[];
      rows: ExtractedRow[];
      done: boolean;
      reason?: string;
    };

export const FREE_EXPORT_LIMIT = 20;
