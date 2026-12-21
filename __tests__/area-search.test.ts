jest.mock('../src/map-providers/Leaflet/leaflet.vendor.css', () => ({}));
jest.mock('leaflet/dist/images/marker-icon.png', () => 'marker-icon');
jest.mock('leaflet/dist/images/marker-icon-2x.png', () => 'marker-icon-2x');
jest.mock('leaflet/dist/images/marker-shadow.png', () => 'marker-shadow');

import LocationsMap from '../src/LocationsMap';
import { getPositionsBounds, isInsideBounds, isSameCountry } from '../src/utils/area-utils';

const flushPromises = () => new Promise<void>(resolve => setTimeout(resolve, 0));

const BELGIUM = {
  name: 'Belgique',
  latitude: 50.64,
  longitude: 4.67,
  bounds: { south: 49.5, north: 51.55, west: 2.39, east: 6.41 },
  country: { code: 'BE', name: 'Belgique' },
  isCountry: true,
};
const MONACO = {
  name: 'Monaco',
  latitude: 43.74,
  longitude: 7.42,
  bounds: { south: 43.72, north: 43.75, west: 7.41, east: 7.44 },
  country: { code: 'MC', name: 'Monaco' },
  isCountry: true,
};
const NORD = {
  name: 'Nord, France',
  latitude: 50.45,
  longitude: 3.2,
  bounds: { south: 49.97, north: 51.09, west: 2.06, east: 4.23 },
  country: { code: 'FR', name: 'France' },
};
const LILLE = {
  name: 'Lille, France',
  latitude: 50.63,
  longitude: 3.06,
  bounds: { south: 50.6, north: 50.66, west: 2.97, east: 3.13 },
  country: { code: 'FR', name: 'France' },
};

const LOCATIONS = [
  { id: 'lille', latitude: 50.63, longitude: 3.06, country: 'France' }, // inside the bounds of Belgium
  { id: 'nice', latitude: 43.7, longitude: 7.27, country: 'France' },
  { id: 'reunion', latitude: -20.88, longitude: 55.45, country: 'France' },
  { id: 'arlon', latitude: 49.68, longitude: 5.82, country: 'Belgium' },
  { id: 'gand', latitude: 51.05, longitude: 3.72, country: 'BELGIQUE' },
  { id: 'liege', latitude: 50.63, longitude: 5.57, country: '' },
];

const createMap = async (result: any, settings: Record<string, any> = {}, locations: any[] = LOCATIONS) => {
  document.documentElement.lang = 'fr';
  const container = document.createElement('locations-map-container');
  container.innerHTML = `
    <form data-location-search><input type="search" value="${result?.name || ''}" /></form>
    <button data-geolocate-trigger></button>
    <locations-map-list></locations-map-list>
    <locations-map-target></locations-map-target>
    <template class="template-location">{{ distance }}</template>
    <template class="template-popup-location">{{ id }}</template>
  `;
  document.body.append(container);

  const mapProvider = Object.fromEntries(
    [
      'setParent addMapMarkers addMarkerHoverCallback addMarkerClickCallback filterMarkers highlightMapMarker',
      'unhighlightMarkers panTo setZoom zoomToContent fitBounds displayMarkerTooltip closeMarkerTooltip initializeMap',
    ]
      .join(' ')
      .split(' ')
      .map(name => [name, jest.fn()]),
  ) as any;
  const results = result ? [result] : [];
  const map = new LocationsMap(container, {
    displaySearch: true,
    geolocateOnStart: false,
    latitude: 46.2,
    longitude: 2.2,
    zoom: 5,
    locations,
    mapProvider,
    searchProvider: {
      search: jest.fn().mockResolvedValue(results),
      searchZip: jest.fn().mockResolvedValue(results),
      getAutocompleteData: () => results.map(item => ({ title: item.name, result: item })),
    },
    filterByDistance: { maxDistance: 60 },
    filterAutocompleteResults: { maxDistance: 60 },
    searchByArea: true,
    ...settings,
  });
  await flushPromises();
  return { container, map, mapProvider, ids: () => map.filteredLocations.map(({ id }) => id).sort() };
};

afterEach(() => {
  document.body.innerHTML = '';
  jest.restoreAllMocks();
});

it('finds the locations of a country, and not the ones of its neighbors inside its bounds', async () => {
  const { map, mapProvider, ids } = await createMap(BELGIUM);

  await map.doSearch();

  expect(map.getSearchProvider()?.searchByArea).toBe(true);
  expect(ids()).toEqual(['arlon', 'gand', 'liege']);
  expect(mapProvider.panTo).not.toHaveBeenCalled();
  expect(mapProvider.fitBounds).toHaveBeenCalledTimes(1);
  expect(mapProvider.fitBounds).toHaveBeenCalledWith({ north: 51.05, south: 49.68, west: 3.72, east: 5.82 });
});

it('keeps searching around the center of the country by default', async () => {
  const { map, mapProvider, ids } = await createMap(BELGIUM, {
    searchByArea: false,
    filterAutocompleteResults: false,
  });

  await map.doSearch();

  expect(map.getSearchProvider()?.searchByArea).toBeUndefined();
  expect(ids()).toEqual([]);
  expect(mapProvider.fitBounds).not.toHaveBeenCalled();
  expect(mapProvider.panTo).toHaveBeenLastCalledWith({ latitude: 50.64, longitude: 4.67 }, 10);
});

it('finds the locations inside a region, without the ones across the border', async () => {
  const { map, ids } = await createMap(NORD);

  await map.doSearch();

  expect(ids()).toEqual(['lille']); // Ghent is inside the bounds too
});

it('searches a city by distance and shows the city with the results', async () => {
  const { map, mapProvider, ids } = await createMap({ ...LILLE, latitude: 50.7, longitude: 3.2 });

  await map.doSearch();

  expect(ids()).toEqual(['gand', 'lille']);
  expect(mapProvider.fitBounds).toHaveBeenCalledWith({ north: 51.05, south: 50.63, west: 3.06, east: 3.72 });
});

it('finds the locations near a small country which has none', async () => {
  const { map, ids } = await createMap(MONACO);

  await map.doSearch();

  expect(ids()).toEqual(['nice']);
});

it('finds only the locations of a small country which has some', async () => {
  const { map, ids } = await createMap(MONACO, {}, [
    ...LOCATIONS,
    { id: 'monaco', latitude: 43.735, longitude: 7.42, country: 'Monaco' },
  ]);

  await map.doSearch();

  expect(ids()).toEqual(['monaco']);
});

it('shows a country without locations on the map, with no results', async () => {
  const spain = {
    name: 'Espagne',
    latitude: 40.5,
    longitude: -3.7,
    bounds: { south: 36, north: 43.8, west: -9.3, east: 3.3 },
    country: { code: 'ES', name: 'Espagne' },
    isCountry: true,
  };
  const { map, mapProvider, ids } = await createMap(spain, { filterAutocompleteResults: false });

  await map.doSearch();

  expect(ids()).toEqual([]);
  expect(mapProvider.fitBounds).toHaveBeenCalledWith(spain.bounds);
});

it('leaves the far away territories of a country out of the map, but not out of the results', async () => {
  const france = {
    name: 'France',
    latitude: 46.6,
    longitude: 1.9,
    bounds: { south: 41.3, north: 51.1, west: -5.2, east: 9.6 },
    country: { code: 'FR', name: 'France' },
    isCountry: true,
  };
  const located = LOCATIONS.filter(({ country }) => country);
  const { map, mapProvider, ids } = await createMap(france, {}, located);

  await map.doSearch();

  expect(ids()).toEqual(['lille', 'nice', 'reunion']);
  expect(mapProvider.fitBounds).toHaveBeenCalledWith({ north: 50.63, south: 43.7, west: 3.06, east: 7.27 });
});

it('hides the distance to the center of an area', async () => {
  const { container, map } = await createMap(LILLE);
  await map.doSearch();
  expect(container.querySelector('.location-wrapper')?.textContent?.trim()).toBe('0');

  (map as any).updateFromSearch(BELGIUM);

  const cards = [...container.querySelectorAll('.location-wrapper')];
  expect(cards).toHaveLength(3);
  expect(cards.map(card => card.textContent?.trim())).toEqual(['', '', '']);
});

it('shows all the locations and the initial map again when the search is cleared', async () => {
  const { container, map, mapProvider, ids } = await createMap(BELGIUM);
  await map.doSearch();

  container.querySelector('input')!.value = ' ';
  await map.doSearch();

  expect(ids()).toHaveLength(LOCATIONS.length);
  expect(mapProvider.panTo).toHaveBeenCalledWith({ latitude: 46.2, longitude: 2.2 }, 5);
});

it('closes the selected location when the results change', async () => {
  const { map, mapProvider } = await createMap(BELGIUM);
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: { getCurrentPosition: (success: any) => success({ coords: { latitude: 43.6, longitude: 7.1 } }) },
  });

  for (const update of [() => map.doSearch(), () => map.geolocate(), () => map.clearUserAddress()]) {
    map.openLocation({ id: 'gand' });
    expect(map.selectedMarker).not.toBeNull();
    mapProvider.closeMarkerTooltip.mockClear();
    await update();
    expect(map.selectedMarker).toBeNull();
    expect(mapProvider.closeMarkerTooltip).toHaveBeenCalled();
  }
});

it('replaces an area search with the position of the client', async () => {
  const { map, mapProvider, ids } = await createMap(BELGIUM);
  await map.doSearch();
  const coords = { latitude: 43.6, longitude: 7.1 };
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: { getCurrentPosition: (success: any) => success({ coords }) },
  });

  await map.geolocate();

  expect(ids()).toEqual(['nice']);
  expect(mapProvider.fitBounds).toHaveBeenLastCalledWith(
    expect.objectContaining({ south: 43.6, west: 7.1, east: 7.27 }),
  );
});

it('pans to the place with map providers which cannot fit bounds', async () => {
  const { map, mapProvider } = await createMap(BELGIUM);
  delete mapProvider.fitBounds;

  await map.doSearch();

  expect(mapProvider.panTo).toHaveBeenCalledWith(expect.objectContaining({ latitude: 50.64, longitude: 4.67 }), 10);
});

describe('isSameCountry', () => {
  const languages = ['fr', 'en'];

  it.each([
    ['États-Unis', 'US', true],
    ['etats unis', 'US', true],
    ['Netherlands', 'NL', true],
    ['be', 'BE', true],
    ['UK', 'GB', true],
    ['France', 'BE', false],
    ['Hollande', 'NL', null],
    [null, 'NL', null],
  ])('compares %s with %s', (written, code, expected) => {
    expect(isSameCountry(written, { code }, languages)).toBe(expected);
  });

  it("accepts the provider's own name", () => {
    expect(isSameCountry('Hollande', { code: 'NL', name: 'Hollande' }, languages)).toBe(true);
  });
});

it('handles bounds across the 180° meridian', () => {
  const fiji = { south: -21, north: -12, west: 176, east: -178 };
  expect(isInsideBounds(fiji, { latitude: -18, longitude: 178 })).toBe(true);
  expect(isInsideBounds(fiji, { latitude: -18, longitude: -179 })).toBe(true);
  expect(isInsideBounds(fiji, { latitude: -18, longitude: 0 })).toBe(false);
});

it('ignores positions without coordinates and never returns bounds of a single point', () => {
  const bounds = getPositionsBounds([
    { latitude: 45, longitude: 5 },
    { latitude: NaN, longitude: NaN },
  ])!;
  expect(bounds.north - bounds.south).toBeCloseTo(0.05);
  expect(bounds.east - bounds.west).toBeCloseTo(0.05);
  expect(getPositionsBounds([{ latitude: NaN, longitude: NaN }])).toBeNull();
});
