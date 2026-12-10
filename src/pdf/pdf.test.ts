import { PDFDocument, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { makeConsignmentPaperwork, makeSalePaperwork } from '../app/paperwork';
import { consign, pickItems } from '../domain/consign';
import { listDocuments } from '../domain/documents';
import { recordSale } from '../domain/sales';
import { createWork } from '../domain/works';
import type { Platform } from '../platform/types';
import { settings, studio } from '../test/helpers';
import { certificateNumber, safeFileName, verificationCode } from './sale';
import { pdfSafe, sniffImage, wrapText } from './writer';

// 1×1 white PNG
const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC',
  ),
  (c) => c.charCodeAt(0),
);

function fakePlatform(): Platform & { files: Map<string, Uint8Array> } {
  const files = new Map<string, Uint8Array>();
  return {
    files,
    kind: 'demo',
    driver: null as never,
    info: async () => ({
      kind: 'demo',
      version: '0',
      build: '0',
      commit: 'x',
      platform: 'test',
      libraryPath: null,
      deviceName: 't',
    }),
    pickPhotos: async () => [],
    importPhoto: async () => {
      throw new Error('n/a');
    },
    imageUrl: () => null,
    readFile: async (rel) => files.get(rel) ?? (rel.endsWith('.jpg') ? PNG : null),
    writeFile: async (rel, bytes) => void files.set(rel, bytes),
    removePath: async () => {},
    openFile: async () => {},
    revealInFolder: async () => {},
    openExternal: async () => {},
    onPhotoDrop: () => () => {},
  };
}

describe('pdf helpers', () => {
  it('keeps text drawable by the standard fonts', () => {
    expect(pdfSafe('Café “quoted” — 24 × 36 in §1')).toBe('Café “quoted” — 24 × 36 in §1');
    expect(pdfSafe('Łódź → Kraków')).toBe('Lódz -> Kraków');
    expect(pdfSafe('東京')).toBe('??');
  });

  it('wraps text to a width', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.TimesRoman);
    const lines = wrapText('The quick brown fox jumps over the lazy dog '.repeat(4), font, 12, 150);
    expect(lines.length).toBeGreaterThan(3);
    for (const l of lines) expect(font.widthOfTextAtSize(l, 12)).toBeLessThanOrEqual(150);
    expect(wrapText('Supercalifragilisticexpialidocious', font, 12, 40).length).toBeGreaterThan(1);
  });

  it('recognises image formats', () => {
    expect(sniffImage(PNG)).toBe('png');
    expect(sniffImage(Uint8Array.from([0xff, 0xd8, 0xff]))).toBe('jpg');
    expect(sniffImage(Uint8Array.from([1, 2, 3]))).toBeNull();
  });

  it('makes stable verification codes and safe names', async () => {
    const a = await verificationCode(['EK-2026-001', 'Low Tide']);
    expect(a).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
    expect(await verificationCode(['EK-2026-001', 'Low Tide'])).toBe(a);
    expect(await verificationCode(['EK-2026-001', 'Low tide'])).not.toBe(a);
    expect(certificateNumber({ inventoryNo: 'EK-2026-004' }, '3/25')).toBe('COA-EK-2026-004-3-25');
    expect(safeFileName('Fern / Street: "Gallery"?')).toBe('Fern Street Gallery');
  });
});

describe('paperwork', () => {
  it('prints an agreement, a receipt, a certificate and a provenance record', async () => {
    const { db, gallery } = await studio();
    const platform = fakePlatform();
    const a = await createWork(
      db,
      {
        title: 'Low Tide',
        category: 'painting',
        medium: 'Oil on linen',
        height: 30,
        width: 40,
        price: 2400,
        year: 2026,
      },
      {
        prefix: 'EK',
        image: {
          original: 'images/a/original.jpg',
          display: 'images/a/display.jpg',
          thumb: 'images/a/thumb.jpg',
          width: 1,
          height: 1,
          takenAt: null,
          camera: null,
          palette: [],
        },
      },
    );
    const works = [a];
    for (let i = 0; i < 14; i++) {
      works.push(
        await createWork(
          db,
          { title: `Study ${i + 1}`, category: 'drawing', price: 200 + i },
          { prefix: 'EK' },
        ),
      );
    }
    const { itemIds } = await pickItems(db, works);
    const cid = await consign(db, {
      locationId: gallery,
      itemIds,
      commissionPct: 40,
      paymentDays: 30,
      notes: 'Works will hang in the east room.',
    });
    const ctx = { db, platform, settings };
    const { agreementPath, receiptPath } = await makeConsignmentPaperwork(ctx, cid);
    expect(agreementPath).toMatch(
      /^documents\/consignments\/C-\d{4}-001 Harbor Light Gallery - Agreement\.pdf$/,
    );

    const agreement = await PDFDocument.load(platform.files.get(agreementPath)!);
    expect(agreement.getTitle()).toContain('Consignment Agreement');
    expect(agreement.getPageCount()).toBeGreaterThanOrEqual(2);
    const receipt = await PDFDocument.load(platform.files.get(receiptPath)!);
    expect(receipt.getPageCount()).toBeGreaterThanOrEqual(2); // 15 rows overflow one page

    const saleId = await recordSale(db, {
      itemId: itemIds[0]!,
      salePrice: 2400,
      buyerName: 'Priya Natarajan',
    });
    const { certificatePath, provenancePath } = await makeSalePaperwork(ctx, saleId);
    const cert = await PDFDocument.load(platform.files.get(certificatePath)!);
    expect(cert.getPageCount()).toBe(1);
    expect(cert.getSubject()).toContain('Low Tide');
    const prov = await PDFDocument.load(platform.files.get(provenancePath)!);
    expect(prov.getPageCount()).toBe(1);

    const docs = await listDocuments(db);
    expect(docs.map((d) => d.kind).sort()).toEqual([
      'agreement',
      'certificate',
      'provenance',
      'receipt',
    ]);
    // Regenerating replaces records rather than duplicating them.
    await makeConsignmentPaperwork(ctx, cid);
    expect(await listDocuments(db, { consignmentId: cid })).toHaveLength(2);
  });
});
