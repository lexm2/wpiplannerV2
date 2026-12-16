/**
 * Cuts a tracking sheet's one page out of WPI's PDF. What the app publishes is
 * drawn and filled in from the boxes file, so the form layer goes, and with
 * the other pages gone a sheet is about a quarter of WPI's file.
 */
import { deflateSync } from 'zlib';
import {
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRawStream,
  decodePDFRawStream,
} from 'pdf-lib';

/**
 * Font tables for laying text out or for bitmap screens. A PDF places every
 * glyph itself, so no viewer reads them; one of WPI's files carries 400 KB.
 */
const UNUSED_TABLES = new Set([
  'BASE',
  'DSIG',
  'EBDT',
  'EBLC',
  'EBSC',
  'GDEF',
  'GPOS',
  'GSUB',
  'JSTF',
  'LTSH',
  'PCLT',
  'VDMX',
  'gasp',
  'hdmx',
  'kern',
  'meta',
]);

const HEADER = 12;
const RECORD = 16;

/** A TrueType font without the tables above; its glyph numbers don't change. */
export function withoutUnusedTables(font: Uint8Array): Uint8Array {
  const view = new DataView(font.buffer, font.byteOffset, font.length);
  const count = view.getUint16(4);
  const tables = Array.from({ length: count }, (_, i) => {
    const at = HEADER + i * RECORD;
    return {
      record: font.subarray(at, at + RECORD),
      tag: String.fromCharCode(...font.subarray(at, at + 4)),
      offset: view.getUint32(at + 8),
      length: view.getUint32(at + 12),
    };
  });
  const kept = tables.filter(t => !UNUSED_TABLES.has(t.tag));
  if (kept.length === count) return font;

  const padded = (n: number): number => (n + 3) & ~3;
  const start = HEADER + kept.length * RECORD;
  const out = new Uint8Array(
    kept.reduce((size, t) => size + padded(t.length), start),
  );
  const outView = new DataView(out.buffer);
  out.set(font.subarray(0, 4));
  const power = Math.floor(Math.log2(kept.length));
  outView.setUint16(4, kept.length);
  outView.setUint16(6, RECORD * 2 ** power);
  outView.setUint16(8, power);
  outView.setUint16(10, RECORD * (kept.length - 2 ** power));
  let offset = start;
  kept.forEach((t, i) => {
    const at = HEADER + i * RECORD;
    out.set(t.record, at);
    outView.setUint32(at + 8, offset);
    out.set(font.subarray(t.offset, t.offset + t.length), offset);
    offset += padded(t.length);
  });
  return out;
}

const PAGE_EXTRAS = [
  'Annots',
  'Metadata',
  'PieceInfo',
  'StructParents',
  'Tabs',
  'Thumb',
];

/** The same bytes every time for the same input, so a re-run commits nothing. */
export async function slimPdf(
  pdf: Uint8Array,
  pageNumber: number,
): Promise<Uint8Array> {
  const source = await PDFDocument.load(pdf, { updateMetadata: false });
  const page = source.getPage(pageNumber - 1);
  for (const key of PAGE_EXTRAS) page.node.delete(PDFName.of(key));

  const out = await PDFDocument.create({ updateMetadata: false });
  const [copy] = await out.copyPages(source, [pageNumber - 1]);
  out.addPage(copy);

  for (const [ref, object] of out.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream)) continue;
    const { dict } = object;
    if (dict.get(PDFName.of('Filter')) !== PDFName.of('FlateDecode')) continue;
    let bytes = decodePDFRawStream(object).decode();
    const isFont = dict.has(PDFName.of('Length1'));
    if (isFont) {
      bytes = withoutUnusedTables(bytes);
      dict.set(PDFName.of('Length1'), PDFNumber.of(bytes.length));
    }
    dict.delete(PDFName.of('DecodeParms'));
    out.context.assign(
      ref,
      PDFRawStream.of(dict, deflateSync(bytes, { level: 9 })),
    );
  }
  return out.save({ updateFieldAppearances: false });
}
