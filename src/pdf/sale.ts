import { dimensions, fmtDate } from '../domain/format';
import type { Settings } from '../domain/settings';
import type { SaleView, Work, WorkEvent } from '../domain/types';
import type { ImageLoader } from './consignment';
import { ACCENT, INK, LINE, MUTED, WASH, Writer, pdfSafe } from './writer';

export interface CertificateData {
  work: Work;
  sale: SaleView | null;
  /** Edition label of the specific piece, e.g. "3/25". */
  edition: string;
  certificateNo: string;
  issuedOn: string;
}

/**
 * A short, human-checkable fingerprint of the certificate's facts. The
 * artist can quote it when someone asks to verify a certificate.
 */
export async function verificationCode(
  parts: (string | number | null | undefined)[],
): Promise<string> {
  const data = new TextEncoder().encode(parts.map((p) => String(p ?? '')).join('|'));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  const hex = [...digest.slice(0, 8)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return hex.match(/.{4}/g)!.join('-');
}

export function certificateNumber(work: Pick<Work, 'inventoryNo'>, edition: string): string {
  const ed = edition.replace(/\s+/g, '').replace('/', '-');
  return `COA-${work.inventoryNo}${ed ? `-${ed}` : ''}`;
}

export async function buildCertificate(
  d: CertificateData,
  s: Settings,
  loadImage: ImageLoader,
): Promise<Uint8Array> {
  const { work, sale } = d;
  const artist = s.artistName || 'The Artist';
  const w = await Writer.create(
    {
      title: `Certificate of Authenticity — ${work.title}`,
      author: artist,
      subject: `Certificate of authenticity for ${work.title} (${work.inventoryNo})`,
      keywords: ['certificate of authenticity', work.inventoryNo],
    },
    undefined,
    54,
  );
  const [pw, ph] = w.size;
  // Double frame
  const inset = 30;
  w.page.drawRectangle({
    x: inset,
    y: inset,
    width: pw - inset * 2,
    height: ph - inset * 2,
    borderColor: INK,
    borderWidth: 1.2,
  });
  w.page.drawRectangle({
    x: inset + 6,
    y: inset + 6,
    width: pw - inset * 2 - 12,
    height: ph - inset * 2 - 12,
    borderColor: LINE,
    borderWidth: 0.6,
  });

  w.y = ph - 74;
  w.text('CERTIFICATE OF AUTHENTICITY', {
    font: w.fonts.sansBold,
    size: 8,
    color: ACCENT,
    tracking: 2.6,
    align: 'center',
    lineHeight: 14,
  });
  w.space(6);
  w.text(work.title, { font: w.fonts.serifItalic, size: 28, align: 'center', lineHeight: 32 });
  w.text(`${artist}${work.year ? `, ${work.year}` : ''}`, {
    font: w.fonts.serif,
    size: 13,
    color: MUTED,
    align: 'center',
    lineHeight: 18,
  });
  w.space(16);

  const imgRel = work.imageDisplay ?? work.imageThumb;
  const img = imgRel ? await w.image(await loadImage(imgRel)) : null;
  const boxW = w.width - 80;
  const boxH = 270;
  if (img) {
    const top = w.y;
    const drawn = w.fit(img, w.left + 40, top, boxW, boxH, 'center');
    w.page.drawRectangle({
      x: drawn.x - 0.5,
      y: top - drawn.h - 0.5,
      width: drawn.w + 1,
      height: drawn.h + 1,
      borderColor: LINE,
      borderWidth: 0.5,
    });
    w.y = top - drawn.h - 22;
  } else {
    w.space(8);
  }

  const details: [string, string][] = [
    ['Medium', work.medium ?? '—'],
    ['Dimensions', dimensions(work) || '—'],
    ['Edition', d.edition || 'Unique work'],
    ['Inventory no.', work.inventoryNo],
    ['Certificate no.', d.certificateNo],
  ];
  if (work.framed) details.splice(2, 0, ['Presentation', 'Framed']);
  const colW = 120;
  const startX = w.left + (w.width - colW - 230) / 2;
  for (const [k, v] of details) {
    const y = w.y;
    w.at(k.toUpperCase(), startX, y - 9, {
      font: w.fonts.sansBold,
      size: 7,
      color: MUTED,
      tracking: 1,
    });
    w.at(v, startX + colW, y - 10, { font: w.fonts.serif, size: 11 });
    w.space(18);
  }
  w.space(10);

  const editionText = d.edition
    ? d.edition.startsWith('AP')
      ? `, an artist’s proof (${d.edition}) from the edition of ${work.editionSize ?? '—'}`
      : `, impression ${d.edition} of a limited edition of ${work.editionSize}`
    : '';
  const ownership =
    sale && sale.buyerName
      ? ` It was acquired by ${sale.buyerName} on ${fmtDate(sale.saleDate, true)}.`
      : '';
  w.text(
    `I, ${artist}, certify that the work described above is an original work of art created by me${editionText}, and that the information on this certificate is true to the best of my knowledge.${ownership}`,
    { size: 11, x: w.left + 30, width: w.width - 60, align: 'center', lineHeight: 15.5 },
  );

  // Signature and seal area, anchored to the bottom of the frame.
  const baseY = 128;
  const sigW = 190;
  const sigX = w.left + 30;
  w.page.drawLine({
    start: { x: sigX, y: baseY },
    end: { x: sigX + sigW, y: baseY },
    thickness: 0.6,
    color: MUTED,
  });
  w.at('Signature of the artist', sigX, baseY - 11, {
    font: w.fonts.sans,
    size: 7.5,
    color: MUTED,
  });
  const dateX = pw - w.left - 30 - 150;
  w.page.drawLine({
    start: { x: dateX, y: baseY },
    end: { x: dateX + 150, y: baseY },
    thickness: 0.6,
    color: MUTED,
  });
  w.at(fmtDate(d.issuedOn, true), dateX, baseY + 5, { font: w.fonts.serif, size: 10.5 });
  w.at('Date issued', dateX, baseY - 11, { font: w.fonts.sans, size: 7.5, color: MUTED });

  const code = await verificationCode([
    work.inventoryNo,
    work.title,
    work.medium,
    work.year,
    d.edition,
    artist,
    d.certificateNo,
  ]);
  const contact = [s.studioName, s.website || s.email].filter(Boolean).join('  ·  ');
  w.at(`Verification ${code}`, w.left, 74, {
    font: w.fonts.sans,
    size: 7,
    color: MUTED,
    width: w.width,
    align: 'center',
  });
  if (contact)
    w.at(contact, w.left, 63, {
      font: w.fonts.sans,
      size: 7,
      color: MUTED,
      width: w.width,
      align: 'center',
    });
  return w.doc.save();
}

export interface ProvenanceData {
  work: Work;
  edition: string;
  events: WorkEvent[];
  sale: SaleView | null;
  compiledOn: string;
}

const PROVENANCE_KINDS = new Set([
  'created',
  'consigned',
  'returned',
  'exhibited',
  'sold',
  'moved',
  'note',
]);

export async function buildProvenance(
  d: ProvenanceData,
  s: Settings,
  loadImage: ImageLoader,
): Promise<Uint8Array> {
  const { work } = d;
  const artist = s.artistName || 'The Artist';
  const w = await Writer.create({
    title: `Provenance — ${work.title}`,
    author: artist,
    subject: `Provenance record for ${work.title} (${work.inventoryNo})`,
    keywords: ['provenance', work.inventoryNo],
  });
  w.setFooter(
    `Provenance record for ${work.inventoryNo}${d.edition ? ` (${d.edition})` : ''}, compiled from ${artist}’s records on ${fmtDate(d.compiledOn, true)}. Prepared with Easelkeep.`,
  );

  w.label('Provenance record');
  w.space(2);
  const top = w.y;
  const img = work.imageThumb ? await w.image(await loadImage(work.imageThumb)) : null;
  const imgW = img ? 120 : 0;
  if (img) w.fit(img, w.left + w.width - imgW, top, imgW, 120);
  const textW = w.width - (img ? imgW + 24 : 0);
  w.text(work.title, { font: w.fonts.serifItalic, size: 24, width: textW, lineHeight: 28 });
  w.text(`${artist}${work.year ? `, ${work.year}` : ''}`, {
    size: 12,
    color: MUTED,
    width: textW,
    lineHeight: 17,
  });
  w.space(8);
  const facts = [
    work.medium,
    dimensions(work),
    d.edition
      ? `Edition ${d.edition}`
      : work.editionSize
        ? `Edition of ${work.editionSize}`
        : 'Unique work',
    `Inventory ${work.inventoryNo}`,
  ].filter(Boolean);
  for (const f of facts)
    w.text(f as string, { font: w.fonts.sans, size: 9, color: INK, width: textW, lineHeight: 13 });
  w.y = Math.min(w.y, top - (img ? 132 : 0)) - 16;
  w.rule(ACCENT, 1.2, w.left, 42);
  w.space(18);

  w.label('History', { color: MUTED });
  w.space(4);
  const events = d.events.filter((e) => PROVENANCE_KINDS.has(e.kind));
  const dateW = 96;
  for (const e of events) {
    const body = [
      e.locationName && !e.title.includes(e.locationName) ? e.locationName : null,
      e.detail,
    ]
      .filter(Boolean)
      .join(' · ');
    const h =
      16 +
      (body ? w.measure(body, { size: 9.5, width: w.width - dateW - 16, lineHeight: 13 }) : 0) +
      10;
    w.ensure(h);
    const y = w.y;
    w.page.drawCircle({
      x: w.left + dateW - 8,
      y: y - 6,
      size: 2.6,
      color: e.kind === 'sold' ? ACCENT : INK,
    });
    w.at(fmtDate(e.date), w.left, y - 9, { font: w.fonts.sans, size: 8.5, color: MUTED });
    const title = e.kind === 'created' ? 'Entered in the artist’s inventory' : e.title;
    w.text(title, {
      font: w.fonts.serifBold,
      size: 11,
      x: w.left + dateW,
      width: w.width - dateW,
      lineHeight: 15,
    });
    if (body)
      w.text(body, {
        size: 9.5,
        x: w.left + dateW,
        width: w.width - dateW - 16,
        color: MUTED,
        lineHeight: 13,
      });
    w.space(10);
  }
  if (events.length === 0) w.text('No history recorded yet.', { size: 10, color: MUTED });

  if (d.sale) {
    w.space(10);
    const lines = [
      `Sold ${fmtDate(d.sale.saleDate, true)}${d.sale.locationName ? ` through ${d.sale.locationName}` : ' by the artist'}.`,
      d.sale.buyerName ? `Acquired by ${d.sale.buyerName}.` : 'Buyer details withheld.',
    ].join(' ');
    const h = w.measure(lines, { size: 10, width: w.width - 28 }) + 24;
    w.ensure(h + 8);
    const t = w.y;
    w.rect(w.left, t - h, w.width, h, WASH);
    w.y = t - 12;
    w.text(lines, { size: 10, x: w.left + 14, width: w.width - 28 });
    w.y = t - h - 18;
  }
  w.space(10);
  w.signatures([{ title: `Certified by ${artist}`, lines: ['Signature', 'Date'] }]);
  return w.save();
}

export function safeFileName(text: string): string {
  return pdfSafe(text)
    .replace(/[\\/:*?"<>|#%{}~&]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}
