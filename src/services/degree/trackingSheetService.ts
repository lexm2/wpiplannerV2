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
export class TrackingSheetService {
  private indexRequest: Promise<TrackingSheetIndex> | null = null;
  private readonly sheetRequests = new Map<string, Promise<TrackingSheet>>();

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
}

async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url);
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
    Array.isArray((value as TrackingSheet).sections)
  );
}

export const trackingSheetService = new TrackingSheetService();
