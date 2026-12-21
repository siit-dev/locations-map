import GoogleMapsGeocoderProvider from '../src/search-providers/GoogleMapsGeocoderProvider';
import NominatimProvider from '../src/search-providers/NominatimProvider';

beforeEach(() => {
  document.documentElement.lang = 'fr';
});

it('gets the area and the country from Google, without adding the language to the address', async () => {
  const bounds = { south: 49.5, north: 51.5, west: 2.5, east: 6.4 };
  const geocode = jest.fn((_request, callback) =>
    callback(
      [
        {
          formatted_address: 'Belgique',
          types: ['country', 'political'],
          address_components: [{ short_name: 'BE', long_name: 'Belgique', types: ['country', 'political'] }],
          geometry: { location: { lat: () => 50.5, lng: () => 4.47 }, viewport: { toJSON: () => bounds } },
        },
      ],
      'OK',
    ),
  );
  (globalThis as any).google = {
    maps: { Geocoder: jest.fn(() => ({ geocode })), GeocoderStatus: { OK: 'OK', ZERO_RESULTS: 'ZERO_RESULTS' } },
  };

  const provider = new GoogleMapsGeocoderProvider();
  provider.searchByArea = true;
  const [result] = await provider.search('Belgique');

  expect(geocode).toHaveBeenCalledWith({ address: 'Belgique', region: 'FR' }, expect.any(Function));
  expect(result).toMatchObject({ bounds, country: { code: 'BE', name: 'Belgique' }, isCountry: true });
});

describe('NominatimProvider', () => {
  const setResponse = (data: unknown) =>
    ((globalThis as any).fetch = jest.fn().mockResolvedValue({ status: 200, json: () => Promise.resolve(data) }));

  it('searches any place when searching by area', async () => {
    const fetch = setResponse([
      {
        lat: '50.64',
        lon: '4.66',
        display_name: 'Belgique',
        addresstype: 'country',
        boundingbox: ['49.49', '51.55', '2.38', '6.40'],
        address: { country: 'Belgique', country_code: 'be' },
      },
    ]);
    const provider = new NominatimProvider();
    provider.searchByArea = true;

    const [result] = await provider.search('Belgique & co');
    await provider.searchZip('75001');

    const [url, zipUrl] = fetch.mock.calls.map(([url]: [string]) => new URL(url));
    expect(url.searchParams.get('q')).toBe('Belgique & co');
    expect(url.searchParams.get('accept-language')).toBe('fr');
    expect(zipUrl.searchParams.get('q')).toBe('75001');
    expect(result).toMatchObject({
      bounds: { south: 49.49, north: 51.55, west: 2.38, east: 6.4 },
      country: { code: 'be', name: 'Belgique' },
      isCountry: true,
    });
  });

  it('keeps searching for cities and postcodes by default', async () => {
    const fetch = setResponse([]);
    const provider = new NominatimProvider();

    await provider.search('Paris');
    await provider.searchZip('75001');

    expect(fetch.mock.calls.map(([url]: [string]) => url)).toEqual([
      'http://nominatim.openstreetmap.org/search?format=json&city=Paris',
      'http://nominatim.openstreetmap.org/search?format=json&postalcode=75001',
    ]);
  });
});
