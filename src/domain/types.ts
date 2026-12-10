export type Category =
  | 'painting'
  | 'drawing'
  | 'print'
  | 'photograph'
  | 'ceramic'
  | 'sculpture'
  | 'textile'
  | 'mixed'
  | 'other';

export const CATEGORIES: { value: Category; label: string }[] = [
  { value: 'painting', label: 'Painting' },
  { value: 'drawing', label: 'Drawing' },
  { value: 'print', label: 'Print' },
  { value: 'photograph', label: 'Photograph' },
  { value: 'ceramic', label: 'Ceramic' },
  { value: 'sculpture', label: 'Sculpture' },
  { value: 'textile', label: 'Textile' },
  { value: 'mixed', label: 'Mixed media' },
  { value: 'other', label: 'Other' },
];

export type Unit = 'in' | 'cm';

export type ItemStatus = 'available' | 'consigned' | 'reserved' | 'sold' | 'gifted' | 'lost';

export const ITEM_STATUS_LABEL: Record<ItemStatus, string> = {
  available: 'Available',
  consigned: 'On consignment',
  reserved: 'Reserved',
  sold: 'Sold',
  gifted: 'Gifted',
  lost: 'Lost / damaged',
};

export type LocationKind = 'studio' | 'storage' | 'gallery' | 'shop' | 'show' | 'other';

export const LOCATION_KINDS: { value: LocationKind; label: string }[] = [
  { value: 'gallery', label: 'Gallery' },
  { value: 'shop', label: 'Shop' },
  { value: 'show', label: 'Juried show / fair' },
  { value: 'studio', label: 'Studio' },
  { value: 'storage', label: 'Storage' },
  { value: 'other', label: 'Other' },
];

export interface Work {
  id: string;
  inventoryNo: string;
  title: string;
  category: Category;
  medium: string | null;
  height: number | null;
  width: number | null;
  depth: number | null;
  unit: Unit;
  year: number | null;
  editionSize: number | null;
  apCount: number;
  price: number | null;
  framed: number;
  description: string | null;
  notes: string | null;
  imageOriginal: string | null;
  imageDisplay: string | null;
  imageThumb: string | null;
  imageWidth: number | null;
  imageHeight: number | null;
  palette: string | null;
  photoTakenAt: string | null;
  camera: string | null;
  sourceFile: string | null;
  needsReview: number;
  archived: number;
  createdAt: string;
  updatedAt: string;
}

/** A work plus the roll-up of its physical items, for lists and cards. */
export interface WorkSummary extends Work {
  itemCount: number;
  availableCount: number;
  consignedCount: number;
  soldCount: number;
  /** For unique works: where the one item is. */
  locationId: string | null;
  locationName: string | null;
  status: ItemStatus;
}

export interface Item {
  id: string;
  workId: string;
  editionNo: number | null;
  isAp: number;
  status: ItemStatus;
  locationId: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ItemView extends Item {
  locationName: string | null;
  label: string;
  consignmentId: string | null;
  consignmentNumber: string | null;
  saleId: string | null;
}

export interface Location {
  id: string;
  name: string;
  kind: LocationKind;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  region: string | null;
  country: string;
  commissionPct: number | null;
  paymentDays: number | null;
  notes: string | null;
  isHome: number;
  archived: number;
  createdAt: string;
  updatedAt: string;
}

export interface Consignment {
  id: string;
  number: string;
  locationId: string;
  dateOut: string;
  termEnd: string | null;
  commissionPct: number;
  paymentDays: number;
  region: string | null;
  status: 'open' | 'closed';
  signedAt: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ConsignmentLine {
  id: string;
  consignmentId: string;
  itemId: string;
  retailPrice: number | null;
  returnedAt: string | null;
  saleId: string | null;
  workId: string;
  editionNo: number | null;
  isAp: number;
  itemStatus: ItemStatus;
  title: string;
  inventoryNo: string;
  medium: string | null;
  height: number | null;
  width: number | null;
  depth: number | null;
  unit: Unit;
  year: number | null;
  editionSize: number | null;
  apCount: number;
  imageThumb: string | null;
  framed: number;
}

export interface Sale {
  id: string;
  number: string;
  itemId: string;
  locationId: string | null;
  consignmentId: string | null;
  saleDate: string;
  salePrice: number;
  commissionPct: number;
  netAmount: number;
  dueDate: string | null;
  paidAmount: number;
  paidAt: string | null;
  buyerName: string | null;
  buyerEmail: string | null;
  buyerAddress: string | null;
  lastReminderAt: string | null;
  reminderCount: number;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SaleView extends Sale {
  workId: string;
  title: string;
  inventoryNo: string;
  editionNo: number | null;
  isAp: number;
  editionSize: number | null;
  apCount: number;
  imageThumb: string | null;
  locationName: string | null;
  locationEmail: string | null;
  locationContact: string | null;
  consignmentNumber: string | null;
  locationRegion: string | null;
  consignmentRegion: string | null;
}

export type EventKind =
  | 'created'
  | 'priced'
  | 'consigned'
  | 'returned'
  | 'sold'
  | 'paid'
  | 'moved'
  | 'exhibited'
  | 'note';

export interface WorkEvent {
  id: string;
  workId: string;
  itemId: string | null;
  kind: EventKind;
  date: string;
  locationId: string | null;
  refId: string | null;
  title: string;
  detail: string | null;
  createdAt: string;
  locationName?: string | null;
}

export type DocumentKind = 'agreement' | 'receipt' | 'certificate' | 'provenance' | 'export';

export interface DocRecord {
  id: string;
  kind: DocumentKind;
  title: string;
  path: string;
  workId: string | null;
  itemId: string | null;
  consignmentId: string | null;
  saleId: string | null;
  createdAt: string;
}

export interface PricePoint {
  id: string;
  workId: string;
  price: number;
  effectiveAt: string;
  note: string | null;
}
