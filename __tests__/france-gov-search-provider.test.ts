import FranceGovSearchProvider from '../src/search-providers/FranceGovSearchProvider';

// Recorded from https://data.geopf.fr/geocodage/search on 2026-12-22, with fewer results.
const lyonResponse = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [4.835, 45.758] },
      properties: {
        label: 'Lyon',
        score: 0.9639145454545454,
        id: '69123',
        type: 'municipality',
        name: 'Lyon',
        postcode: '69001',
        citycode: '69123',
        x: 842627.75,
        y: 6519256.98,
        population: 519127,
        city: 'Lyon',
        context: '69, Rhône, Auvergne-Rhône-Alpes',
        importance: 0.60306,
        depcode: '69',
        municipality: 'Lyon',
        _type: 'address',
      },
    },
    {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [-2.531651, 47.544045] },
      properties: {
        label: 'Lyonne 56190 Ambon',
        score: 0.8561127272727272,
        id: '56002_vj624p',
        banId: '35e94c90-2a32-4303-9c77-95ec946f86bf',
        name: 'Lyonne',
        postcode: '56190',
        citycode: '56002',
        x: 284243.06,
        y: 6730532.45,
        city: 'Ambon',
        context: '56, Morbihan, Bretagne',
        type: 'street',
        importance: 0.41724,
        depcode: '56',
        street: 'Lyonne',
        _type: 'address',
      },
    },
  ],
  query: 'Lyon',
};
const postcodeResponse = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [4.869577, 45.751578] },
      properties: {
        label: 'Lyon 3e Arrondissement',
        score: 0.865550909090909,
        id: '69383',
        banId: 'b643a96f-9bed-457b-8d46-e74c8cbfcf80',
        type: 'municipality',
        name: 'Lyon 3e Arrondissement',
        postcode: '69003',
        citycode: '69383',
        x: 845331.68,
        y: 6518607.05,
        population: 100679,
        city: 'Lyon 3e Arrondissement',
        context: '69, Rhône, Auvergne-Rhône-Alpes',
        importance: 0.52106,
        depcode: '69',
        municipality: 'Lyon 3e Arrondissement',
        _type: 'address',
      },
    },
  ],
  query: '69003',
};
const nothingResponse = { type: 'FeatureCollection', features: [], query: '99999' };
const errorResponse = {
  code: 400,
  message: 'Failed parsing query',
  detail: ['q: must contain between 3 and 200 chars and start with a number or a letter'],
};

const setResponse = (data: unknown, status = 200) =>
  ((globalThis as any).fetch = jest.fn().mockResolvedValue({ status, json: () => Promise.resolve(data) }));

const getRequests = (fetch: jest.Mock) => fetch.mock.calls.map(([url]: [string]) => new URL(url));

it('finds the towns and the addresses of the Géoplateforme', async () => {
  const fetch = setResponse(lyonResponse);
  const provider = new FranceGovSearchProvider();

  const results = await provider.search('Lyon');

  const [url] = getRequests(fetch);
  expect(url.origin + url.pathname).toBe('https://data.geopf.fr/geocodage/search');
  expect(fetch.mock.calls[0][1]).toEqual({
    method: 'GET',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    headers: { Accept: 'application/json' },
  });
  expect(Object.fromEntries(url.searchParams)).toEqual({ q: 'Lyon', index: 'address', limit: '10' });
  expect(results).toEqual([
    { latitude: 45.758, longitude: 4.835, name: 'Lyon', originalInfo: lyonResponse.features[0] },
    {
      latitude: 47.544045,
      longitude: -2.531651,
      name: 'Lyonne 56190 Ambon',
      originalInfo: lyonResponse.features[1],
    },
  ]);
  expect(provider.getAutocompleteData().map(({ title }) => title)).toEqual(['Lyon', 'Lyonne 56190 Ambon']);
});

it('encodes the text and keeps the type of the options', async () => {
  const fetch = setResponse(nothingResponse);

  await new FranceGovSearchProvider({ type: 'street' }).search('Marché & Hôtel #2, Lyon');

  const [url] = getRequests(fetch);
  expect(Object.fromEntries(url.searchParams)).toEqual({
    q: 'Marché & Hôtel #2, Lyon',
    index: 'address',
    limit: '10',
    type: 'street',
  });
  expect(url.hash).toBe('');
});

it('finds the towns of a postcode, without its streets', async () => {
  const fetch = setResponse(postcodeResponse);

  const [result] = await new FranceGovSearchProvider().searchZip('69003');

  const [url] = getRequests(fetch);
  expect(url.origin + url.pathname).toBe('https://data.geopf.fr/geocodage/search');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    q: '69003',
    index: 'address',
    limit: '10',
    type: 'municipality',
  });
  expect(result).toMatchObject({ latitude: 45.751578, longitude: 4.869577, name: 'Lyon 3e Arrondissement' });
});

it('only sends the texts that the service accepts', async () => {
  const fetch = setResponse(lyonResponse);
  const provider = new FranceGovSearchProvider();
  await provider.search('Lyon');
  fetch.mockClear();

  await expect(provider.search(' Eu ')).resolves.toEqual([]);
  await expect(provider.search('...')).resolves.toEqual([]);
  // The service doesn't count the emoji and the signs.
  for (const text of ['a😀', 'ab😀', 'a😀b', 'ab☎', 'ab\u0301', 'ab\u0345', 'a™b', 'a…', 'ab\ud83d', '北京', 'ᎠᎡᎢ']) {
    await expect(provider.search(text)).resolves.toEqual([]);
  }
  expect(provider.getAutocompleteData()).toEqual([]);
  expect(fetch).not.toHaveBeenCalled();

  await provider.search(' "Évreux"');
  // Signs among the accented letters of Unicode, and a digit and letters that the service doesn't count.
  await provider.search('×÷²Lyon');
  await provider.search('北京Paris');
  await provider.search('Œuilly');
  await provider.search('҂Lyon😀');
  await provider.search('Ly\u200bo😀n™ 1ᵉʳ, n°2 + $3');
  await provider.search('Lyon—Paris\u00a0«\u00a0Gare\u00a0»');
  await provider.search('L’E\u0301glise');
  await provider.search('😀'.repeat(150) + 'Lyon' + '😀'.repeat(150));
  await provider.search('a'.repeat(300));
  expect(getRequests(fetch).map(url => url.searchParams.get('q'))).toEqual([
    'Évreux"',
    'Lyon',
    'Paris',
    'Œuilly',
    'Lyon',
    'Lyon 1er, n2 + $3',
    'Lyon Paris   Gare',
    'L’Église',
    'Lyon',
    'a'.repeat(190),
  ]);
});

it('clears the previous results when nothing is found', async () => {
  setResponse(lyonResponse);
  const provider = new FranceGovSearchProvider();
  await provider.search('Lyon');

  setResponse(nothingResponse);

  await expect(provider.search('99999')).resolves.toEqual([]);
  expect(provider.getAutocompleteData()).toEqual([]);
});

it('rejects with the response of an HTTP error', async () => {
  setResponse(lyonResponse);
  const provider = new FranceGovSearchProvider();
  await provider.search('Lyon');

  setResponse(errorResponse, 400);

  await expect(provider.search('Lyon')).rejects.toMatchObject({ status: 400 });
  expect(provider.getAutocompleteData()).toEqual([]);
});
