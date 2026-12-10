import type { Category, Unit } from './types';

/**
 * What Easelkeep can learn about a piece from its photo file alone. Artists
 * often name files like "Blue Heron - oil on canvas - 24x36in - 2024.jpg"
 * or "linocut_harbor_3-25.png"; the camera adds the date it was taken.
 */
export interface PhotoGuess {
  title: string;
  medium: string | null;
  category: Category;
  height: number | null;
  width: number | null;
  depth: number | null;
  unit: Unit | null;
  year: number | null;
  editionNo: number | null;
  editionSize: number | null;
  price: number | null;
}

const CAMERA_NAME =
  /^(img|dsc|dscn|dscf|pxl|p\d|photo|image|scan|screenshot|wp|gopr|dji|mvimg|_mg|sam|cimg)[-_ ]?\d/i;

interface MediumRule {
  pattern: RegExp;
  medium: string;
  category: Category;
}

// Order matters: more specific phrases first.
const MEDIUMS: MediumRule[] = [
  {
    pattern: /archival pigment( print)?/i,
    medium: 'Archival pigment print',
    category: 'photograph',
  },
  { pattern: /gelatin silver( print)?/i, medium: 'Gelatin silver print', category: 'photograph' },
  { pattern: /\bc-?print\b|chromogenic/i, medium: 'Chromogenic print', category: 'photograph' },
  {
    pattern: /platinum( |-)palladium/i,
    medium: 'Platinum-palladium print',
    category: 'photograph',
  },
  { pattern: /cyanotype/i, medium: 'Cyanotype', category: 'photograph' },
  { pattern: /tintype/i, medium: 'Tintype', category: 'photograph' },
  { pattern: /gicl[eé]e/i, medium: 'Giclée print', category: 'print' },
  { pattern: /lino ?cut|linoleum/i, medium: 'Linocut', category: 'print' },
  { pattern: /wood ?cut|woodblock|mokuhanga/i, medium: 'Woodcut', category: 'print' },
  { pattern: /wood ?engraving/i, medium: 'Wood engraving', category: 'print' },
  { pattern: /etching|aquatint|drypoint|intaglio/i, medium: 'Etching', category: 'print' },
  { pattern: /lithograph|\blitho\b/i, medium: 'Lithograph', category: 'print' },
  { pattern: /screen ?print|silk ?screen|serigraph/i, medium: 'Screenprint', category: 'print' },
  { pattern: /risograph|\briso\b/i, medium: 'Risograph', category: 'print' },
  { pattern: /monotype|monoprint/i, medium: 'Monotype', category: 'print' },
  { pattern: /porcelain/i, medium: 'Porcelain', category: 'ceramic' },
  { pattern: /stoneware/i, medium: 'Stoneware', category: 'ceramic' },
  { pattern: /earthenware|terra ?cotta/i, medium: 'Earthenware', category: 'ceramic' },
  { pattern: /\braku\b/i, medium: 'Raku-fired clay', category: 'ceramic' },
  { pattern: /ceramic|\bclay\b|wheel[- ]thrown/i, medium: 'Ceramic', category: 'ceramic' },
  { pattern: /bronze/i, medium: 'Bronze', category: 'sculpture' },
  { pattern: /encaustic/i, medium: 'Encaustic', category: 'painting' },
  { pattern: /oil/i, medium: 'Oil', category: 'painting' },
  { pattern: /acrylic/i, medium: 'Acrylic', category: 'painting' },
  { pattern: /watercolou?r/i, medium: 'Watercolor', category: 'painting' },
  { pattern: /gouache/i, medium: 'Gouache', category: 'painting' },
  { pattern: /tempera/i, medium: 'Egg tempera', category: 'painting' },
  { pattern: /pastel/i, medium: 'Pastel', category: 'drawing' },
  { pattern: /charcoal/i, medium: 'Charcoal', category: 'drawing' },
  { pattern: /graphite|pencil/i, medium: 'Graphite', category: 'drawing' },
  { pattern: /\bink\b/i, medium: 'Ink', category: 'drawing' },
  { pattern: /collage/i, medium: 'Collage', category: 'mixed' },
  { pattern: /mixed media/i, medium: 'Mixed media', category: 'mixed' },
  { pattern: /embroidery|weaving|woven|quilt|textile/i, medium: 'Textile', category: 'textile' },
];

const SUPPORTS: [RegExp, string][] = [
  [/\bon (stretched )?canvas\b/i, 'on canvas'],
  [/\bon linen\b/i, 'on linen'],
  [/\bon (wood |birch |cradled )?panel\b/i, 'on panel'],
  [/\bon paper\b/i, 'on paper'],
  [/\bon (board|masonite)\b/i, 'on board'],
  [/\bon aluminum\b/i, 'on aluminum'],
];

function titleCase(s: string): string {
  const small = new Set([
    'a',
    'an',
    'and',
    'at',
    'by',
    'for',
    'in',
    'of',
    'on',
    'or',
    'the',
    'to',
    'with',
  ]);
  return s
    .split(' ')
    .map((w, i) => (i > 0 && small.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}

export function guessFromFileName(fileName: string, takenAt?: string | null): PhotoGuess {
  const base = fileName.replace(/\.[A-Za-z0-9]{2,5}$/, '');
  const fromCamera = CAMERA_NAME.test(base);
  // Camera names (IMG_2041) carry no meaning; only the photo date helps.
  let rest = fromCamera ? ' ' : ` ${base.replace(/[_]+/g, ' ')} `;

  const guess: PhotoGuess = {
    title: '',
    medium: null,
    category: 'painting',
    height: null,
    width: null,
    depth: null,
    unit: null,
    year: null,
    editionNo: null,
    editionSize: null,
    price: null,
  };

  // Price: "$1200" or "1200usd"
  const price = rest.match(/\$\s?(\d[\d,]*(?:\.\d{2})?)|\b(\d[\d,]*)\s?usd\b/i);
  if (price) {
    guess.price = Number((price[1] ?? price[2] ?? '').replace(/,/g, ''));
    rest = rest.replace(price[0], ' ');
  }

  // Dimensions: 24x36, 24 x 36 x 2 in, 30×40cm, 12"x16"
  const dims = rest.match(
    /(\d+(?:\.\d+)?)\s*(?:"|in)?\s*[x×X]\s*(\d+(?:\.\d+)?)(?:\s*(?:"|in)?\s*[x×X]\s*(\d+(?:\.\d+)?))?\s*(in(?:ch(?:es)?)?\b|"|cm\b|mm\b)?/,
  );
  if (dims) {
    let scale = 1;
    const unitRaw = (dims[4] ?? '').toLowerCase();
    if (unitRaw === 'cm') guess.unit = 'cm';
    else if (unitRaw === 'mm') {
      guess.unit = 'cm';
      scale = 0.1;
    } else guess.unit = 'in';
    const n = (v?: string) => (v ? Math.round(Number(v) * scale * 100) / 100 : null);
    guess.height = n(dims[1]);
    guess.width = n(dims[2]);
    guess.depth = n(dims[3]);
    rest = rest.replace(dims[0], ' ');
  }

  // Edition: "3-25", "3 of 25", "ed 3/25", "edition of 25"
  const ed = rest.match(/\b(?:ed(?:ition)?\.?\s*)?(\d{1,3})\s*(?:\/|of|-)\s*(\d{1,3})\b/i);
  if (ed && Number(ed[1]) <= Number(ed[2]) && Number(ed[2]) <= 500) {
    guess.editionNo = Number(ed[1]);
    guess.editionSize = Number(ed[2]);
    rest = rest.replace(ed[0], ' ');
  } else {
    const edOnly = rest.match(/\bedition of (\d{1,3})\b|\bed(?:ition)?\.?\s*(\d{1,3})\b/i);
    if (edOnly) {
      guess.editionSize = Number(edOnly[1] ?? edOnly[2]);
      rest = rest.replace(edOnly[0], ' ');
    }
  }

  // Year: a standalone 19xx / 20xx
  const year = rest.match(/(?:^|[\s(-])((?:19|20)\d{2})(?=$|[\s)-])/);
  if (year) {
    guess.year = Number(year[1]);
    rest = rest.replace(year[1]!, ' ');
  } else if (takenAt) {
    const y = Number(takenAt.slice(0, 4));
    if (y > 1900) guess.year = y;
  }

  // Medium and support
  for (const rule of MEDIUMS) {
    const m = rest.match(rule.pattern);
    if (m) {
      guess.medium = rule.medium;
      guess.category = rule.category;
      rest = rest.replace(m[0], ' ');
      break;
    }
  }
  for (const [pattern, text] of SUPPORTS) {
    const m = rest.match(pattern);
    if (m) {
      guess.medium = guess.medium ? `${guess.medium} ${text}` : text.replace(/^on /, '');
      rest = rest.replace(m[0], ' ');
      break;
    }
  }
  if (guess.editionSize && guess.category === 'painting' && !guess.medium) guess.category = 'print';

  // Whatever is left is the title.
  let title = rest
    .replace(/\s+-\s+|\s+—\s+|\s+–\s+/g, ' ')
    .replace(/[-]+/g, ' ')
    .replace(/\s*\b(final|edit|web|hi ?res|lo ?res|copy|v\d+)\b\s*/gi, ' ')
    .replace(/[()[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!title || fromCamera || /^\d+$/.test(title)) {
    title = 'Untitled';
  } else if (title === title.toLowerCase() || title === title.toUpperCase()) {
    title = titleCase(title.toLowerCase());
  }
  guess.title = title;
  return guess;
}
