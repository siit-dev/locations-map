import { AutocompleteResult, SearchOptions, SearchProvider, SearchResult } from '../types/interfaces';

interface NominatimResult {
  lat: number;
  lon: number;
  display_name: string;
  addresstype?: string;
  /** south, north, west, east */
  boundingbox?: string[];
  /** Only with `addressdetails=1` */
  address?: { country?: string; country_code?: string };
}

// The other types, such as "municipality", are towns in some countries and areas in others.
const placeTypes: Record<string, SearchResult['placeType']> = {
  country: 'country',
  state: 'region',
  region: 'region',
  province: 'region',
  state_district: 'region',
  county: 'region',
  city: 'city',
  town: 'city',
  village: 'city',
  hamlet: 'city',
  borough: 'city',
  city_district: 'city',
  suburb: 'city',
  quarter: 'city',
  neighbourhood: 'city',
  postcode: 'city',
};

const getBounds = ({ boundingbox }: NominatimResult): SearchResult['bounds'] => {
  if (!boundingbox) return undefined;
  const [south, north, west, east] = boundingbox.map(parseFloat);
  return { north, south, east, west };
};

export default class NominatimProvider implements SearchProvider {
  results: SearchResult[] = [];

  _callAPI = async (url: string): Promise<SearchResult[]> => {
    return fetch(window.location.protocol + url, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
      },
    })
      .then(response => (response.status === 200 ? response.json() : Promise.reject(response)))
      .then(data => {
        if (!data[0]) {
          this.results = [];
          return [];
        }

        this.results = data.map((item: NominatimResult) => {
          return {
            latitude: parseFloat(item.lat.toString()),
            longitude: parseFloat(item.lon.toString()),
            name: item.display_name.toString(),
            originalInfo: item,
            bounds: getBounds(item),
            country: item.address?.country_code
              ? { code: item.address.country_code, name: item.address.country }
              : undefined,
            placeType: placeTypes[item.addresstype || ''],
          };
        });

        return this.results;
      })
      .catch(e => {
        this.results = [];
        throw e;
      });
  };

  /**
   * Search for any place, instead of only for cities or postcodes, and get its country.
   */
  protected searchAnyPlace = (searchFor: string): Promise<SearchResult[]> => {
    const parameters = new URLSearchParams({
      format: 'json',
      addressdetails: '1',
      'accept-language': document.documentElement.lang,
      q: searchFor,
    });
    return this._callAPI(`//nominatim.openstreetmap.org/search?${parameters}`);
  };

  search = async (searchFor: string, { searchByArea }: SearchOptions = {}): Promise<SearchResult[]> => {
    if (searchByArea) return this.searchAnyPlace(searchFor);

    const url = `//nominatim.openstreetmap.org/search?format=json&city=${searchFor}`;
    return this._callAPI(url);
  };

  searchZip = (searchFor: string, { searchByArea }: SearchOptions = {}): Promise<SearchResult[]> => {
    if (searchByArea) return this.searchAnyPlace(searchFor);

    const url = `//nominatim.openstreetmap.org/search?format=json&postalcode=${searchFor}`;
    return this._callAPI(url);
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
