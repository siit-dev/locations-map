jest.mock('../src/map-providers/Leaflet/leaflet.vendor.css', () => ({}));
jest.mock('leaflet/dist/images/marker-icon.png', () => 'marker-icon');
jest.mock('leaflet/dist/images/marker-icon-2x.png', () => 'marker-icon-2x');
jest.mock('leaflet/dist/images/marker-shadow.png', () => 'marker-shadow');

import { Autocomplete, GoogleMapsGeocoderProvider, GooglePlacesAutocompleteProvider, LocationsMap } from '../src';

// The geocoder and the browser answer when the test says so, in any order.
const flushPromises = () => new Promise<void>(resolve => setTimeout(resolve, 0));

const LILLE = { name: 'Lille', latitude: 50.63, longitude: 3.06 };
const TOKYO = { name: 'Tokyo', latitude: 35.68, longitude: 139.69 };
const ARRAS = { name: 'Arras', latitude: 50.29, longitude: 2.78 }; // 43 km away from Lille
const BELGIUM = {
  name: 'Belgique',
  latitude: 50.64,
  longitude: 4.67,
  bounds: { south: 49.5, north: 51.55, west: 2.39, east: 6.41 },
  country: { code: 'BE', name: 'Belgique' },
  placeType: 'country',
};
const PLACES = [LILLE, TOKYO, ARRAS, BELGIUM];
const LOCATIONS = [
  { ...LILLE, id: 'lille', country: 'France' },
  { id: 'gand', name: 'Gand', latitude: 51.05, longitude: 3.72, country: 'Belgique' },
];
const NICE = { coords: { latitude: 43.7, longitude: 7.27 } };

const createMap = async (settings: Record<string, any> = {}) => {
  document.documentElement.lang = 'fr';
  document.body.innerHTML = `
    <locations-map-container>
      <form data-location-search><input type="search" /></form>
      <locations-map-list></locations-map-list>
      <locations-map-target></locations-map-target>
      <template class="template-location">{{ name }}</template>
      <template class="template-popup-location">{{ name }}</template>
    </locations-map-container>
  `;
  const container = document.querySelector<HTMLElement>('locations-map-container')!;
  const input = container.querySelector('input')!;
  const mapProvider = Object.fromEntries(
    [
      'setParent addMapMarkers addMarkerHoverCallback addMarkerClickCallback filterMarkers highlightMapMarker',
      'unhighlightMarkers panTo setZoom zoomToContent fitBounds displayMarkerTooltip closeMarkerTooltip initializeMap',
    ]
      .join(' ')
      .split(' ')
      .map(name => [name, jest.fn()]),
  ) as any;

  const answers: Record<string, () => Promise<void>> = {};
  let results: any[] = [];
  const search = (query: string) =>
    new Promise<any[]>(resolve => {
      answers[query] = () => {
        results = PLACES.filter(({ name }) => name === query);
        resolve(results);
        return flushPromises();
      };
    });
  const map = new LocationsMap(container, {
    displaySearch: true,
    geolocateOnStart: false,
    latitude: 0,
    longitude: 0,
    locations: LOCATIONS,
    mapProvider,
    searchProvider: {
      search,
      searchZip: search,
      getAutocompleteData: () => results.map(result => ({ title: result.name, result })),
    },
    autocompleteProvider: new Autocomplete({ resultsList: { noResults: true } }),
    filterByDistance: { maxDistance: 60 },
    filterAutocompleteResults: { maxDistance: 60 },
    ...settings,
  });
  await flushPromises();
  return {
    answers,
    container,
    map,
    mapProvider,
    ids: () => map.filteredLocations.map(({ id }) => id),
    /** The list of the suggestions, which also says that nothing was found. */
    isMessageOpen: () => !container.querySelector<HTMLElement>('[role="listbox"]')!.hidden,
    submit: (query: string) => {
      input.value = query;
      return map.doSearch();
    },
  };
};

/** Let the browser give the position of the client when the test says so. */
const mockPosition = () => {
  let answer: (position: any) => void = () => undefined;
  const getCurrentPosition = (success: any) => (answer = success);
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition } });
  return () => answer(NICE);
};

afterEach(() => {
  Reflect.deleteProperty(navigator, 'geolocation');
  Reflect.deleteProperty(globalThis, 'google');
});

it('keeps the submitted Google response when another callback runs before the promise resumes', async () => {
  const callbacks: Record<string, (items: unknown[], status: string) => void> = {};
  const geocode = ({ address }: { address: string }, callback: (typeof callbacks)[string]) => {
    callbacks[address] = callback;
  };
  (globalThis as any).google = { maps: { Geocoder: jest.fn(() => ({ geocode })), GeocoderStatus: { OK: 'OK' } } };
  const answer = ({ name, latitude, longitude }: typeof LILLE) =>
    callbacks[name](
      [{ formatted_address: name, geometry: { location: { lat: () => latitude, lng: () => longitude } } }],
      'OK',
    );
  const { submit, ids } = await createMap({ searchByArea: true, searchProvider: new GoogleMapsGeocoderProvider() });
  const first = submit('Tokyo');
  const last = submit('Lille');
  answer(LILLE);
  answer(TOKYO);
  await Promise.all([first, last]);
  expect(ids()).toEqual(['lille']);
});

it('ignores a pending position after reset or a more recent position', async () => {
  const getCurrentPosition = jest.fn();
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition } });
  const { map, container, ids } = await createMap({ searchByArea: true });
  const pending = map.geolocate();
  container.querySelector('form')!.reset();
  getCurrentPosition.mock.calls[0][0](NICE);
  await pending;
  expect(map.hasClientAddress).toBe(false);

  const first = map.geolocate();
  const last = map.geolocate();
  getCurrentPosition.mock.calls[2][0]({ coords: LILLE });
  getCurrentPosition.mock.calls[1][0](NICE);
  await Promise.all([first, last]);
  expect(ids()).toEqual(['lille']);
});

it('rejects a stale refusal without displaying it over newer results', async () => {
  const getCurrentPosition = jest.fn();
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition } });
  const { map, container, answers, submit } = await createMap();
  const failure = jest.fn((event: Event) => event.preventDefault());
  container.addEventListener('geolocationFailed.locationsMap', failure);
  const pending = map.geolocate();
  const search = submit('Lille');
  await answers.Lille();
  await search;
  const denied = { message: 'denied' };
  getCurrentPosition.mock.calls[0][1](denied);
  await expect(pending).rejects.toBe(denied);
  expect(failure).not.toHaveBeenCalled();
});

it('ignores the automatic position after a search', async () => {
  jest.useFakeTimers();
  const givePosition = mockPosition();
  const creating = createMap({ geolocateOnStart: true, searchByArea: true });
  await jest.advanceTimersByTimeAsync(0);
  const { answers, container, map, mapProvider, ids, submit } = await creating;
  await jest.advanceTimersByTimeAsync(2500);
  jest.useRealTimers();
  submit('Belgique');
  await answers['Belgique']();
  expect(ids()).toEqual(['gand']);
  mapProvider.fitBounds.mockClear();
  const onGeolocated = jest.fn();
  container.addEventListener('geolocated.locationsMap', onGeolocated);

  givePosition();

  expect(ids()).toEqual(['gand']);
  expect(map.geolocalized).toBe(false);
  expect(mapProvider.fitBounds).not.toHaveBeenCalled();
  expect(mapProvider.panTo).not.toHaveBeenCalled();
  expect(onGeolocated).not.toHaveBeenCalled();
});

it('ignores an older search which is slower than the last one', async () => {
  const { answers, mapProvider, ids, isMessageOpen, submit } = await createMap();
  submit('Tokyo');
  submit('Lille');
  await answers['Lille']();
  expect(ids()).toEqual(['lille']);
  mapProvider.panTo.mockClear();

  await answers['Tokyo']();

  expect(ids()).toEqual(['lille']);
  expect(mapProvider.panTo).not.toHaveBeenCalled();
  expect(isMessageOpen()).toBe(false);
});

it('does not use the places of another search', async () => {
  // This provider has more to do after the geocoder has answered.
  const autocompleteProvider = new Autocomplete();
  const { getResults } = autocompleteProvider;
  let finish: () => void = () => undefined;
  autocompleteProvider.getResults = async query => {
    const results = await getResults(query);
    await new Promise<void>(resolve => (finish = resolve));
    return results;
  };
  const { answers, map, mapProvider, submit } = await createMap({ autocompleteProvider });
  submit('Nowhere');
  await answers['Nowhere']();
  const typing = (map as any).getAutocompleteResults('Tokyo');
  await answers['Tokyo']();
  await typing;

  finish();
  await flushPromises();

  expect(mapProvider.panTo).not.toHaveBeenCalled();
  expect(map.hasClientAddress).toBe(false);
});

it('ignores a search which was reset or replaced by a suggestion', async () => {
  const { answers, container, map, ids, submit } = await createMap();
  submit('Tokyo');
  container.querySelector('form')!.reset();
  await answers['Tokyo']();
  expect(ids()).toHaveLength(2);
  expect(map.hasClientAddress).toBe(false);

  submit('Tokyo');
  const selection = { value: { result: LILLE } };
  container.querySelector('input')!.dispatchEvent(new CustomEvent('selection', { detail: { selection } }));
  await answers['Tokyo']();
  expect(ids()).toEqual(['lille']);
});

it('applies the last of a search and of the position asked by the client', async () => {
  const givePosition = mockPosition();
  const { answers, map, ids, submit } = await createMap();

  map.geolocate();
  submit('Lille');
  await answers['Lille']();
  givePosition();
  expect(ids()).toEqual(['lille']);

  submit('Lille');
  const position = map.geolocate();
  givePosition();
  await answers['Lille']();
  expect(ids()).toEqual([]);
  await expect(position).resolves.toBe(NICE);
});

describe('a search without suggestions', () => {
  const settings = { filterAutocompleteResults: { maxDistance: 10 }, filterByDistance: { maxDistance: 60 } };

  it('does not say that nothing was found when the list has a larger distance', async () => {
    const { answers, ids, isMessageOpen, submit } = await createMap(settings);

    submit('Arras');
    await answers['Arras']();

    expect(ids()).toEqual(['lille']);
    expect(isMessageOpen()).toBe(false);
  });

  it('stops saying it once more locations are loaded', async () => {
    const { answers, map, ids, isMessageOpen, submit } = await createMap(settings);
    map.setLocations([LOCATIONS[1]]);
    submit('Arras');
    await answers['Arras']();
    expect(ids()).toEqual([]);
    expect(isMessageOpen()).toBe(true);

    map.setLocations(LOCATIONS);

    expect(ids()).toEqual(['lille']);
    expect(isMessageOpen()).toBe(false);
  });

  it('has a message which is not a suggestion', async () => {
    const { answers, container, map, submit } = await createMap({
      autocompleteProvider: new Autocomplete({
        resultsList: { noResults: true, element: (list: HTMLElement) => (list.innerHTML = '<li>Nothing</li>') },
      }),
    });
    const updateFromSearch = jest.spyOn(map as any, 'updateFromSearch');
    const onError = jest.fn((event: ErrorEvent) => event.preventDefault());
    window.addEventListener('error', onError);
    submit('Nowhere');
    await answers['Nowhere']();

    const input = container.querySelector('input')!;
    [40, 13].forEach(keyCode => input.dispatchEvent(Object.assign(new Event('keydown'), { keyCode })));

    window.removeEventListener('error', onError);
    expect(onError).not.toHaveBeenCalled();
    expect(updateFromSearch).not.toHaveBeenCalled();
  });
});

it('closes the popup of the previous search, with or without the search by area', async () => {
  const givePosition = mockPosition();
  for (const searchByArea of [false, true]) {
    const { answers, map, mapProvider, submit } = await createMap({ searchByArea });
    map.openLocation({ id: 'gand' });
    mapProvider.closeMarkerTooltip.mockClear();
    submit('Lille');
    await answers['Lille']();
    expect(map.selectedMarker).toBeNull();
    expect(mapProvider.closeMarkerTooltip).toHaveBeenCalled();

    map.openLocation({ id: 'gand' });
    map.geolocate();
    givePosition();
    expect(map.selectedMarker).toBeNull();
  }
});

describe('a search that fails', () => {
  const createFailingMap = async () => {
    const failures: any[] = [];
    const rejections: Record<string, () => Promise<void>> = {};
    const search = (query: string) =>
      new Promise<any[]>((_, reject) => {
        rejections[query] = () => {
          reject(new Error('Service down'));
          return flushPromises();
        };
      });
    const mounted = await createMap({
      searchProvider: { search, searchZip: search, getAutocompleteData: () => [] },
      autocompleteProvider: new Autocomplete({ debounce: 0, resultsList: { noResults: true } }),
    });
    mounted.container.addEventListener('searchFailed.locationsMap', ({ detail }) => {
      const { searchValue, isSuggestion, error } = detail;
      failures.push([searchValue, isSuggestion, (error as Error).message]);
    });
    return { ...mounted, failures, rejections };
  };

  it('is reported once, and rejects as before', async () => {
    const { failures, ids, rejections, submit } = await createFailingMap();
    const before = ids();
    const result = submit('Lille').catch(error => error.message);
    await rejections.Lille();

    expect(await result).toBe('Service down');
    expect(failures).toEqual([['Lille', false, 'Service down']]);
    expect(ids()).toEqual(before);
  });

  it('is not reported when the client has moved on', async () => {
    const { failures, rejections, submit } = await createFailingMap();
    submit('Tokyo').catch(() => undefined);
    submit('Lille').catch(() => undefined);
    await rejections.Tokyo();
    expect(failures).toEqual([]);
  });

  it('says when only the suggestions failed', async () => {
    const { container, failures, rejections } = await createFailingMap();
    const input = container.querySelector('input')!;
    input.value = 'Lille';
    input.dispatchEvent(new Event('input'));
    await flushPromises();
    await flushPromises();
    await rejections.Lille();
    expect(failures).toEqual([['Lille', true, 'Service down']]);
  });

  it('leaves the suggestions for a newer text alone, as any late answer does', async () => {
    const failures: unknown[] = [];
    const answers: Record<string, { resolve: (names: string[]) => Promise<void>; reject: () => Promise<void> }> = {};
    let results: any[] = [];
    const search = (query: string) =>
      new Promise<any[]>((resolve, reject) => {
        answers[query] = {
          resolve: names => {
            results = names.map(name => ({ ...LILLE, name }));
            resolve(results);
            return flushPromises();
          },
          reject: () => {
            reject(new Error('Service down'));
            return flushPromises();
          },
        };
      });
    const { container } = await createMap({
      searchProvider: {
        search,
        searchZip: search,
        getAutocompleteData: () => results.map(result => ({ title: result.name, result })),
      },
      autocompleteProvider: new Autocomplete({ debounce: 0, threshold: 2 }),
    });
    const listbox = () => container.querySelector('[role="listbox"]')!;
    container.addEventListener('searchFailed.locationsMap', ({ detail }) => {
      failures.push(detail.searchValue);
    });
    const input = container.querySelector('input')!;
    const type = async (value: string) => {
      input.value = value;
      input.dispatchEvent(new Event('input'));
      await flushPromises();
      await flushPromises();
    };
    const titles = () => Array.from(container.querySelectorAll('[role="option"]'), ({ textContent }) => textContent);

    await type('Lil');
    await type('Lill');
    await type('Lille');
    await answers.Lille.resolve(['Lille', 'Lillers']);
    // The second suggestion stays the one that Enter applies.
    const press = (key: string, keyCode: number) =>
      input.dispatchEvent(new KeyboardEvent('keydown', { key, keyCode, cancelable: true }));
    press('ArrowDown', 40);
    press('ArrowDown', 40);
    const chosen = input.getAttribute('aria-activedescendant');
    expect(chosen).toBeTruthy();
    await answers.Lill.resolve(['Lilliputia']);
    await answers.Lil.reject();
    expect(titles()).toEqual(['Lille', 'Lillers']);
    expect(input.getAttribute('aria-activedescendant')).toBe(chosen);
    expect(failures).toEqual([]);

    // An answer that comes after a choice, or after the text was emptied, leaves the list closed.
    await type('Arr');
    await type('Arra');
    await answers.Arra.resolve(['Arras']);
    await type('Arras');
    press('ArrowDown', 40);
    press('Enter', 13);
    await flushPromises();
    expect(listbox().hasAttribute('hidden')).toBe(true);
    await answers.Arras.resolve(['Arras']);
    expect(listbox().hasAttribute('hidden')).toBe(true);
    await type('Lil');
    input.value = 'Arras';
    input.dispatchEvent(new Event('input'));
    // Before the suggestions for the new text are even asked for.
    answers.Lil.reject();
    await flushPromises();
    expect(failures).toEqual([]);
    await type('Tok');
    await type('');
    await answers.Tok.resolve(['Tokyo']);
    expect(listbox().hasAttribute('hidden')).toBe(true);
  });
});

describe('suggestions that are still loading', () => {
  const createSlowMap = async (settings: Record<string, any> = {}) => {
    const requests: Record<'resolve' | 'reject', (value: any) => Promise<void>>[] = [];
    let results: any[] = [];
    const search = () =>
      new Promise<any[]>((resolve, reject) =>
        requests.push({
          resolve: places => {
            results = places;
            resolve(places);
            return flushPromises();
          },
          reject: message => {
            reject(new Error(message));
            return flushPromises();
          },
        }),
      );
    const mounted = await createMap({
      searchProvider: {
        search,
        searchZip: search,
        getAutocompleteData: () => results.map(result => ({ title: result.name, result })),
      },
      autocompleteProvider: new Autocomplete({ debounce: 0, resultsList: { noResults: true } }),
      ...settings,
    });
    const failures: unknown[] = [];
    mounted.container.addEventListener('searchFailed.locationsMap', ({ detail }) => {
      failures.push(detail.searchValue);
    });
    const input = mounted.container.querySelector('input')!;
    const type = async (value: string) => {
      input.value = value;
      input.dispatchEvent(new Event('input'));
      await flushPromises();
      await flushPromises();
    };
    return { ...mounted, failures, input, requests, type };
  };
  type SlowMap = Awaited<ReturnType<typeof createSlowMap>>;

  const replacements: Record<string, (mounted: SlowMap) => Promise<void>> = {
    'a search': async ({ container, requests }) => {
      container.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
      await requests[requests.length - 1].resolve([LILLE]);
    },
    'a reset': async ({ container }) => container.querySelector('form')!.reset(),
    'a reset that the page handles itself': async ({ container }) => {
      container.addEventListener('searchReset.locationsMap', event => event.preventDefault());
      container.querySelector('form')!.reset();
    },
    'a position': async ({ map }) => {
      const givePosition = mockPosition();
      const position = map.geolocate();
      givePosition();
      await position;
    },
  };

  it.each(Object.keys(replacements))('say nothing after %s', async name => {
    for (const answer of ['reject', 'resolve'] as const) {
      const mounted = await createSlowMap();
      await mounted.type('Tokyo');
      expect(mounted.requests).toHaveLength(1);
      await replacements[name](mounted);

      await mounted.requests[0][answer](answer === 'resolve' ? [TOKYO] : 'Service down');

      expect(mounted.failures).toEqual([]);
      expect(mounted.isMessageOpen()).toBe(false);
    }
  });

  const select = (input: HTMLInputElement, value: Record<string, any>) =>
    input.dispatchEvent(new CustomEvent('selection', { detail: { selection: { value } } }));
  const pressEscape = (input: HTMLInputElement) =>
    input.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { keyCode: 27 }));

  it('leave the list closed when the page resets the form because they failed', async () => {
    const fetchAutocompleteSuggestions = () => Promise.reject(new Error('Service down'));
    const library = { AutocompleteSessionToken: jest.fn(), AutocompleteSuggestion: { fetchAutocompleteSuggestions } };
    (globalThis as any).google = { maps: { importLibrary: () => Promise.resolve(library) } };
    for (const Provider of [Autocomplete, GooglePlacesAutocompleteProvider]) {
      const mounted = await createSlowMap({
        autocompleteProvider: new Provider({ debounce: 0, resultsList: { noResults: true } }),
      });
      mounted.container.addEventListener('searchFailed.locationsMap', () =>
        mounted.container.querySelector('form')!.reset(),
      );
      await mounted.type('Tokyo');
      await mounted.requests[0]?.reject('Service down');
      await flushPromises();
      expect(mounted.failures).toEqual(['Tokyo']);
      expect(mounted.isMessageOpen()).toBe(false);
    }
  });

  it('close with a reset, also one that answers the failure of newer suggestions', async () => {
    const { container, input, isMessageOpen, requests, type } = await createSlowMap();
    container.addEventListener('searchFailed.locationsMap', () => container.querySelector('form')!.reset());
    await type('Lil');
    await requests[0].resolve([LILLE]);
    expect(isMessageOpen()).toBe(true);
    await type('Lill');
    await requests[1].reject('Service down');
    expect(input.value).toBe('');
    expect(isMessageOpen()).toBe(false);
  });

  it('go on loading when the message for no results is selected', async () => {
    const { failures, input, requests, type } = await createSlowMap();
    await type('Nowhere');
    await requests[0].resolve([]);
    await type('Lille');
    input.dispatchEvent(new CustomEvent('selection', { detail: { selection: { value: undefined } } }));
    await requests[1].reject('Service down');
    expect(failures).toEqual(['Lille']);
  });

  it('do not keep a submitted search alive after a reset that the page handles itself', async () => {
    const { container, failures, input, map, requests } = await createSlowMap();
    container.addEventListener('searchReset.locationsMap', event => event.preventDefault());
    input.value = 'Tokyo';
    map.doSearch().catch(() => undefined);
    container.querySelector('form')!.reset();
    await requests[0].reject('Service down');
    expect(failures).toEqual([]);
  });

  it('say nothing after the Escape key, which clears the text', async () => {
    const { failures, input, isMessageOpen, requests, type } = await createSlowMap();
    await type('Tokyo');
    pressEscape(input);
    await requests[0].reject('Service down');
    expect(failures).toEqual([]);
    expect(isMessageOpen()).toBe(false);
  });

  it.each([
    ...Object.entries(replacements),
    ['the Escape key', async ({ input }: SlowMap) => void pressEscape(input)],
    [
      'a choice',
      async ({ input }: SlowMap) => {
        const place = { location: { lat: 1, lng: 1 }, fetchFields: () => Promise.resolve() };
        select(input, { result: LILLE, prediction: { text: { text: 'Lille' }, toPlace: () => place } });
      },
    ],
  ] as [string, (mounted: SlowMap) => Promise<void>][])(
    'are not even requested when %s comes right after a key',
    async (_name, replace) => {
      const fetchAutocompleteSuggestions = jest.fn(() => Promise.reject(new Error('Service down')));
      const library = { AutocompleteSessionToken: jest.fn(), AutocompleteSuggestion: { fetchAutocompleteSuggestions } };
      (globalThis as any).google = { maps: { importLibrary: () => Promise.resolve(library) } };
      const wait = () => new Promise(resolve => setTimeout(resolve, 60));
      for (const Provider of [Autocomplete, GooglePlacesAutocompleteProvider]) {
        const mounted = await createSlowMap({ autocompleteProvider: new Provider({ debounce: 30 }) });
        const count = () => mounted.requests.length + fetchAutocompleteSuggestions.mock.calls.length;
        fetchAutocompleteSuggestions.mockClear();
        await mounted.type('Tokyo');
        await replace(mounted);
        const before = count();
        await wait();
        expect(count()).toBe(before);
        expect(mounted.failures).toEqual([]);

        // The client types again, or the page opens the suggestions itself.
        await mounted.type('Arras');
        await wait();
        expect(count()).toBe(before + 1);
        mounted.map.clearUserAddress();
        (mounted.map as any).autocompleteProvider.autocomplete.start('Arras');
        await flushPromises();
        expect(count()).toBe(before + 2);
      }
    },
  );

  it('still report a failure for a text typed after the search', async () => {
    const mounted = await createSlowMap();
    await mounted.type('Tokyo');
    await replacements['a search'](mounted);
    await mounted.type('Arras');
    await mounted.requests[2].reject('Service down');
    expect(mounted.failures).toEqual(['Arras']);
  });

  describe('from Google Places', () => {
    const createGoogleMap = async () => {
      const details: Record<'resolve' | 'reject', (value?: any) => void>[] = [];
      const suggestions: Record<'resolve' | 'reject', (value?: any) => void>[] = [];
      const defer = (list: typeof details) => () =>
        new Promise<any>((resolve, reject) => list.push({ resolve, reject }));
      const place = {
        location: { lat: LILLE.latitude, lng: LILLE.longitude },
        formattedAddress: 'Lille',
        fetchFields: defer(details),
      };
      const library = {
        AutocompleteSessionToken: jest.fn(),
        AutocompleteSuggestion: { fetchAutocompleteSuggestions: defer(suggestions) },
      };
      (globalThis as any).google = { maps: { importLibrary: () => Promise.resolve(library) } };
      const mounted = await createSlowMap({
        autocompleteProvider: new GooglePlacesAutocompleteProvider({ debounce: 0, resultsList: { noResults: true } }),
      });
      const choose = async () => {
        await mounted.type('Lil');
        suggestions[0].resolve({
          suggestions: [{ placePrediction: { text: { text: 'Lille' }, toPlace: () => place } }],
        });
        await flushPromises();
        [40, 13].forEach(keyCode =>
          mounted.input.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { keyCode })),
        );
        expect(details).toHaveLength(1);
      };
      return { ...mounted, choose, details, suggestions };
    };

    it.each(Object.keys(replacements))('say nothing after %s', async name => {
      for (const answer of ['reject', 'resolve'] as const) {
        const mounted = await createGoogleMap();
        await mounted.type('Tokyo');
        expect(mounted.suggestions).toHaveLength(1);
        await replacements[name](mounted);
        mounted.suggestions[0][answer](answer === 'resolve' ? { suggestions: [] } : new Error('Service down'));
        await flushPromises();
        expect(mounted.failures).toEqual([]);
        expect(mounted.isMessageOpen()).toBe(false);
      }
    });

    it.each(Object.keys(replacements))('forget the chosen place after %s', async name => {
      for (const answer of ['reject', 'resolve'] as const) {
        const mounted = await createGoogleMap();
        await mounted.choose();
        await replacements[name](mounted);
        const updated = jest.fn();
        mounted.container.addEventListener('updatedFromSearch.locationsMap', updated);
        mounted.details[0][answer](new Error('Service down'));
        await flushPromises();
        expect(mounted.failures).toEqual([]);
        expect(updated).not.toHaveBeenCalled();
      }
    });

    it('replace an older search and position as soon as a place is chosen', async () => {
      const givePosition = mockPosition();
      const { choose, details, failures, map, requests } = await createGoogleMap();
      const position = map.geolocate();
      await choose();
      givePosition();
      await position;
      expect(map.hasClientAddress).toBe(false);
      details[0].reject(new Error('Service down'));
      await flushPromises();
      expect(failures).toEqual(['Lille']);

      const mounted = await createGoogleMap();
      mounted.input.value = 'Tokyo';
      mounted.map.doSearch().catch(() => undefined);
      await mounted.choose();
      mounted.details[0].reject(new Error('Service down'));
      await flushPromises();
      await mounted.requests[0].reject('Service down');
      expect(mounted.failures).toEqual(['Lille']);
      expect(requests).toEqual([]);
    });

    it('report the details of a chosen place that nothing replaced', async () => {
      const { choose, details, failures } = await createGoogleMap();
      await choose();
      details[0].reject(new Error('Service down'));
      await flushPromises();
      expect(failures).toEqual(['Lille']);
    });
  });
});
