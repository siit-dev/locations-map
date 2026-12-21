jest.mock('../src/map-providers/Leaflet/leaflet.vendor.css', () => ({}));
jest.mock('leaflet/dist/images/marker-icon.png', () => 'marker-icon');
jest.mock('leaflet/dist/images/marker-icon-2x.png', () => 'marker-icon-2x');
jest.mock('leaflet/dist/images/marker-shadow.png', () => 'marker-shadow');

import { AdvancedPagination, LocationsMap, Pagination } from '../src';

const flushPromises = () => new Promise<void>(resolve => setTimeout(resolve, 0));
const scrollIntoView = jest.fn();

const createMap = async (settings: Record<string, any> = {}) => {
  document.body.innerHTML = `
    <locations-map-container>
      <button data-geolocate-trigger></button>
      <locations-map-list></locations-map-list>
      <locations-map-target></locations-map-target>
      <template class="template-location"><span class="name">{{ name }}</span></template>
      <template class="template-popup-location">{{ name }}</template>
    </locations-map-container>
  `;
  const container = document.querySelector<HTMLElement>('locations-map-container')!;
  let clickMarker: (marker: any) => void = () => undefined;
  const mapProvider = Object.fromEntries(
    [
      'setParent addMapMarkers addMarkerHoverCallback filterMarkers highlightMapMarker unhighlightMarkers panTo',
      'setZoom zoomToContent fitBounds displayMarkerTooltip closeMarkerTooltip initializeMap',
    ]
      .join(' ')
      .split(' ')
      .map(name => [name, jest.fn()]),
  ) as any;
  mapProvider.addMarkerClickCallback = (callback: any) => (clickMarker = callback);

  const map = new LocationsMap(container, {
    geolocateOnStart: false,
    latitude: 0,
    longitude: 0,
    locations: Array.from({ length: 25 }, (_, i) => ({
      id: `gid://${i}`,
      name: `Store ${i}`,
      latitude: i,
      longitude: 0,
    })),
    mapProvider,
    revealOnMarkerClick: true,
    ...settings,
  });
  await flushPromises();
  const focused = () => [...container.querySelectorAll<HTMLElement>('.in-focus')].map(item => item.dataset.property);
  return { container, map, mapProvider, focused, click: (i: number) => clickMarker(map.mapMarkers[i]) };
};

beforeEach(() => {
  scrollIntoView.mockClear();
  Element.prototype.scrollIntoView = scrollIntoView;
});

describe.each([
  ['AdvancedPagination, numbered', () => new AdvancedPagination({ itemsPerPage: 10 })],
  ['AdvancedPagination, infinite', () => new AdvancedPagination({ itemsPerPage: 10, mode: 'infinite' })],
  ['Pagination', () => new Pagination({ page: 10, pagination: { item: "<li><a class='page'></a></li>" } })],
  ['no pagination', () => null],
])('revealOnMarkerClick with %s', (_name, makePagination) => {
  it('shows, highlights and scrolls to a card on another page', async () => {
    const { click, focused } = await createMap({ paginationProvider: makePagination() });

    click(22);

    expect(focused()).toEqual(['gid://22']);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.contexts[0].dataset.property).toBe('gid://22');
  });

  it('highlights only the last selected card, also on the pages already seen', async () => {
    const { click, focused } = await createMap({ paginationProvider: makePagination() });

    click(3);
    click(22);
    expect(focused()).toEqual(['gid://22']);
    click(4);
    expect(focused()).toEqual(['gid://4']);
  });

  it('keeps the card in the list while more locations are loaded', async () => {
    const { click, container, map, focused } = await createMap({ paginationProvider: makePagination() });
    // The next locations come before the others in the list.
    const load = (count: number) =>
      map.updateLocations(locations => [
        ...locations,
        ...Array.from({ length: count }, (_, i) => ({
          id: `new://${locations.length + i}`,
          name: 'New',
          latitude: 0,
          longitude: 0.001 * (locations.length + i),
        })),
      ]);
    click(12);

    load(10);
    map.updateContent();

    expect(focused()).toEqual(['gid://12']);
    expect(container.querySelectorAll('.location-wrapper').length).toBeLessThanOrEqual(35);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);

    // Other filters or another position start again from the first locations.
    map.setMapPosition({ coords: { latitude: 0, longitude: 0 } });
    if (makePagination()) expect(focused()).toEqual([]);
  });
});

it('does not turn the page again after the client has left it', async () => {
  const { click, container, map } = await createMap({
    paginationProvider: new AdvancedPagination({ itemsPerPage: 10, scrollToTopOnPageChange: true }),
  });
  const page = () => container.querySelector('[aria-current]')?.textContent;
  click(22);
  expect(page()).toBe('3');
  expect(scrollIntoView).toHaveBeenCalledTimes(1); // to the card, and not to the top of the list
  map.updateContent();
  expect(page()).toBe('3');

  container.querySelector<HTMLElement>('[data-page="1"]')!.click();
  map.updateContent();
  expect(page()).toBe('1');
});

it('does not turn the page or scroll by default, nor when the content is updated', async () => {
  const { click, container, map } = await createMap({
    paginationProvider: new AdvancedPagination({ itemsPerPage: 10 }),
    revealOnMarkerClick: false,
  });
  click(22);
  map.updateContent();
  expect(scrollIntoView).not.toHaveBeenCalled();
  expect(container.querySelector('[aria-current]')?.textContent).toBe('1');

  map.openLocation({ id: 'gid://22' });
  expect(scrollIntoView).not.toHaveBeenCalled();
});

it('keeps the selected location when the markers are replaced', async () => {
  const { container, map, mapProvider, focused } = await createMap();
  map.openLocation({ id: 'gid://3' });
  mapProvider.addMapMarkers = () => container.dispatchEvent(new CustomEvent('closedPopup.locationsMap'));
  mapProvider.displayMarkerTooltip.mockClear();

  (map as any).createMapMarkers();
  map.updateContent();

  expect(map.selectedMarker?.location?.id).toBe('gid://3');
  expect(focused()).toEqual(['gid://3']);
  expect(mapProvider.displayMarkerTooltip).toHaveBeenCalledTimes(1);
  expect(mapProvider.displayMarkerTooltip).toHaveBeenCalledWith(map.mapMarkers[3], expect.stringContaining('Store 3'));

  map.closePopups();
  (map as any).createMapMarkers();
  map.updateContent();
  expect(map.selectedMarker).toBeNull();
});

it('lets the page scroll by itself', async () => {
  const { click, container, focused } = await createMap();
  container.addEventListener('revealLocation.locationsMap', event => event.preventDefault());

  click(5);

  expect(focused()).toEqual(['gid://5']);
  expect(scrollIntoView).not.toHaveBeenCalled();
});

it('does not reveal a location out of the results', async () => {
  const { map } = await createMap();
  expect(map.revealLocation({ id: 'unknown' })).toBeNull();
});

it('names the page buttons and keeps the keyboard focus on them', async () => {
  const { container } = await createMap({
    paginationProvider: new AdvancedPagination({
      itemsPerPage: 10,
      linkTag: 'button',
      pageLabel: 'Aller à la page [page]',
      nextPageLabel: 'Page suivante',
      nextItemClass: 'page-item--next',
    }),
  });
  const next = () => container.querySelector<HTMLElement>('[aria-label="Page suivante"]')!;
  expect(next().parentElement?.className).toBe('page-item page-item--next');
  expect(container.querySelector('[data-page="3"]')?.getAttribute('aria-label')).toBe('Aller à la page 3');

  next().focus();
  next().click();
  expect(document.activeElement).toBe(next());

  next().click(); // last page
  expect(document.activeElement?.textContent).toBe('3');
  expect(next().hasAttribute('disabled')).toBe(true);
  expect(next().getAttribute('aria-disabled')).toBe('true');
});

it.each([
  ['a page size of zero', { itemsPerPage: 0 }, true],
  ['no list yet', { itemsPerPage: 10 }, false],
])('does not load more locations endlessly with %s', async (_name, settings, hasList) => {
  const pagination = new AdvancedPagination({ mode: 'infinite', ...settings });
  await createMap({ paginationProvider: pagination });
  if (!hasList) pagination.target = null;
  const { loadMore } = pagination;
  let calls = 0;
  pagination.loadMore = () => {
    if (++calls > 100) throw new Error('Endless loop');
    return loadMore();
  };

  expect(() => pagination.goToItem(22)).not.toThrow();
});

describe('failed geolocation', () => {
  const setGeolocation = (value: unknown) =>
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value });
  const denied = { code: 1, message: 'User denied Geolocation' };

  beforeEach(() => {
    window.alert = jest.fn();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('alerts the message of the browser by default', async () => {
    setGeolocation({ getCurrentPosition: (_success: any, failure: any) => failure(denied) });
    const { map } = await createMap();

    await expect(map.geolocate()).rejects.toBe(denied);

    expect(window.alert).toHaveBeenCalledWith('User denied Geolocation');
  });

  it('lets the page display its own message', async () => {
    const getCurrentPosition = jest.fn((_success: any, failure: any) => failure(denied));
    setGeolocation({ getCurrentPosition });
    const { container } = await createMap({ geolocationOptions: { timeout: 10000 } });
    const onFailed = jest.fn(event => event.preventDefault());
    container.addEventListener('geolocationFailed.locationsMap', onFailed);

    container.querySelector('button')!.click();
    await flushPromises();

    expect(getCurrentPosition).toHaveBeenCalledWith(expect.anything(), expect.anything(), { timeout: 10000 });
    expect(onFailed.mock.calls[0][0].detail).toMatchObject({ error: denied, message: denied.message });
    expect(window.alert).not.toHaveBeenCalled();
  });

  it('reports the automatic request too, without an alert, unless the client has searched', async () => {
    jest.useFakeTimers();
    setGeolocation({ getCurrentPosition: (_success: any, failure: any) => failure(denied) });
    const failWithAddress = async (hasClientAddress: boolean) => {
      const creating = createMap({ geolocateOnStart: true });
      await jest.advanceTimersByTimeAsync(0);
      const { container, map } = await creating;
      map.hasClientAddress = hasClientAddress;
      const onFailed = jest.fn();
      container.addEventListener('geolocationFailed.locationsMap', onFailed);
      await jest.advanceTimersByTimeAsync(2500);
      return onFailed.mock.calls.map(([event]) => event.detail);
    };

    expect(await failWithAddress(false)).toMatchObject([{ error: denied, isAutomatic: true }]);
    expect(await failWithAddress(true)).toEqual([]);
    expect(window.alert).not.toHaveBeenCalled();
    jest.useRealTimers();
  });

  it('reports a browser without geolocation the same way', async () => {
    setGeolocation(undefined);
    const { container, map } = await createMap();
    const onFailed = jest.fn(event => event.preventDefault());
    container.addEventListener('geolocationFailed.locationsMap', onFailed);

    await expect(map.geolocate()).rejects.toBe('Not available');

    expect(onFailed).toHaveBeenCalledTimes(1);
    expect(window.alert).not.toHaveBeenCalled();
  });
});
