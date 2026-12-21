jest.mock('../src/map-providers/Leaflet/leaflet.vendor.css', () => ({}));
jest.mock('leaflet/dist/images/marker-icon.png', () => 'marker-icon');
jest.mock('leaflet/dist/images/marker-icon-2x.png', () => 'marker-icon-2x');
jest.mock('leaflet/dist/images/marker-shadow.png', () => 'marker-shadow');

import { GoogleMapsWrapper, LocationsMap, MapboxMapClusteredWrapper, MapboxMapWrapper } from '../src';

const LOCATIONS = [1, 2, 3].map(id => ({ id, name: `Store ${id}`, latitude: 48 + id, longitude: 2 + id }));

/** The parts of Mapbox that the wrappers use. The popup opens and closes like the real one. */
const makeMapbox = () => {
  const popups: Popup[] = [];
  const sources: Record<string, unknown> = {};
  class Map {
    panTo = jest.fn();
    setZoom = jest.fn();
    fitBounds = jest.fn();
    on = jest.fn();
    off = jest.fn();
    once = jest.fn();
    remove = jest.fn();
    addLayer = jest.fn();
    getLayer = jest.fn();
    isStyleLoaded = () => true;
    querySourceFeatures = () => [];
    getSource = (id: string) => sources[id];
    addSource = (id: string) => (sources[id] = { setData: jest.fn() });
  }
  class Marker {
    element = document.createElement('div');
    position: unknown;
    addTo = () => this;
    remove = () => this;
    setOffset = () => this;
    getElement = () => this.element;
    getLngLat = () => this.position;
    setLngLat = (position: unknown) => {
      this.position = position;
      return this;
    };
  }
  class Popup {
    isOpen = false;
    html = '';
    onClose: (() => void)[] = [];
    constructor() {
      popups.push(this);
    }
    setLngLat = () => this;
    setOffset = () => this;
    setHTML = (html: string) => {
      this.html = html;
      return this;
    };
    once = (_type: string, listener: () => void) => {
      this.onClose.push(listener);
      return this;
    };
    addTo = () => {
      if (this.isOpen) this.remove();
      this.isOpen = true;
      return this;
    };
    remove = () => {
      this.isOpen = false;
      this.onClose.splice(0).forEach(listener => listener());
      return this;
    };
  }
  return { popups, mapboxgl: { Map, Marker, Popup, LngLatBounds: class {} } as any };
};

const makeMapboxWrapper = (Wrapper: typeof MapboxMapWrapper, mapboxgl: any) =>
  new Wrapper({ apiSettings: { accessToken: 'token' }, mapboxgl });

describe.each([
  ['Google Maps', () => new GoogleMapsWrapper()],
  ['Mapbox', () => makeMapboxWrapper(MapboxMapWrapper, makeMapbox().mapboxgl)],
])('the zoom that follows a move of the map with %s', (_name, makeWrapper) => {
  const bounds = { north: 51, south: 49, west: 2, east: 6 };
  const setup = () => {
    const wrapper = makeWrapper();
    const map = { panTo: jest.fn(), setZoom: jest.fn(), fitBounds: jest.fn() };
    wrapper.map = map as any;
    return { map, wrapper };
  };

  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('does not replace the bounds shown since', () => {
    const { map, wrapper } = setup();
    wrapper.panTo({ latitude: 50, longitude: 3 }, 10);
    wrapper.fitBounds(bounds);
    jest.advanceTimersByTime(300);
    expect(map.setZoom).not.toHaveBeenCalled();
  });

  it('does not replace the zoom of a newer move', () => {
    const { map, wrapper } = setup();
    wrapper.panTo({ latitude: 50, longitude: 3 }, 10);
    jest.advanceTimersByTime(200);
    wrapper.panTo({ latitude: 50, longitude: 3 }, 17);
    wrapper.panTo({ latitude: 50, longitude: 3 }, undefined);
    jest.advanceTimersByTime(300);
    expect(map.setZoom.mock.calls).toEqual([[17]]);
  });
});

it.each([
  ['clustered', MapboxMapClusteredWrapper as typeof MapboxMapWrapper],
  ['not clustered', MapboxMapWrapper],
])('keeps the selected location on a Mapbox map, %s, when more locations are loaded', async (_name, Wrapper) => {
  document.body.innerHTML = `
    <locations-map-container>
      <locations-map-list></locations-map-list>
      <locations-map-target></locations-map-target>
      <template class="template-location">{{ name }}</template>
      <template class="template-popup-location">{{ name }}</template>
    </locations-map-container>
  `;
  const container = document.querySelector<HTMLElement>('locations-map-container')!;
  const { mapboxgl, popups } = makeMapbox();
  const map = new LocationsMap(container, {
    geolocateOnStart: false,
    locations: LOCATIONS.slice(0, 2),
    mapProvider: makeMapboxWrapper(Wrapper, mapboxgl),
  });
  await new Promise(resolve => setTimeout(resolve, 0));
  const openPopups = () => popups.filter(({ isOpen }) => isOpen).map(({ html }) => html.replace(/<.*?>/g, ''));

  map.openLocation({ id: 1 });
  map.openLocation({ id: 2 });
  expect(map.selectedMarker?.location?.id).toBe(2);
  map.setLocations(LOCATIONS);

  expect(map.selectedMarker?.location?.id).toBe(2);
  expect(openPopups()).toEqual(['Store 2']);
  expect([...container.querySelectorAll<HTMLElement>('.in-focus')].map(card => card.dataset.property)).toEqual(['2']);

  popups[popups.length - 1].remove(); // closed by the client
  expect(map.selectedMarker).toBeNull();
});
