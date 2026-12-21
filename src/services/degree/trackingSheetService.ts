import type {
  TrackingSheet,
  TrackingSheetIndex,
} from '../../types/trackingSheet';

/**
 * Fetches the tracking sheets the weekly workflow publishes next to the app
 * (public/tracking-sheets), relative like the other data files so a base path
 * or a mirror works. Each file is fetched once; a failure is not cached, so a
 * retry asks again.
 */
class TrackingSheetService {
  private indexRequest: Promise<TrackingSheetIndex> | null = null;
  private readonly sheetRequests = new Map<string, Promise<TrackingSheet>>();
  private readonly pdfRequests = new Map<string, Promise<Uint8Array>>();

  index(): Promise<TrackingSheetIndex> {
    this.indexRequest ??= fetchJson('./tracking-sheets/index.json').then(
      data => {
        if (!isIndex(data)) throw new Error('The sheet list is not readable.');
        return data;
      },
      error => {
        this.indexRequest = null;
        throw error;
      },
    );
    return this.indexRequest;
  }

  sheet(id: string): Promise<TrackingSheet> {
    let request = this.sheetRequests.get(id);
    if (!request) {
      request = fetchJson(`./tracking-sheets/${encodeURIComponent(id)}.json`)
        .then(data => {
          if (!isSheet(data)) throw new Error('The sheet is not readable.');
          return data;
        })
        .catch(error => {
          this.sheetRequests.delete(id);
          throw error;
        });
      this.sheetRequests.set(id, request);
    }
    return request;
  }

  /** The sheet's page as a PDF. Callers get their own copy: pdf.js empties its. */
  async pdf({ id, pdf }: TrackingSheet): Promise<Uint8Array> {
    const key = `${id}.pdf?${pdf}`;
    let request = this.pdfRequests.get(key);
    if (!request) {
      request = fetchPdf(`./tracking-sheets/${key}`).catch(error => {
        this.pdfRequests.delete(key);
        throw error;
      });
      this.pdfRequests.set(key, request);
    }
    return (await request).slice();
  }
}

async function fetchPdf(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  const bytes = new Uint8Array(await response.arrayBuffer());
  // A server that answers unknown paths with the app's own page says 200 to a
  // file it doesn't have.
  const isPdf = String.fromCharCode(...bytes.subarray(0, 5)) === '%PDF-';
  if (!response.ok || !isPdf)
    throw new Error(`Could not load ${url} (${response.status})`);
  return bytes;
}

async function fetchJson(url: string): Promise<unknown> {
  // Asked for again each visit (a 304 when unchanged): an old copy would name
  // a PDF that has since been replaced.
  const response = await fetch(url, { cache: 'no-cache' });
  if (!response.ok)
    throw new Error(`Could not load ${url} (${response.status})`);
  return response.json();
}

function isIndex(value: unknown): value is TrackingSheetIndex {
  return (
    typeof value === 'object' &&
    value !== null &&
    Array.isArray((value as TrackingSheetIndex).sheets)
  );
}

function isSheet(value: unknown): value is TrackingSheet {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as TrackingSheet).id === 'string' &&
    Array.isArray((value as TrackingSheet).boxes)
  );
}

export const trackingSheetService = new TrackingSheetService();
