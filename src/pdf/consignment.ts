import type { ConsignmentView } from '../domain/consign';
import { dimensions, editionLabel, fmtDate, money, percent } from '../domain/format';
import { placeAddress } from '../domain/places';
import type { Settings } from '../domain/settings';
import { round2 } from '../domain/util';
import {
  lawFor,
  lawSummaryFormal,
  protectionClause,
  stateName,
  verificationNote,
} from '../law/states';
import { ACCENT, INK, LINE, MUTED, WASH, Writer } from './writer';

export type ImageLoader = (relativePath: string) => Promise<Uint8Array | null>;

const DISCLAIMER =
  'Prepared with Easelkeep. This template is not legal advice. Consignment laws differ by state and change over time; confirm the current statute or ask a lawyer (many states have Volunteer Lawyers for the Arts).';

function artistBlock(s: Settings): string[] {
  return [
    s.artistName || 'Artist name',
    s.studioName,
    s.address,
    [s.city, s.region].filter(Boolean).join(', '),
    s.email,
    s.phone,
  ].filter((l): l is string => Boolean(l && l.trim()));
}

function consigneeBlock(c: ConsignmentView): string[] {
  const l = c.location;
  return [
    l.name,
    l.contactName ? `Attn: ${l.contactName}` : '',
    l.address ?? '',
    [l.city, l.region].filter(Boolean).join(', '),
    l.email ?? '',
    l.phone ?? '',
  ].filter(Boolean);
}

function parties(w: Writer, s: Settings, c: ConsignmentView): void {
  const gap = 28;
  const colW = (w.width - gap) / 2;
  const a = artistBlock(s);
  const b = consigneeBlock(c);
  const rows = Math.max(a.length, b.length);
  const height = 16 + rows * 14 + 14;
  w.ensure(height);
  const top = w.y;
  w.rect(w.left, top - height, w.width, height, WASH);
  const col = (title: string, lines: string[], x: number) => {
    w.at(title.toUpperCase(), x + 14, top - 18, {
      font: w.fonts.sansBold,
      size: 7,
      color: ACCENT,
      tracking: 1.2,
    });
    lines.forEach((line, i) =>
      w.at(line, x + 14, top - 34 - i * 14, {
        font: i === 0 ? w.fonts.serifBold : w.fonts.serif,
        size: i === 0 ? 11.5 : 10,
        color: i === 0 ? INK : MUTED,
      }),
    );
  };
  col('Artist', a, w.left);
  col('Consignee', b, w.left + colW + gap);
  w.y = top - height - 18;
}

function header(w: Writer, eyebrow: string, title: string, meta: string): void {
  w.label(eyebrow);
  w.space(2);
  w.text(title, { font: w.fonts.serif, size: 25, lineHeight: 30 });
  w.text(meta, { font: w.fonts.sans, size: 9, color: MUTED, lineHeight: 14 });
  w.space(10);
  w.rule(ACCENT, 1.2, w.left, 42);
  w.space(18);
}

function clause(w: Writer, n: number, title: string, body: string): void {
  const size = 10.5;
  const titleText = `${n}.  ${title}`;
  w.ensure(14 + Math.min(w.measure(body, { size, width: w.width - 20 }), 40));
  w.text(titleText, { font: w.fonts.serifBold, size: 11, lineHeight: 15 });
  w.text(body, { size, x: w.left + 20, width: w.width - 20, lineHeight: 14.5 });
  w.space(8);
}

export async function buildAgreement(c: ConsignmentView, s: Settings): Promise<Uint8Array> {
  const region = c.region ?? c.location.region;
  const law = lawFor(region);
  const state = stateName(region) || 'the state where the Works are held';
  const w = await Writer.create({
    title: `Consignment Agreement ${c.number}`,
    author: s.artistName || 'Artist',
    subject: `Consignment of artwork to ${c.location.name}`,
    keywords: ['consignment', 'agreement', c.number],
  });
  w.setFooter(
    `Agreement ${c.number} · ${s.artistName || 'Artist'} and ${c.location.name}. ${DISCLAIMER}`,
  );

  header(
    w,
    'Consignment agreement',
    'Consignment of Artwork',
    `Agreement ${c.number}  ·  ${fmtDate(c.dateOut, true)}  ·  ${c.lines.length} ${c.lines.length === 1 ? 'work' : 'works'}`,
  );
  parties(w, s, c);

  const artistShare = round2(100 - c.commissionPct);
  const term = c.termEnd
    ? `This consignment begins on ${fmtDate(c.dateOut, true)} and ends on ${fmtDate(c.termEnd, true)}, unless both parties extend it in writing. Either party may end it earlier by giving 30 days’ written notice.`
    : `This consignment begins on ${fmtDate(c.dateOut, true)} and continues until either party ends it by giving 30 days’ written notice.`;

  const clauses: [string, string][] = [
    [
      'Consignment',
      `The Artist consigns to the Consignee the original works of art listed in the attached Consignment Receipt and Schedule of Works ${c.number} (the “Works”), for exhibition and sale on the terms of this agreement. The Consignee accepts the Works as the Artist’s agent for the limited purpose of selling them to the public.`,
    ],
    ['Term', term],
    [
      'Prices',
      'Each Work is offered at the retail price shown in the Schedule of Works. The Consignee will not sell a Work below that price, or exchange, lend or rent it, without the Artist’s prior written consent.',
    ],
    [
      'Commission',
      `For each Work sold, the Consignee keeps a commission of ${percent(c.commissionPct)} of the retail price received and the Artist receives the remaining ${percent(artistShare)}. No other fee, cost or deduction may be taken from the Artist’s share without the Artist’s written consent.`,
    ],
    [
      'Payment',
      `The Consignee will pay the Artist’s share of each sale within ${c.paymentDays} days of receiving payment from the buyer, with a statement naming the Work, the date and price of the sale and, where the buyer agrees, the buyer’s name and contact details for the Artist’s provenance records. Installment sales are paid to the Artist first, up to the Artist’s share, unless the Artist agrees otherwise in writing.`,
    ],
    ['Ownership and protection from creditors', protectionClause(region, stateName(region))],
    [
      'Care, loss and insurance',
      'The Consignee is responsible for each Work from receipt until it is returned to the Artist or delivered to a buyer. The Consignee will keep the Works insured against loss, theft and damage for at least the Artist’s share of their retail prices, and will pay the Artist that share for any Work lost, stolen or damaged while in its care.',
    ],
    [
      'Display and copyright',
      'The Artist keeps all copyright in the Works. The Consignee may photograph and reproduce the Works only to promote their exhibition and sale, always crediting the Artist, and will not alter, frame or display a Work in a way the Artist has not approved.',
    ],
    [
      'Return of work',
      'At the end of the term, or within 14 days of the Artist’s written request for any unsold Work, the Consignee will make the unsold Works available for collection in the condition in which they were received.',
    ],
    [
      'Records',
      'The Consignee will keep accurate records of the Works and of every sale and payment, and will let the Artist review them on reasonable notice.',
    ],
    [
      'General',
      `This agreement is governed by the law of ${state}. It is the entire agreement between the parties about the Works and may be changed only in a writing signed by both. If any part is unenforceable, the rest remains in effect.`,
    ],
  ];
  clauses.forEach(([title, body], i) => clause(w, i + 1, title, body));
  if (c.notes?.trim()) clause(w, clauses.length + 1, 'Additional terms', c.notes.trim());

  // A note on the law, for both parties.
  const note = law
    ? `In ${law.name}, ${lawSummaryFormal(law).replace(/^./, (c) => c.toLowerCase())} ${law.notes} See ${law.citation}. ${verificationNote(law)}`
    : `No artist-consignment statute was found for ${state}. The ownership clause above still records that this is a true consignment; consider filing a UCC-1 financing statement for valuable consignments.`;
  const noteH = w.measure(note, { size: 9, width: w.width - 28, lineHeight: 12.5 }) + 34;
  w.ensure(noteH + 10);
  w.space(4);
  const top = w.y;
  w.rect(w.left, top - noteH, w.width, noteH, WASH);
  w.page.drawRectangle({ x: w.left, y: top - noteH, width: 2.5, height: noteH, color: ACCENT });
  w.y = top - 12;
  w.label(law ? `About ${law.name} law` : 'About the law', { x: w.left + 14 });
  w.text(note, { size: 9, x: w.left + 14, width: w.width - 28, lineHeight: 12.5, color: INK });
  w.y = top - noteH - 22;

  w.signatures([
    { title: s.artistName || 'Artist', lines: ['Artist signature', 'Date'] },
    { title: c.location.name, lines: ['Signature, name and title', 'Date'] },
  ]);
  return w.save();
}

export async function buildReceipt(
  c: ConsignmentView,
  s: Settings,
  loadImage: ImageLoader,
): Promise<Uint8Array> {
  const w = await Writer.create({
    title: `Consignment Receipt ${c.number}`,
    author: s.artistName || 'Artist',
    subject: `Works consigned to ${c.location.name}`,
    keywords: ['consignment', 'receipt', c.number],
  });
  w.setFooter(
    `Receipt ${c.number} · Schedule of Works to Consignment Agreement ${c.number}. Prepared with Easelkeep.`,
  );
  header(
    w,
    'Consignment receipt',
    'Receipt & Schedule of Works',
    `${c.number}  ·  Delivered ${fmtDate(c.dateOut, true)}${c.termEnd ? `  ·  Term ends ${fmtDate(c.termEnd, true)}` : ''}  ·  Commission ${percent(c.commissionPct)}  ·  Payment within ${c.paymentDays} days`,
  );
  parties(w, s, c);

  // Table
  const cols = [
    { title: '', w: 54 },
    { title: 'Work', w: 0 },
    { title: 'Edition', w: 56 },
    { title: 'Retail', w: 66 },
    { title: 'Artist share', w: 74 },
  ];
  const fixed = cols.reduce((sum, col) => sum + col.w, 0);
  cols[1]!.w = w.width - fixed;
  const xs: number[] = [];
  cols.reduce((x, col) => (xs.push(x), x + col.w), w.left);

  const headerRow = () => {
    w.ensure(30);
    const y = w.y;
    cols.forEach((col, i) =>
      w.at(col.title.toUpperCase(), xs[i]! + (i >= 3 ? 0 : 0), y - 8, {
        font: w.fonts.sansBold,
        size: 7,
        color: MUTED,
        tracking: 0.8,
        width: col.w - 6,
        align: i >= 3 ? 'right' : 'left',
      }),
    );
    w.space(14);
    w.rule(INK, 0.8);
    w.space(6);
  };
  headerRow();

  const share = (price: number | null) =>
    price === null ? null : round2(price * (1 - c.commissionPct / 100));
  let retailTotal = 0;
  let shareTotal = 0;
  for (const [index, line] of c.lines.entries()) {
    const rowH = 58;
    if (w.y - rowH < w.bottom) {
      w.newPage();
      headerRow();
    }
    const top = w.y;
    const img = line.imageThumb ? await w.image(await loadImage(line.imageThumb)) : null;
    if (img) w.fit(img, xs[0]!, top - 2, 46, 46);
    else w.rect(xs[0]!, top - 48, 46, 46, WASH, LINE);
    const textX = xs[1]! + 4;
    const tw = cols[1]!.w - 10;
    w.at(`${index + 1}.  ${line.title}`, textX, top - 12, { font: w.fonts.serifBold, size: 10.5 });
    const meta = [line.inventoryNo, line.year ? String(line.year) : null]
      .filter(Boolean)
      .join(' · ');
    w.at(meta, textX, top - 25, { font: w.fonts.sans, size: 7.5, color: MUTED });
    const desc = [line.medium, dimensions(line), line.framed ? 'framed' : null]
      .filter(Boolean)
      .join(', ');
    w.at(desc.length > 70 ? `${desc.slice(0, 68)}…` : desc, textX, top - 37, {
      font: w.fonts.serifItalic,
      size: 9,
      color: INK,
      width: tw,
    });
    const ed = editionLabel(line.editionNo, line.isAp, line.editionSize, line.apCount) || 'Unique';
    w.at(ed, xs[2]!, top - 12, { font: w.fonts.serif, size: 10 });
    w.at(money(line.retailPrice, s.currency, true), xs[3]!, top - 12, {
      font: w.fonts.serif,
      size: 10,
      width: cols[3]!.w - 6,
      align: 'right',
    });
    const sh = share(line.retailPrice);
    w.at(money(sh, s.currency, true), xs[4]!, top - 12, {
      font: w.fonts.serif,
      size: 10,
      width: cols[4]!.w - 6,
      align: 'right',
    });
    retailTotal += line.retailPrice ?? 0;
    shareTotal += sh ?? 0;
    w.y = top - rowH + 6;
    w.rule(LINE, 0.5);
    w.space(6);
  }
  w.ensure(40);
  w.space(4);
  const y = w.y;
  w.at(`${c.lines.length} ${c.lines.length === 1 ? 'work' : 'works'}`, xs[1]! + 4, y - 10, {
    font: w.fonts.serifBold,
    size: 10.5,
  });
  w.at(money(retailTotal, s.currency, true), xs[3]!, y - 10, {
    font: w.fonts.serifBold,
    size: 10.5,
    width: cols[3]!.w - 6,
    align: 'right',
  });
  w.at(money(round2(shareTotal), s.currency, true), xs[4]!, y - 10, {
    font: w.fonts.serifBold,
    size: 10.5,
    width: cols[4]!.w - 6,
    align: 'right',
  });
  w.space(30);

  w.ensure(110);
  w.text(
    `${c.location.name} acknowledges receiving the works listed above from ${s.artistName || 'the Artist'} on ${fmtDate(c.dateOut, true)}, in good condition except as noted below, to be held on consignment under Agreement ${c.number}.`,
    { size: 10.5, lineHeight: 14.5 },
  );
  w.space(10);
  w.label('Condition notes', { color: MUTED });
  for (let i = 0; i < 2; i++) {
    w.space(20);
    w.rule(LINE, 0.6);
  }
  w.space(18);
  w.signatures([
    {
      title: `Received for ${c.location.name}`,
      lines: ['Signature', 'Printed name and title', 'Date'],
    },
    {
      title: `Delivered by ${s.artistName || 'the Artist'}`,
      lines: ['Signature', 'Printed name', 'Date'],
    },
  ]);
  return w.save();
}

export function consignmentAddress(c: ConsignmentView): string {
  return placeAddress(c.location);
}
