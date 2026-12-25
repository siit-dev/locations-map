import { AutocompleteResult, SearchProvider, SearchResult } from '../types/interfaces';

export interface FranceGovSearchResult {
  type: string;
  geometry: {
    type: 'Point' | string;
    coordinates: [longitude: number, latitude: number];
  };
  properties: {
    label: string;
    score: number;
    type: string;
    city: string;
    context: string;
    postcode: string;
    depcode?: string;
    name: string;
    housenumber?: string;
    street?: string;
    municipality?: string;
  };
}

export interface FranceGovSearchProviderOptions {
  type?: string;
}

/**
 * Search for addresses in France with the public geocoding service of the Géoplateforme (IGN). It needs no key and
 * accepts 50 requests per second from each IP address.
 *
 * @see https://data.geopf.fr/geocodage/openapi
 */
export default class FranceGovSearchProvider implements SearchProvider {
  results: SearchResult[] = [];
  type: string | null = null;

  constructor(options: FranceGovSearchProviderOptions = {}) {
    this.type = options.type || this.type;
  }

  _callAPI = async (url: string): Promise<SearchResult[]> => {
    return fetch(url, {
      method: 'GET',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: { Accept: 'application/json' },
    })
      .then(response => (response.status === 200 ? response.json() : Promise.reject(response)))
      .then(data => {
        if (!data.features) {
          this.results = [];
          return [];
        }

        this.results = data.features
          .map((item: FranceGovSearchResult) => {
            if (!item.geometry.coordinates) {
              return null;
            }
            return {
              latitude: parseFloat(item.geometry.coordinates[1].toString()),
              longitude: parseFloat(item.geometry.coordinates[0].toString()),
              name: item.properties.label.toString(),
              originalInfo: item,
            };
          })
          .filter(Boolean) as SearchResult[];

        return this.results;
      })
      .catch(e => {
        this.results = [];
        throw e;
      });
  };

  protected searchAddresses = async (searchFor: string, type: string | null): Promise<SearchResult[]> => {
    // The service answers with an error to a text that is shorter than 3 characters or longer than 200, or that doesn't
    // start with a letter or a number. It only counts modern letters that have a capital and a small form, and not
    // emoji or many other signs, so everything else is left out before the text is measured.
    const query = searchFor
      // Before the normalization, which writes some signs as several characters, for example "™" and "…".
      .replace(/(?![\x20-\x7E])[\p{No}\p{S}]/gu, '')
      // Other punctuation still separates words.
      .replace(/(?![\x20-\x7E’])[\p{P}\p{Z}\p{Cc}]/gu, ' ')
      .normalize('NFKC')
      .replace(/\p{M}/gu, '')
      // Latin, Greek and Cyrillic.
      .replace(/[^\x20-\x7E’\u00C0-\u052F\u1E00-\u1FFF]|[^\x20-\x7E’\p{Changes_When_Casemapped}]/gu, '')
      .replace(/^[^\d\p{Changes_When_Casemapped}]+/u, '')
      // It writes some letters as two, for example "œ", and then counts both.
      .slice(0, 190)
      .trim();
    if (query.length < 3) {
      this.results = [];
      return [];
    }

    const parameters = new URLSearchParams({ q: query, index: 'address', limit: '10', ...(type && { type }) });
    return this._callAPI(`https://data.geopf.fr/geocodage/search?${parameters}`);
  };

  search = async (searchFor: string): Promise<SearchResult[]> => {
    return this.searchAddresses(searchFor, this.type);
  };

  /**
   * Search for the towns of a postcode. Without the type, the service also returns its streets.
   */
  searchZip = (searchFor: string): Promise<SearchResult[]> => {
    return this.searchAddresses(searchFor, 'municipality');
  };

  getAutocompleteData = (results = this.results): AutocompleteResult[] => {
    return results.map(result => {
      return {
        title: result.name,
        result,
      };
    });
  };
}
