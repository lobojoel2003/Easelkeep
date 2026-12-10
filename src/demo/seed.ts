import { imageFields } from '../app/photos';
import { makeConsignmentPaperwork, makeSalePaperwork } from '../app/paperwork';
import type { Db } from '../db/db';
import { consign, returnItems } from '../domain/consign';
import { saveLocation } from '../domain/places';
import { markReminded, recordPayment, recordSale } from '../domain/sales';
import { loadSettings, saveSettings } from '../domain/settings';
import type { Category } from '../domain/types';
import { addDays, today } from '../domain/util';
import { createWork, getItems } from '../domain/works';
import type { ImportedImage, Platform } from '../platform/types';
import { artwork, type ArtStyle } from './art';

type DemoPlatform = Platform & {
  importSvg: (svg: string, name: string, key: string) => Promise<ImportedImage>;
};

const ago = (days: number) => addDays(today(), -days);
const at = (days: number) => `${ago(days)}T10:00:00.000Z`;

interface DemoWork {
  key: string;
  title: string;
  category: Category;
  medium: string;
  size: [number, number, number?];
  year: number;
  price: number;
  style: ArtStyle;
  colors: string[];
  aspect: number;
  seed: number;
  created: number;
  edition?: [number, number];
  framed?: boolean;
  priceHistory?: [number, number][];
  review?: string;
  description?: string;
}

const WORKS: DemoWork[] = [
  {
    key: 'rain',
    title: 'Before the Rain',
    category: 'painting',
    medium: 'Oil on canvas',
    size: [36, 48, 1.5],
    year: 2025,
    price: 3800,
    style: 'field',
    colors: ['#d8cfc0', '#4b5d73', '#8a9aa6', '#e8c78c'],
    aspect: 0.78,
    seed: 11,
    created: 420,
    priceHistory: [
      [420, 3200],
      [210, 3800],
    ],
    description:
      'Two bands of grey-blue over a warm ground; the hour before a squall on the Columbia.',
  },
  {
    key: 'tide',
    title: 'Low Tide, Cannon Beach',
    category: 'painting',
    medium: 'Oil on linen',
    size: [30, 40],
    year: 2026,
    price: 2400,
    style: 'horizon',
    colors: ['#f3d9b1', '#e9a77c', '#f7efe1', '#6f8f9b', '#3f5f6e', '#2b3f4a'],
    aspect: 1.33,
    seed: 4,
    created: 160,
    priceHistory: [
      [160, 2200],
      [40, 2400],
    ],
  },
  {
    key: 'ochre',
    title: 'Field Notes in Ochre',
    category: 'painting',
    medium: 'Acrylic on panel',
    size: [24, 24],
    year: 2025,
    price: 1650,
    style: 'field',
    colors: ['#efe3cc', '#c8892e', '#a3542a', '#2f4a6d'],
    aspect: 1,
    seed: 23,
    created: 380,
  },
  {
    key: 'heron',
    title: 'Heron at Dusk',
    category: 'print',
    medium: 'Linocut',
    size: [12, 9],
    year: 2025,
    price: 320,
    style: 'print',
    colors: ['#f4efe4', '#24384f', '#c4532f'],
    aspect: 0.75,
    seed: 31,
    created: 400,
    edition: [25, 2],
    priceHistory: [
      [400, 280],
      [190, 320],
    ],
  },
  {
    key: 'ember',
    title: 'Ember Field',
    category: 'painting',
    medium: 'Oil on canvas',
    size: [30, 30],
    year: 2026,
    price: 2100,
    style: 'field',
    colors: ['#2a1d18', '#b5472b', '#d9822b', '#f0c27b'],
    aspect: 1,
    seed: 47,
    created: 170,
  },
  {
    key: 'fog',
    title: 'Fog Line, Neahkahnie',
    category: 'photograph',
    medium: 'Archival pigment print',
    size: [20, 30],
    year: 2024,
    price: 950,
    style: 'photo',
    colors: ['#cfd6d6', '#e6e8e3', '#8d9a9b', '#56656a', '#28343a'],
    aspect: 1.5,
    seed: 5,
    created: 520,
    edition: [10, 1],
  },
  {
    key: 'moon',
    title: 'Moon Jar No. 7',
    category: 'ceramic',
    medium: 'Porcelain, celadon glaze',
    size: [14, 13, 13],
    year: 2026,
    price: 1100,
    style: 'vessel',
    colors: ['#d9d3c8', '#efeae1', '#f4f1ea', '#cfd9cf', '#9bb0a0'],
    aspect: 0.8,
    seed: 8,
    created: 95,
  },
  {
    key: 'bottle',
    title: 'Tall Ash-Glazed Bottle',
    category: 'ceramic',
    medium: 'Wood-fired stoneware',
    size: [18, 7, 7],
    year: 2025,
    price: 780,
    style: 'vessel',
    colors: ['#cbbfae', '#e3dbcd', '#a98c5a', '#6d5a3c', '#3c3024'],
    aspect: 0.66,
    seed: 19,
    created: 260,
  },
  {
    key: 'bowls',
    title: 'Nesting Bowls (set of three)',
    category: 'ceramic',
    medium: 'Stoneware, tenmoku glaze',
    size: [5, 9, 9],
    year: 2026,
    price: 420,
    style: 'vessel',
    colors: ['#d6cdbf', '#ebe4d8', '#8a4b2a', '#4a2414', '#1e130d'],
    aspect: 0.8,
    seed: 2,
    created: 100,
  },
  {
    key: 'tidepool',
    title: 'Tidepool Studies',
    category: 'print',
    medium: 'Screenprint',
    size: [18, 24],
    year: 2024,
    price: 280,
    style: 'print',
    colors: ['#f1ece2', '#2f5d62', '#e2a33b'],
    aspect: 0.75,
    seed: 55,
    created: 330,
    edition: [40, 0],
  },
  {
    key: 'willapa',
    title: 'Willapa Bay, 6 a.m.',
    category: 'photograph',
    medium: 'Archival pigment print',
    size: [16, 24],
    year: 2025,
    price: 720,
    style: 'photo',
    colors: ['#e9d9c4', '#efe6da', '#a59a8e', '#6b6159', '#332c27'],
    aspect: 1.5,
    seed: 14,
    created: 300,
    edition: [15, 2],
  },
  {
    key: 'harbor',
    title: 'Quiet Harbor',
    category: 'painting',
    medium: 'Oil on panel',
    size: [16, 20],
    year: 2026,
    price: 1200,
    style: 'horizon',
    colors: ['#c9d6dd', '#eef0ea', '#f7f3ea', '#90a7b0', '#5d7883', '#34505c'],
    aspect: 1.25,
    seed: 61,
    created: 310,
  },
  {
    key: 'basalt',
    title: 'Basalt and Fern',
    category: 'painting',
    medium: 'Gouache on paper',
    size: [11, 14],
    year: 2026,
    price: 480,
    style: 'horizon',
    colors: ['#dfe6d3', '#f3f0e2', '#f1e3b6', '#7d9a6b', '#4c6b47', '#263a2a'],
    aspect: 1.27,
    seed: 72,
    created: 240,
  },
  {
    key: 'winter',
    title: 'Winter Light Study',
    category: 'painting',
    medium: 'Oil on panel',
    size: [12, 12],
    year: 2025,
    price: 650,
    style: 'field',
    colors: ['#e8e4dc', '#9fb4c7', '#dcd2c2', '#f6e3b4'],
    aspect: 1,
    seed: 83,
    created: 360,
  },
  {
    key: 'cedar',
    title: 'Cedar Shadows',
    category: 'drawing',
    medium: 'Charcoal on paper',
    size: [18, 24],
    year: 2026,
    price: 0,
    style: 'charcoal',
    colors: ['#efe9dd', '#221d19'],
    aspect: 0.75,
    seed: 90,
    created: 2,
    review: 'cedar shadows - charcoal on paper - 18x24.jpg',
  },
  {
    key: 'untitled',
    title: 'Untitled',
    category: 'painting',
    medium: '',
    size: [0, 0],
    year: 2026,
    price: 0,
    style: 'horizon',
    colors: ['#f2c6a0', '#d8826b', '#fff1d8', '#7b6a8f', '#544770', '#2e2747'],
    aspect: 0.8,
    seed: 97,
    created: 1,
    review: 'IMG_4821.jpg',
  },
];

export async function seedDemo(db: Db, platform: DemoPlatform): Promise<void> {
  if ((await loadSettings(db)).onboarded) return;
  await saveSettings(db, {
    artistName: 'Mara Ellison',
    studioName: 'Ellison Studio',
    email: 'hello@maraellison.example',
    phone: '(503) 555-0142',
    website: 'maraellison.example',
    address: '88 Alder Lane',
    city: 'Portland',
    region: 'OR',
    inventoryPrefix: 'ME',
    onboarded: true,
  });
  const settings = await loadSettings(db);

  const studio = await saveLocation(db, {
    name: 'Alder Lane Studio',
    kind: 'studio',
    city: 'Portland',
    region: 'OR',
    isHome: true,
  });
  await saveLocation(db, {
    name: 'Flat files & racks',
    kind: 'storage',
    city: 'Portland',
    region: 'OR',
  });
  const harbor = await saveLocation(db, {
    name: 'Harbor Light Gallery',
    kind: 'gallery',
    contactName: 'Dana Ruiz',
    email: 'dana@harborlight.example',
    phone: '(206) 555-0188',
    address: '1410 Western Ave',
    city: 'Seattle',
    region: 'WA',
    commissionPct: 50,
    paymentDays: 30,
  });
  const juniper = await saveLocation(db, {
    name: 'Juniper & Ash',
    kind: 'shop',
    contactName: 'Theo Marsh',
    email: 'theo@juniperandash.example',
    address: '2217 SE Division St',
    city: 'Portland',
    region: 'OR',
    commissionPct: 40,
    paymentDays: 30,
  });
  const fern = await saveLocation(db, {
    name: 'Fern Street Gallery',
    kind: 'gallery',
    contactName: 'Ana Ortiz',
    email: 'ana@fernstreet.example',
    address: '214 Fern Street',
    city: 'Santa Fe',
    region: 'NM',
    commissionPct: 50,
    paymentDays: 45,
  });
  const biennial = await saveLocation(db, {
    name: 'Coastal Arts Biennial',
    kind: 'show',
    contactName: 'Registrar',
    email: 'registrar@coastalarts.example',
    city: 'Astoria',
    region: 'OR',
    commissionPct: 30,
    paymentDays: 30,
  });
  void studio;

  // Works, each with a generated "photo".
  const ids: Record<string, string> = {};
  for (const w of WORKS) {
    const img = await platform.importSvg(
      artwork(w.style, w.seed, w.colors, w.aspect),
      w.review ?? `${w.key}.jpg`,
      `demo-${w.key}`,
    );
    const id = await createWork(
      db,
      {
        title: w.title,
        category: w.category,
        medium: w.medium || null,
        height: w.size[0] || null,
        width: w.size[1] || null,
        depth: w.size[2] ?? null,
        year: w.year,
        price: w.price || null,
        editionSize: w.edition?.[0] ?? null,
        apCount: w.edition?.[1] ?? 0,
        framed: w.framed,
        description: w.description ?? null,
        needsReview: Boolean(w.review),
        sourceFile: w.review ?? null,
        createdAt: at(w.created),
      },
      { prefix: settings.inventoryPrefix, image: imageFields(img) },
    );
    ids[w.key] = id;
    if (w.priceHistory) {
      await db.write([
        { sql: 'DELETE FROM price_history WHERE work_id = ?', params: [id] },
        ...w.priceHistory.map(([days, price], i) => ({
          sql: 'INSERT INTO price_history (id, work_id, price, effective_at, note) VALUES (?, ?, ?, ?, ?)',
          params: [
            `${id}-p${i}`,
            id,
            price,
            ago(days),
            i === 0 ? 'Initial price' : 'Raised after a strong season',
          ],
        })),
      ]);
    }
  }
  const item = async (key: string, n = 0) => (await getItems(db, ids[key]!))[n]!.id;

  // A juried show early in the year: one print sold, the painting came home.
  const show = await consign(db, {
    locationId: biennial,
    itemIds: [await item('harbor'), await item('tidepool', 0)],
    dateOut: ago(290),
    termEnd: ago(230),
    commissionPct: 30,
    paymentDays: 30,
  });
  const s0 = await recordSale(db, {
    itemId: await item('tidepool', 0),
    saleDate: ago(268),
    salePrice: 280,
    buyerName: 'June Okafor',
  });
  await recordPayment(db, s0, 196, ago(250));
  await returnItems(db, show, [await item('harbor')], ago(228));

  // Studio sales through the year.
  await recordSale(db, {
    itemId: await item('winter'),
    saleDate: ago(318),
    salePrice: 650,
    buyerName: 'Lena Morales',
  });
  await recordSale(db, {
    itemId: await item('heron', 4),
    saleDate: ago(212),
    salePrice: 320,
    buyerName: 'Sam Whitford',
  });
  await recordSale(db, {
    itemId: await item('willapa', 0),
    saleDate: ago(150),
    salePrice: 720,
    buyerName: 'Priya Natarajan',
  });
  await recordSale(db, {
    itemId: await item('fog', 1),
    saleDate: ago(118),
    salePrice: 950,
    buyerName: 'Gareth Lin',
  });
  await recordSale(db, {
    itemId: await item('heron', 2),
    saleDate: ago(96),
    salePrice: 320,
    buyerName: 'Hana Ito',
  });

  // Fern Street: a painting sold 75 days ago, still unpaid after two reminders.
  const fernC = await consign(db, {
    locationId: fern,
    itemIds: [await item('ochre'), await item('willapa', 1), await item('basalt')],
    dateOut: ago(201),
    termEnd: ago(-160),
    commissionPct: 50,
    paymentDays: 45,
  });
  const fernSale = await recordSale(db, {
    itemId: await item('ochre'),
    saleDate: ago(75),
    salePrice: 1650,
    buyerName: 'Rosa Delgado',
  });
  await markReminded(db, [fernSale], ago(24));
  await markReminded(db, [fernSale], ago(9));
  await recordSale(db, {
    itemId: await item('basalt'),
    saleDate: ago(176),
    salePrice: 480,
    buyerName: 'Collector, via gallery',
  });
  await db.write([
    {
      sql: 'UPDATE sales SET paid_amount = net_amount, paid_at = ? WHERE item_id = ?',
      params: [ago(150), await item('basalt')],
    },
  ]);

  // Harbor Light: the main gallery. One big sale overdue, one recent.
  const harborC = await consign(db, {
    locationId: harbor,
    itemIds: [
      await item('rain'),
      await item('ember'),
      await item('heron', 0),
      await item('heron', 1),
      await item('fog', 0),
    ],
    dateOut: ago(148),
    termEnd: ago(-32),
    commissionPct: 50,
    paymentDays: 30,
  });
  const rainSale = await recordSale(db, {
    itemId: await item('rain'),
    saleDate: ago(52),
    salePrice: 3800,
    buyerName: 'The Whitcombe Collection',
  });
  await markReminded(db, [rainSale], ago(15));
  await recordSale(db, { itemId: await item('heron', 0), saleDate: ago(19), salePrice: 320 });
  await db.write([
    {
      sql: 'UPDATE consignments SET signed_at = ? WHERE id IN (?, ?)',
      params: [ago(148), harborC, fernC],
    },
  ]);

  // Juniper & Ash: ceramics and prints, one set sold and paid.
  const juniperC = await consign(db, {
    locationId: juniper,
    itemIds: [
      await item('moon'),
      await item('bottle'),
      await item('bowls'),
      await item('tidepool', 2),
      await item('tidepool', 3),
    ],
    dateOut: ago(64),
    termEnd: ago(-116),
    commissionPct: 40,
    paymentDays: 30,
  });
  const bowls = await recordSale(db, {
    itemId: await item('bowls'),
    saleDate: ago(31),
    salePrice: 420,
    buyerName: 'Iris Feld',
  });
  await recordPayment(db, bowls, 252, ago(11));

  // Low Tide just went to Harbor Light too.
  const lowTide = await consign(db, {
    locationId: harbor,
    itemIds: [await item('tide')],
    dateOut: ago(12),
    termEnd: ago(-168),
    commissionPct: 50,
    paymentDays: 30,
  });

  const ctx = { db, platform, settings };
  for (const c of [harborC, juniperC, fernC, lowTide, show]) await makeConsignmentPaperwork(ctx, c);
  for (const s of [rainSale, bowls]) await makeSalePaperwork(ctx, s);
}
