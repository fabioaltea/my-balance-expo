import type { Category, Movement } from '../types/models';
import { parseDateFromDDMMYYYY } from '../utils/dateUtils';
import { parseLocationValue } from '../utils/locationValue';

const LOCATION_HISTORY_DAYS = 90;
const PAYMENT_PREFIX = /^(?:(?:pos|pagamento|payment|acquisto|purchase|carta|card|con|with) )+/;
const GENERIC_MERCHANT_WORDS = new Set([
  'acquisto',
  'deposito',
  'pagamento',
  'payment',
  'prelievo',
  'ricarica',
  'spesa',
]);

export function normalizeDescription(value: string) {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function recentMovementExamples(movements: Movement[], date: Date) {
  const oldest = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() - LOCATION_HISTORY_DAYS,
  );
  const newest = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  return movements
    .flatMap((movement) => {
      if (!movement.description.trim()) return [];
      const movementDate = parseDateFromDDMMYYYY(movement.date);
      if (!movementDate || movementDate < oldest || movementDate > newest) return [];
      return [{ movement, time: movementDate.getTime() }];
    })
    .sort((a, b) => b.time - a.time)
    .map(({ movement }) => movement);
}

export function matchRecentLocation(description: string, recent: Movement[]) {
  const input = normalizeDescription(description);
  const merchant = input.replace(PAYMENT_PREFIX, '');
  if (input.length < 3) return { ambiguous: false };

  // A shorter merchant name can identify a saved description. A longer input may
  // name another branch, so it only matches after removing payment prefixes.
  const allowPrefix =
    merchant.length >= 5 && /\p{L}/u.test(merchant) && !GENERIC_MERCHANT_WORDS.has(merchant);

  let best: string | undefined;
  let address: string | undefined;
  let coordinates: string | undefined;
  for (const movement of recent) {
    if (!movement.location) continue;
    const candidate = normalizeDescription(movement.description).replace(PAYMENT_PREFIX, '');
    if (candidate !== merchant && !(allowPrefix && candidate.startsWith(`${merchant} `))) continue;

    const parsed = parseLocationValue(movement.location);
    if (!parsed.address) continue;
    const candidateAddress = normalizeDescription(parsed.address);
    const candidateCoordinates = parsed.hasCoordinates
      ? [parsed.latitude?.toFixed(4), parsed.longitude?.toFixed(4)].join(',')
      : undefined;

    if (
      (address && address !== candidateAddress) ||
      (coordinates && candidateCoordinates && coordinates !== candidateCoordinates)
    )
      return { ambiguous: true };

    address = candidateAddress;
    if (!best || (candidateCoordinates && !coordinates)) best = movement.location;
    coordinates ??= candidateCoordinates;
  }

  return { location: best, ambiguous: false };
}

export interface MovementDiscoveryRequest {
  description: string;
  type?: Movement['type'];
  categories: Category[];
  recent: Movement[];
  findLocation: boolean;
}

export interface MovementSuggestions {
  category?: string;
  location?: string;
}

export type MovementSuggestionProvider = (
  request: MovementDiscoveryRequest,
  signal: AbortSignal,
) => Promise<MovementSuggestions | null>;

/** Send a small set of relevant examples, favouring shared words and then recency. */
export function rankMovementExamples(description: string, recent: Movement[]) {
  const words = new Set(
    normalizeDescription(description)
      .split(' ')
      .filter((word) => word.length >= 3),
  );
  return recent
    .map((movement) => ({
      movement,
      overlap: [...new Set(normalizeDescription(movement.description).split(' '))].filter((word) =>
        words.has(word),
      ).length,
    }))
    .sort((a, b) => b.overlap - a.overlap)
    .map(({ movement }) => movement);
}
