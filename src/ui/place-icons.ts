import { Home, Landmark, MapPin, Store, Ticket, Warehouse } from 'lucide-react';
import type { LocationKind } from '../domain/types';

export const PLACE_ICON: Record<LocationKind, typeof MapPin> = {
  gallery: Landmark,
  shop: Store,
  show: Ticket,
  studio: Home,
  storage: Warehouse,
  other: MapPin,
};
