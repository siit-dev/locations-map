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

  next().click(); // last page: the button is disabled
  expect(document.activeElement?.textContent).toBe('3');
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
