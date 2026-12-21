import { AutocompleteResult, SearchOptions, SearchProvider, SearchResult } from '../types/interfaces';
/// <reference types="google.maps" />

interface GoogleMapsGeocoderProviderOptions {
  region?: string | null;
}

const getCountry = ({ address_components }: google.maps.GeocoderResult): SearchResult['country'] => {
  const country = address_components?.find(component => component.types.includes('country'));
  return country && { code: country.short_name, name: country.long_name };
};

// Google also has lower administrative levels, but they are towns in some countries and areas in others.
const placeTypes: [NonNullable<SearchResult['placeType']>, string[]][] = [
  ['country', ['country']],
  ['city', ['locality', 'postal_town', 'postal_code', 'sublocality', 'neighborhood']],
  ['region', ['administrative_area_level_1', 'administrative_area_level_2']],
];

export const getGooglePlaceType = (types: string[]): SearchResult['placeType'] =>
  placeTypes.find(([, googleTypes]) => googleTypes.some(type => types?.includes(type)))?.[0];

export default class GoogleMapsGeocoderProvider implements SearchProvider {
  results: SearchResult[] = [];
  region: string | null = 'FR';

  constructor(options: GoogleMapsGeocoderProviderOptions = {}) {
    this.region = options.region || this.region;
  }

  _search = (term: string, { searchByArea }: SearchOptions = {}): Promise<SearchResult[]> => {
    return new Promise((resolve, reject) => {
      const geocoder = new google.maps.Geocoder();
      geocoder.geocode(
        {
          // Google can read the language as a country ("Belgique, fr"). The language of the results doesn't need it.
          address: searchByArea ? term : `${term}, ${document.documentElement.lang}`,
          region: this.region ? this.region : undefined,
        },
        (results, status) => {
          if (status == google.maps.GeocoderStatus.OK) {
            this.results =
              results?.map(item => {
                const location = item.geometry.location;
                return {
                  latitude: parseFloat(location.lat().toString()),
                  longitude: parseFloat(location.lng().toString()),
                  name: item.formatted_address,
                  originalInfo: item,
                  bounds: (item.geometry.bounds || item.geometry.viewport)?.toJSON(),
                  country: getCountry(item),
                  placeType: getGooglePlaceType(item.types),
                };
              }) || [];
            resolve(this.results);
          } else if (status == google.maps.GeocoderStatus.ZERO_RESULTS) {
            this.results = [];
            resolve(this.results);
          } else {
            this.results = [];
            reject({ results, status });
          }
        },
      );
    });
  };

  search = async (searchFor: string, options?: SearchOptions): Promise<SearchResult[]> => {
    return this._search(searchFor, options);
  };

  searchZip = (searchFor: string, options?: SearchOptions): Promise<SearchResult[]> => {
    return this._search(searchFor, options);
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
