import { beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../db/db';
import { settings, studio } from '../test/helpers';
import {
  consign,
  getConsignment,
  listConsignments,
  markSigned,
  pickItems,
  returnItems,
} from './consign';
import { homeStats, outByPlace, recentActivity, salesByMonth } from './dashboard';
import { inventoryCsv, salesCsv, toCsv } from './exporting';
import { listLocations, saveLocation, setLocationArchived } from './places';
import { composeReminder, mailtoUrl, suggestTone } from './reminders';
import {
  daysOverdue,
  deleteSale,
  getSale,
  isPaid,
  listSales,
  netAmount,
  owed,
  recordPayment,
  recordSale,
  unpaidByPayer,
} from './sales';
import { createWork, deleteWork, getItems, getWorkSummary } from './works';

describe('consigning, selling and getting paid', () => {
  let db: Db;
  let home: string;
  let gallery: string;
  let painting: string;
  let print: string;

  beforeEach(async () => {
    ({ db, home, gallery } = await studio());
    painting = await createWork(
      db,
      { title: 'Low Tide', category: 'painting', price: 2400 },
      { prefix: 'EK' },
    );
    print = await createWork(
      db,
      { title: 'Heron', category: 'print', price: 300, editionSize: 25, apCount: 2 },
      { prefix: 'EK' },
    );
  });

  async function consignBoth(dateOut = '2026-03-01') {
    const { itemIds, unavailable } = await pickItems(db, [painting, print]);
    expect(unavailable).toEqual([]);
    return consign(db, {
      locationId: gallery,
      itemIds,
      dateOut,
      termEnd: '2026-09-01',
      commissionPct: 50,
      paymentDays: 30,
    });
  }

  it('consigns a batch in one step', async () => {
    const id = await consignBoth();
    const c = (await getConsignment(db, id))!;
    expect(c.number).toBe('C-2026-001');
    expect(c.region).toBe('WA');
    expect(c.lines.map((l) => [l.title, l.editionNo, l.retailPrice])).toEqual([
      ['Low Tide', null, 2400],
      ['Heron', 1, 300],
    ]);
    expect(c.totals).toMatchObject({ retail: 2700, artistNet: 1350, out: 2 });
    expect((await getWorkSummary(db, painting))!.status).toBe('consigned');
    // The print still has impressions in the studio.
    expect((await getWorkSummary(db, print))!).toMatchObject({
      status: 'available',
      consignedCount: 1,
    });

    // The next pick for the print is impression 2.
    const next = await pickItems(db, [print, painting]);
    expect(next.unavailable).toEqual([painting]);
    const items = await getItems(db, print);
    expect(next.itemIds).toEqual([items[1]!.id]);
  });

  it('refuses to consign work that is already out, or to a studio', async () => {
    const id = await consignBoth();
    const c = (await getConsignment(db, id))!;
    await expect(
      consign(db, {
        locationId: gallery,
        itemIds: [c.lines[0]!.itemId],
        commissionPct: 50,
        paymentDays: 30,
      }),
    ).rejects.toThrow(/not in the studio/);
    const items = await getItems(db, print);
    await expect(
      consign(db, { locationId: home, itemIds: [items[3]!.id], commissionPct: 0, paymentDays: 0 }),
    ).rejects.toThrow(/not a gallery/);
  });

  it('returns work and closes the consignment when nothing is left out', async () => {
    const id = await consignBoth();
    const c = (await getConsignment(db, id))!;
    await returnItems(db, id, [c.lines[0]!.itemId], '2026-04-01');
    expect((await getConsignment(db, id))!.status).toBe('open');
    expect((await getWorkSummary(db, painting))!).toMatchObject({
      status: 'available',
      locationId: home,
    });
    await returnItems(db, id, [c.lines[1]!.itemId], '2026-04-02');
    expect((await getConsignment(db, id))!.status).toBe('closed');
    await markSigned(db, id, '2026-03-02');
    expect((await getConsignment(db, id))!.signedAt).toBe('2026-03-02');
  });

  it('records a gallery sale with commission, due date and reminders', async () => {
    const id = await consignBoth();
    const c = (await getConsignment(db, id))!;
    const saleId = await recordSale(db, {
      itemId: c.lines[0]!.itemId,
      saleDate: '2026-04-10',
      salePrice: 2400,
      buyerName: 'Priya Natarajan',
    });
    const sale = (await getSale(db, saleId))!;
    expect(sale).toMatchObject({
      number: 'S-2026-001',
      locationId: gallery,
      consignmentId: id,
      commissionPct: 50,
      netAmount: 1200,
      paidAmount: 0,
      dueDate: '2026-05-10',
      locationName: 'Harbor Light Gallery',
    });
    expect(owed(sale)).toBe(1200);
    expect(daysOverdue(sale, '2026-05-01')).toBe(0);
    expect(daysOverdue(sale, '2026-06-09')).toBe(30);
    expect((await getWorkSummary(db, painting))!.status).toBe('sold');

    const stats = await homeStats(db, '2026-06-09');
    expect(stats).toMatchObject({
      out: 1,
      outValue: 300,
      owed: 1200,
      overdue: 1200,
      soldThisYear: 2400,
      soldCountThisYear: 1,
    });

    const [group] = await unpaidByPayer(db, '2026-06-09');
    expect(group).toMatchObject({
      locationName: 'Harbor Light Gallery',
      email: 'dana@harborlight.example',
      total: 1200,
      maxOverdue: 30,
    });
    expect(suggestTone(group!, '2026-05-12')).toBe('friendly');
    expect(suggestTone(group!, '2026-06-09')).toBe('follow-up');
    expect(suggestTone(group!, '2026-07-09')).toBe('firm');

    const friendly = composeReminder(group!, settings, 'friendly', '2026-05-12');
    expect(friendly.to).toBe('dana@harborlight.example');
    expect(friendly.body).toContain('Hi Dana,');
    expect(friendly.body).toContain('“Low Tide”');
    expect(friendly.body).toContain('$1,200.00');
    expect(friendly.body).toContain('Mara Ellison');
    const firm = composeReminder(group!, settings, 'firm', '2026-07-09');
    expect(firm.subject).toContain('C-2026-001');
    expect(firm.body).toContain('Wash. Rev. Code ch. 18.110');
    const url = mailtoUrl(firm);
    expect(url.startsWith('mailto:dana@harborlight.example?subject=')).toBe(true);
    expect(url).not.toContain(' ');

    await recordPayment(db, saleId, 500, '2026-06-15');
    expect(isPaid((await getSale(db, saleId))!)).toBe(false);
    await recordPayment(db, saleId, 700, '2026-06-20');
    const paid = (await getSale(db, saleId))!;
    expect(isPaid(paid)).toBe(true);
    expect(paid.paidAt).toBe('2026-06-20');
    expect(await unpaidByPayer(db)).toEqual([]);
  });

  it('records studio sales as paid unless told otherwise', async () => {
    const items = await getItems(db, print);
    const saleId = await recordSale(db, {
      itemId: items[4]!.id,
      saleDate: '2026-02-02',
      salePrice: 300,
      buyerName: 'Sam',
    });
    const sale = (await getSale(db, saleId))!;
    expect(sale).toMatchObject({
      commissionPct: 0,
      netAmount: 300,
      paidAmount: 300,
      locationId: null,
    });
    const invoiced = await recordSale(db, {
      itemId: items[5]!.id,
      salePrice: 280,
      paidInFull: false,
      buyerEmail: 'b@example.com',
      buyerName: 'Bo',
    });
    expect(owed((await getSale(db, invoiced))!)).toBe(280);
    const groups = await unpaidByPayer(db);
    expect(groups[0]).toMatchObject({
      locationId: null,
      locationName: 'Bo',
      email: 'b@example.com',
    });
    expect(composeReminder(groups[0]!, settings, 'friendly').subject).toContain('Invoice reminder');
  });

  it('closes the consignment once every piece is sold or returned', async () => {
    const id = await consignBoth();
    const c = (await getConsignment(db, id))!;
    await recordSale(db, { itemId: c.lines[0]!.itemId, salePrice: 2400 });
    await returnItems(db, id, [c.lines[1]!.itemId]);
    expect((await getConsignment(db, id))!).toMatchObject({ status: 'closed' });
    const [summary] = await listConsignments(db);
    expect(summary).toMatchObject({
      lineCount: 2,
      outCount: 0,
      soldCount: 1,
      locationName: 'Harbor Light Gallery',
    });
  });

  it('undoes a sale made by mistake', async () => {
    const id = await consignBoth();
    const c = (await getConsignment(db, id))!;
    const saleId = await recordSale(db, { itemId: c.lines[0]!.itemId, salePrice: 2400 });
    expect((await getConsignment(db, id))!.status).toBe('open');
    await deleteSale(db, saleId);
    expect(await listSales(db)).toEqual([]);
    expect((await getWorkSummary(db, painting))!).toMatchObject({
      status: 'consigned',
      locationId: gallery,
    });
    expect((await getConsignment(db, id))!.totals.out).toBe(2);
  });

  it('summarises places and keeps history', async () => {
    await consignBoth('2026-01-15');
    const places = await outByPlace(db);
    expect(places).toHaveLength(1);
    expect(places[0]).toMatchObject({
      name: 'Harbor Light Gallery',
      count: 2,
      value: 2700,
      oldestOut: '2026-01-15',
    });
    expect(places[0]!.thumbs).toHaveLength(2);
    const locs = await listLocations(db);
    expect(locs.find((l) => l.id === gallery)).toMatchObject({
      consignedCount: 2,
      consignedValue: 2700,
    });
    await expect(setLocationArchived(db, gallery, true)).rejects.toThrow(/still there/);
    await expect(deleteWork(db, painting)).rejects.toThrow(/Archive it instead/);
    const activity = await recentActivity(db, 10);
    expect(activity.some((a) => a.kind === 'consigned' && a.workTitle === 'Low Tide')).toBe(true);
  });

  it('exports CSV', async () => {
    const id = await consignBoth();
    const c = (await getConsignment(db, id))!;
    await recordSale(db, {
      itemId: c.lines[1]!.itemId,
      saleDate: '2026-03-03',
      salePrice: 300,
      buyerName: 'Lee, "Jo"',
    });
    const inv = await inventoryCsv(db);
    expect(inv.split('\r\n')[0]).toContain('Inventory no.,Title');
    expect(inv).toContain('"Lee, ""Jo"""');
    expect(inv.trim().split('\r\n')).toHaveLength(1 + 1 + 27);
    expect(await salesCsv(db)).toContain('S-2026-001,2026-03-03');
    expect(toCsv(['a'], [['x\ny']])).toBe('a\r\n"x\ny"\r\n');
    const months = await salesByMonth(db, 3, '2026-04-20');
    expect(months).toEqual([
      { month: '2026-02', total: 0 },
      { month: '2026-03', total: 300 },
      { month: '2026-04', total: 0 },
    ]);
  });

  it('computes net amounts to the cent', () => {
    expect(netAmount(1234.56, 40)).toBe(740.74);
    expect(netAmount(100, 0)).toBe(100);
  });

  it('updates places', async () => {
    const id = await saveLocation(db, { name: 'Fair', kind: 'show' });
    await saveLocation(db, { name: 'Spring Fair', kind: 'show', region: 'or' }, id);
    const all = await listLocations(db);
    expect(all.find((l) => l.id === id)).toMatchObject({ name: 'Spring Fair', region: 'OR' });
  });
});
