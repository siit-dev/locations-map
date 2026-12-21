import { LocationData, MapBounds, SearchResult } from '../types/interfaces';
import { distance } from './locations-utils';

/**
 * Whether a position is inside the bounds. When `west` is greater than `east`, the bounds cross the 180° meridian.
 */
export const isInsideBounds = (
  { north, south, east, west }: MapBounds,
  { latitude, longitude }: Pick<LocationData, 'latitude' | 'longitude'>,
): boolean => {
  if (latitude < south || latitude > north) return false;
  return west <= east ? longitude >= west && longitude <= east : longitude >= west || longitude <= east;
};

/**
 * The radius, in kilometers, of the circle which covers the whole bounds: half of their diagonal.
 */
export const getBoundsRadius = ({ north, south, east, west }: MapBounds): number =>
  distance(south, west, north, east, 'K') / 2;

/**
 * The smallest bounds which contain all the positions. They are never smaller than `minimumSpan` degrees, because
 * fitting a map to a single point would zoom in to the maximum.
 */
export const getPositionsBounds = (
  positions: Pick<LocationData, 'latitude' | 'longitude'>[],
  minimumSpan: number = 0.05,
): MapBounds | null => {
  const located = positions.filter(({ latitude, longitude }) => isFinite(latitude) && isFinite(longitude));
  if (!located.length) return null;

  const latitudes = located.map(({ latitude }) => latitude);
  const longitudes = located.map(({ longitude }) => longitude);
  const [south, north] = widen(Math.min(...latitudes), Math.max(...latitudes), minimumSpan);
  const [west, east] = widen(Math.min(...longitudes), Math.max(...longitudes), minimumSpan);
  return { north, south, east, west };
};

const widen = (minimum: number, maximum: number, span: number): [number, number] => {
  const missing = Math.max(0, span - (maximum - minimum)) / 2;
  return [minimum - missing, maximum + missing];
};

const normalizeName = (name: unknown): string =>
  (name ?? '')
    .toString()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\s.,'’()-]+/g, ' ')
    .trim();

const countryIndexes: Record<string, Map<string, string>> = {};

/**
 * Index the countries by their ISO code and by their name in each language. All the entries of a country have the same
 * value: its name in the first language. Obsolete codes share the name of the current one ("UK" and "GB"), so they
 * lead to the same country.
 */
const getCountryIndex = (languages: string[]): Map<string, string> => {
  const cacheKey = languages.join();
  if (!countryIndexes[cacheKey]) {
    const index = new Map<string, string>();
    const names = languages.map(language => new Intl.DisplayNames([language], { type: 'region', fallback: 'none' }));
    const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
    letters.forEach(first =>
      letters.forEach(second => {
        const code = first + second;
        const translations = names.map(name => normalizeName(name.of(code))).filter(Boolean);
        [code.toLowerCase(), ...translations].forEach(key => {
          if (translations.length && !index.has(key)) index.set(key, translations[0]);
        });
      }),
    );
    countryIndexes[cacheKey] = index;
  }

  return countryIndexes[cacheKey];
};

/**
 * Whether a country written by hand ("Belgique", "belgium", "BE") is the country found by the search provider.
 * Returns `null` when the text is empty or isn't a known country name, so we can't tell.
 */
export const isSameCountry = (
  written: unknown,
  { code, name }: NonNullable<SearchResult['country']>,
  languages: string[],
): boolean | null => {
  const writtenName = normalizeName(written);
  if (!writtenName) return null;
  if (writtenName === normalizeName(name)) return true;

  const index = getCountryIndex(languages);
  const writtenCountry = index.get(writtenName);
  const country = index.get(code.toLowerCase());
  return writtenCountry && country ? writtenCountry === country : null;
};
