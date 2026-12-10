import type { Db } from '../db/db';
import { getConsignment } from '../domain/consign';
import { recordDocument } from '../domain/documents';
import { editionLabel } from '../domain/format';
import { getSale } from '../domain/sales';
import type { Settings } from '../domain/settings';
import { today } from '../domain/util';
import { getItem, getWork, workEvents } from '../domain/works';
import { buildAgreement, buildReceipt } from '../pdf/consignment';
import { buildCertificate, buildProvenance, certificateNumber, safeFileName } from '../pdf/sale';
import type { Platform } from '../platform/types';

export interface Ctx {
  db: Db;
  platform: Platform;
  settings: Settings;
}

const loader = (platform: Platform) => (rel: string) => platform.readFile(rel);

/** Prints the agreement and the receipt for a consignment into documents/. */
export async function makeConsignmentPaperwork(ctx: Ctx, consignmentId: string) {
  const c = await getConsignment(ctx.db, consignmentId);
  if (!c) throw new Error('That consignment no longer exists.');
  const base = `documents/consignments/${c.number} ${safeFileName(c.location.name)}`;
  const agreementPath = `${base} - Agreement.pdf`;
  const receiptPath = `${base} - Receipt.pdf`;
  const [agreement, receipt] = await Promise.all([
    buildAgreement(c, ctx.settings),
    buildReceipt(c, ctx.settings, loader(ctx.platform)),
  ]);
  await ctx.platform.writeFile(agreementPath, agreement);
  await ctx.platform.writeFile(receiptPath, receipt);
  await recordDocument(ctx.db, {
    kind: 'agreement',
    title: `Consignment agreement ${c.number}`,
    path: agreementPath,
    consignmentId: c.id,
  });
  await recordDocument(ctx.db, {
    kind: 'receipt',
    title: `Consignment receipt ${c.number}`,
    path: receiptPath,
    consignmentId: c.id,
  });
  return { agreementPath, receiptPath };
}

/** Prints the certificate of authenticity and the provenance record for a sale. */
export async function makeSalePaperwork(ctx: Ctx, saleId: string) {
  const sale = await getSale(ctx.db, saleId);
  if (!sale) throw new Error('That sale no longer exists.');
  return makeWorkPaperwork(ctx, sale.itemId, saleId);
}

/** Certificate + provenance for any piece (sold or not). */
export async function makeWorkPaperwork(ctx: Ctx, itemId: string, saleId?: string) {
  const item = await getItem(ctx.db, itemId);
  if (!item) throw new Error('That piece no longer exists.');
  const work = (await getWork(ctx.db, item.workId))!;
  const sale = saleId ? ((await getSale(ctx.db, saleId)) ?? null) : null;
  const edition = editionLabel(item.editionNo, item.isAp, work.editionSize, work.apCount);
  const certificateNo = certificateNumber(work, edition);
  const events = (await workEvents(ctx.db, work.id)).filter(
    (e) => !e.itemId || e.itemId === item.id,
  );
  const issuedOn = today();
  const name = `${work.inventoryNo}${edition ? ` (${edition.replace('/', ' of ')})` : ''} ${safeFileName(work.title)}`;
  const certificatePath = `documents/certificates/${name} - Certificate of Authenticity.pdf`;
  const provenancePath = `documents/provenance/${name} - Provenance.pdf`;
  const [certificate, provenance] = await Promise.all([
    buildCertificate(
      { work, sale, edition, certificateNo, issuedOn },
      ctx.settings,
      loader(ctx.platform),
    ),
    buildProvenance(
      { work, edition, events, sale, compiledOn: issuedOn },
      ctx.settings,
      loader(ctx.platform),
    ),
  ]);
  await ctx.platform.writeFile(certificatePath, certificate);
  await ctx.platform.writeFile(provenancePath, provenance);
  await recordDocument(ctx.db, {
    kind: 'certificate',
    title: `Certificate of authenticity${edition ? ` ${edition}` : ''}`,
    path: certificatePath,
    workId: work.id,
    itemId: item.id,
    saleId: sale?.id ?? null,
  });
  await recordDocument(ctx.db, {
    kind: 'provenance',
    title: `Provenance record${edition ? ` ${edition}` : ''}`,
    path: provenancePath,
    workId: work.id,
    itemId: item.id,
    saleId: sale?.id ?? null,
  });
  return { certificatePath, provenancePath };
}
