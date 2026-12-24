# Locations Map

This library allows developers to create a map with store locations and apply filters, geolocate or search locations.

## How to install

Install using `npm` or `yarn`

```bash
npm install --save @smartimpact-it/locations-map
```

## How to use

### HTML structure

Inside your HTML, create a structure similar to this:

```html
<locations-map-container>
  <locations-map-header class="text-center">
    <div class="search-container">
      <form class="search-form" type="GET" action="#" data-location-search>
        <div class="search-wrapper">
          <div class="search-icon">Search</div>

          <input name="search_location" id="searchvalue" type="search" placeholder="Search" />
          <button type="reset" class="button-close">&times;</button>
          <button type="submit" class="button-search">Search</button>
        </div>
      </form>

      <button type="button" class="button-geolocate" data-geolocate-trigger>
        <span>Geolocate</span>
      </button>
    </div>
  </locations-map-header>

  <locations-map-popup>
    <!-- location popup will be added here by JS -->
  </locations-map-popup>

  <locations-map-list>
    <!-- locations will be added here by JS -->
  </locations-map-list>

  <locations-map-target>
    <!-- The map will be added here by JS -->
  </locations-map-target>

  <template class="template-results-single">
    <div class="results-count">{{ results }} result</div>
  </template>

  <template class="template-results-multiple">
    <div class="results-count">{{ results }} results</div>
  </template>

  <!-- this is the default location template -->
  <template class="template-location">
    <div class="location">
      <div class="location-info">
        <h3 class="location-title">{{ name }}</h3>
        <div class="address">
          {{ address1 }} <br />
          {{ postcode }} {{ city }}
        </div>
        <div class="phone-number" data-visible-if="{{ phone }}">
          <a href="tel:{{ phone }}"> {{ phone }} </a>
        </div>
      </div>
    </div>
  </template>

  <!-- popup templates -->
  <template class="template-popup-location">
    <div class="location in-popup">
      <div class="location">
        <button class="close-popup" data-close-popup>&times;</button>
        <div class="location-info">
          <h3 class="location-title">{{ name }}</h3>
          <div class="address">
            {{ address1 }} <br />
            {{ postcode }} {{ city }}
          </div>
          <div class="phone-number" data-visible-if="{{ phone }}">
            <a href="tel:{{ phone }}"> {{ phone }} </a>
          </div>
        </div>
      </div>
    </div>
  </template>
</locations-map-container>
```

Instead of using `template` tags, you can also use `script` tags with `type="text/locations-map-template`. Keep the same classes on those script tags.

These elements will be used as following:

- `locations-map-container` (required) - this is the wrapper around all the UI elements
- `locations-map-target` (required) - will be used to display the map
- `locations-map-list` - will be used to display the list of stores/locations (and optionally with pagination)
- `locations-map-popup` - will be used to display outside the map the popups when clicking on a location. For example, if you want to display the popup in a different place on the page, not over the map, you can use this element (there can be multiple such elements) and use `preventDefault` on the `showPopupOnMap.locationsMap` event.
- `template.template-results-single` or `script[type="text/locations-map-template"].template-results-single` - this is the template which will be used to display the header on the `locations-map-list`, containing the number of stores/locations displayed, when there is only one result
- `template.template-results-multiple` or `script[type="text/locations-map-template"].template-results-multiple` - this is the template which will be used to display the header on the `locations-map-list`, containing the number of stores/locations displayed, when there are more than 1 result
- `template.template-location` or `script[type="text/locations-map-template"].template-location` - this is used for the HTML markup for the items displayed in the `location-map-list`. Only required if you also have the `locations-map-list` element.
- `template.template-popup-location` or `script[type="text/locations-map-template"].template-popup-location` - used for the HTML markup for the popups. If you want to add a "close" button, add the `data-close-popup` attribute to it.
- `form.data-location-search` - the form for searching for a location. It should also contain a `input[type="search"]` element, which is the input used for searching.
- `[data-geolocate-trigger]` - buttons which can trigger the geolocation. They can be anywhere in the `locations-map-container` element, not necessarily in the form.

Only the `locations-map-container`, `locations-map-target` and the templates are required. If you don't want to display specific elements, you can remove them.

The placeholders above (`{{ postcode }}`, `{{ name }}` etc) will be replaced by the JavaScript library using the data from the stores/locations. These are keys that should also be present on the location objects.

Also, the placeholders `{{ distance }}` and `{{ distance_km }}` will be replaced with the distance from the client position (if geolocated, or if a search provider option has been selected).

### The locations

For example, your locations array could look like this (the `id`, `longitude` and `latitude` fields are mandatory; also `type` (string) or `filterTypes` (string[]) if you want to use filtering):

```javascript
const locations = [
  {
    id: 1,
    name: 'First location',
    address1: 'Paris',
    postcode: '12345',
    city: 'Nantes',
    longitude: 44.2,
    latitude: 40.2,
    filterTypes: ['location', 'forest'],
  },
  {
    id: 2,
    name: 'Second location',
    address1: 'Paris',
    postcode: '12345',
    city: 'Nantes',
    longitude: 44.2,
    latitude: 40.2,
    filterTypes: ['location'],
  },
];
```

**The `id`, `longitude` and `latitude` fields are mandatory. If you want to use filtering, also include the `type` (string) or `filterTypes` (string[]) fields.**

### Google Maps with Google Geocoder

You have 2 types of Google maps providers: with and without clusters:

- `GoogleMapsClusteredWrapper`
- `GoogleMapsWrapper`

```javascript
import LocationsMap, { GoogleMapsClusteredWrapper, GoogleMapsGeocoderProvider } from '@smartimpact-it/locations-map';

const container = document.querySelector('locations-map-container');
if (container) {
  const mapProvider = new GoogleMapsClusteredWrapper({
    apiSettings: {
      apiKey: 'api-key-here',
    },
    mapSettings: {
      disableDefaultUI: false,
      // styles, // array with the styles to apply on the map...
    },
    clusterSettings: {
      styles: [
        {
          width: 30,
          height: 30,
          className: 'custom-clustericon-1',
        },
      ],
      clusterClass: 'custom-clustericon',
    }, // settings for the clusterer
  });

  const searchProvider = new GoogleMapsGeocoderProvider();

  const locationsMapSettings = {
    latitude: 44.1,
    longitude: 10.3,
    zoom: 8,
    locations,
    displaySearch: true,
    filters: [],
    searchProvider,
    mapProvider,
  };

  const locationsMap = new LocationsMap(container, locationsMapSettings);
}
```

#### Google Places Autocomplete

For Google Maps searches, `GooglePlacesAutocompleteProvider` adds Places API (New) predictions to the search input while `GoogleMapsGeocoderProvider` remains responsible for form submission (Enter) and fallback searches:

```javascript
import LocationsMap, {
  GoogleMapsClusteredWrapper,
  GoogleMapsGeocoderProvider,
  GooglePlacesAutocompleteProvider,
} from '@smartimpact-it/locations-map';

const mapProvider = new GoogleMapsClusteredWrapper({
  apiSettings: { apiKey: 'google-maps-api-key' },
});

const locationsMap = new LocationsMap(container, {
  latitude: 44.1,
  longitude: 10.3,
  zoom: 8,
  locations,
  displaySearch: true,
  searchProvider: new GoogleMapsGeocoderProvider(),
  autocompleteProvider: new GooglePlacesAutocompleteProvider(),
  mapProvider,
});
```

The provider loads the `places` library lazily with `google.maps.importLibrary('places')`; consumers do not need to add `libraries: ['places']` to the map settings. Enable Places API (New) for the same Google Cloud project as the Maps JavaScript API key. Request options such as `includedRegionCodes`, `includedPrimaryTypes`, `language`, `locationBias`, and `locationRestriction` can be passed alongside the existing autoComplete.js UI settings.

The local demo enables this configuration with `?provider=google-places&googleMapsApiKey=...` or the uncommitted `GOOGLE_MAPS_API_KEY` environment variable; no key is stored in the repository.

For example, to limit predictions to French regions:

```javascript
const autocompleteProvider = new GooglePlacesAutocompleteProvider({
  includedRegionCodes: ['fr'],
  includedPrimaryTypes: ['(regions)'],
});
```

Google Places data is subject to the current Google Maps Platform Terms and Places policies. Use this provider with a Google map and keep prediction and detail content out of application storage. After selection the provider requests `location` and `formattedAddress`. With `searchByArea` enabled, the same request also retrieves `viewport` and `addressComponents` so that country and region predictions use the same filters as geocoder results.

`GooglePlacesAutocompleteProvider` is only for suggestions. Form Enter and other fallback searches continue through the configured `GoogleMapsGeocoderProvider`, which also retains its existing `originalInfo` behavior. The provider is available from the package root and as `@smartimpact-it/locations-map/GooglePlacesAutocompleteProvider`.

For every non-empty predictions list, the provider renders visible, non-selectable `Google Maps` attribution. Keep this attribution visible and do not hide or remove it from a custom `resultsList.element` callback.

### Leaflet with Nominatim Geocoder

You have 2 types of Leaflet maps: with and without clusters:

- `LeafletMapClusteredWrapper`
- `LeafletMapWrapper`

```javascript
import LocationsMap, { LeafletMapClusteredWrapper, NominatimProvider } from '@smartimpact-it/locations-map';

const container = document.querySelector('locations-map-container');
if (container) {
  const mapProvider = new LeafletMapClusteredWrapper();
  const searchProvider = new NominatimProvider();

  const locationsMapSettings = {
    latitude: 44.1,
    longitude: 10.3,
    zoom: 8,
    locations,
    displaySearch: true,
    filters: [],
    searchProvider,
    mapProvider,
  };

  const locationsMap = new LocationsMap(container, locationsMapSettings);
}
```

### Mapbox

Mapbox GL JS is an optional peer dependency. Install it in the consuming project only when using a Mapbox provider.
The current tested version is `3.29.0`; the package keeps the optional peer range at `^3.6.0` so Mapbox GL JS v3 consumers can choose a compatible v3 release:

```sh
npm install @smartimpact-it/locations-map mapbox-gl@3.29.0
```

Mapbox's provider CSS is mandatory in the consuming application. Import it alongside the provider (the package does not import optional-peer CSS at runtime):

```javascript
import 'mapbox-gl/dist/mapbox-gl.css';
```

You have 2 types of Mapbox maps: with and without clusters:

- `MapboxMapClusteredWrapper`
- `MapboxMapWrapper`

```javascript
import mapboxgl from 'mapbox-gl';
import LocationsMap, { MapboxMapClusteredWrapper } from '@smartimpact-it/locations-map';

const container = document.querySelector('locations-map-container');
if (container) {
  const mapProvider = new MapboxMapClusteredWrapper({
    apiSettings: {
      accessToken: 'mapbox-token-here',
      style: 'mapbox://styles/mapbox/streets-v11',
    },
    mapboxgl,
    clusterSettings: {
      clusterRadius: 50,
      clusterMaxZoom: 14,
      // cluster: false is ignored: this wrapper always enables GeoJSON clustering.
    },
  });

  const locationsMapSettings = {
    latitude: 44.1,
    longitude: 10.3,
    zoom: 8,
    locations,
    filters: [],
    mapProvider,
  };

  const locationsMap = new LocationsMap(container, locationsMapSettings);
}
```

Use `MapboxMapWrapper` instead of `MapboxMapClusteredWrapper` for an unclustered map. Both wrappers accept the same `apiSettings`, `mapSettings`, `markerSettings`, `popupSettings`, and marker/icon settings. `apiSettings.accessToken` is passed to each map instance; the provider does not mutate the imported `mapboxgl` module's global `accessToken`.

Cluster source options supported by `clusterSettings` include `clusterRadius`, `clusterMaxZoom`, `clusterMinPoints`, `clusterProperties`, and the supported GeoJSON source settings (`maxzoom`, `minzoom`, `attribution`, `buffer`, `filter`, `tolerance`, `lineMetrics`, `generateId`, `promoteId`, and `dynamic`). To supply your own cluster presentation, set `clusterMarkerClassName`; custom cluster classes receive no competing inline presentation styles. Without it, the wrapper uses the default `locations-mapbox-cluster` class and inline styling.

## Settings for the Locations Map class

| Setting                | Default value | Description                                                                              |
| ---------------------- | ------------- | ---------------------------------------------------------------------------------------- |
| `latitude`             |               | the position on the map which will be displayed when first loaded                        |
| `longitude`            |               | the position on the map which will be displayed when first loaded                        |
| `mapProvider`          |               | the map provider (an instance of the map providers)                                      |
| `searchProvider`       |               | the search provider (if search is to be used)                                            |
| `paginationProvider`   |               | the pagination provider (if pagination is to be used)                                    |
| `autocompleteProvider` |               | the autocomplete provider (if pagination is to be used)                                  |
| `zoom`                 | `8`           | initial zoom value                                                                       |
| `focusedZoom`          | `17`          | the zoom value when a location is focused                                                |
| `geolocateOnStart`     | `true`        | Try to geolocate the current user when the map is displayed                              |
| `geolocationOptions`   |               | The options of the browser's geolocation, for example `{ timeout: 10000 }`               |
| `scrollToGeolocation`  | `false`       | Scroll to the geolocated position when we apply geolocation                              |
| `focusOnHover`         | `false`       | Scroll to the hovered store on the map when hovering on the store in the list            |
| `openOnListClick`      | `false`       | Scroll to the store on the map and open the popup when clicking on the store in the list |
| `filters`              | `[]`          | The initial set of active filters                                                        |
| `icon`                 |               | the icon to use, or a callback                                                           |
| `filterByDistance`     | `false`       | If set, it will filter the locations by distance from the geolocated position            |
| `searchByArea`         | `false`       | Search countries and regions as an area. See [Search by area](#search-by-area)           |
| `revealOnMarkerClick`  | `false`       | When clicking on a marker, scroll the list to its location, even on another page         |

The settings can also be added directly on the `locations-map-container` element, inside a `data-settings` attribute (you should put a valid JSON here). The order of "precedence" for the settings are: 1) the default settings; 2) the settings added as `data-settings`; 3) the settings set directly when creating the `LocationsMap` object.

The `icon` parameter can accept a callback to dynamically set the icon (for example, if you have different types or different icons if stores are selected).

```javascript
import iconMulti from '../img/icon-store-multi.svg';
import iconMultiSelected from '../img/icon-store-multi-selected.svg';
import iconForest from '../img/icon-forest.svg';
import iconForestSelected from '../img/icon-forest-selected.svg';

new LocationMap(element, {
  // ...
  icon: (store, selected = false) => {
    switch (store.type) {
      case 'forest':
        return {
          url: selected ? iconForestSelected : iconForest,
          anchor: { x: 10, y: 30 },
        };
      default:
        return {
          url: selected ? iconMultiSelected : iconMulti,
          anchor: { x: 10, y: 30 },
        };
    }
  },
});
```

The default settings are the following:

```javascript
const defaultSettings = {
  latitude: 0,
  longitude: 0,
  zoom: 6,
  focusedZoom: 17,
  focusedAreaZoom: 10,
  locations: [],
  displaySearch: false,
  mapProvider: null,
  searchProvider: null,
  paginationProvider: null,
  autocompleteProvider: null,
  filters: [],
  autocomplete: true,
  icon: null,
  clusterSettings: {},
  geolocateOnStart: true,
  searchByArea: false,
  revealOnMarkerClick: false,
  scrollToGeolocation: false,
  focusOnClick: true,
  focusOnHover: false,
  focusOnHoverTimeout: 1000,
  openOnListClick: false,
  templateDelimiters: ['{{', '}}'],
};
```

## Pagination

You can setup pagination for the results list by using the `paginationProvider` argument on the `LocationsMap` instance.

The library contains a default `Pagination` class, which uses [`list.js`](https://listjs.com/), but you can create your own pagination provider by implementing the `PaginationProvider` typescript interface.

```javascript
import { Pagination } from '@smartimpact-it/locations-map';

// These are the default settings for the list.js instance
const settings = {
  page: 5,
  pagination: {
    paginationClass: 'pagination',
    item: "<li><a class='page'></a></li>",
    outerWindow: 1,
  },
};

const paginationProvider = new Pagination(settings);

new LocationsMap(container, {
  //...
  paginationProvider: new Pagination(),
  //...
});
```

### Advanced pagination

`AdvancedPagination` has numbered pages with ellipses and previous/next buttons (`mode: 'numbered'`), or loads more locations in the same page (`mode: 'infinite'`). Its texts, tags and classes are settings: see `AdvancedPaginationSettings`.

```javascript
import { AdvancedPagination } from '@smartimpact-it/locations-map';

new LocationsMap(container, {
  //...
  paginationProvider: new AdvancedPagination({
    itemsPerPage: 10,
    linkTag: 'button', // can be used with the keyboard, unlike a link without a URL
    previousPageLabel: 'Page précédente',
    nextPageLabel: 'Page suivante',
    pageLabel: 'Page [page]',
  }),
  //...
});
```

To support `revealOnMarkerClick` and `revealLocation()`, a custom pagination provider needs the optional `goToItem(index)` method.

## Autocomplete

You can setup autocomplete for the search input field by using the `autocompleteProvider` argument on the `LocationsMap` instance.

The library contains a default `Autocomplete` class, using [`@tarekraafat/autocomplete.js`](https://tarekraafat.github.io/autoComplete.js/), but you can create your own autocomplete provider by implementing the `AutocompleteProvider` typescript interface.

When a search finds no location, the optional `start(query, results)` of the provider can say so, and the optional `closeNoResults()` removes that message if some are loaded later. The optional `cancelPending()` is called when a search, a reset or `geolocate()` replaces the suggestions and the choice: close the list, and don't apply what is still loading, or report its errors, after it.

```javascript
new LocationsMap(container, {
  //...
  autocompleteProvider: new Autocomplete(),
  //...
});
```

When using `GooglePlacesAutocompleteProvider`, `filterAutocompleteResults.maxDistance` is not supported for Places predictions. Places suggestions are returned by Google and are not filtered against the local locations list; use the provider's Places request options for geographic bias or restriction instead.

## Filtering

You can implement your own logic for creating filters on the page (for example, radio buttons or checkboxes). You can then filter the stores that are displayed, based on the their `type` property, using the `setFilters` method on the `LocationsMap` instance:

```javascript
// display only the stores with the type 'big' or 'small'
locationsMap.setFilters(['big', 'small']);
```

## Search by area

A search finds a single position, and `filterByDistance` keeps the locations around it. That suits a city or a postcode, but a search for "Belgium" would only find the locations around the center of the country. With `searchByArea`, the kind of place decides:

- **A country**: the locations whose `country` is that country. It can be written as a name in the page's language or in English, or as an ISO code; pass `searchByArea: { languages: ['fr', 'en', 'nl'] }` for other languages. A location whose `country` is empty or unknown is kept if it is inside the bounds of the country.
- **A region**: the locations inside its bounds, without the ones known to be in another country. The bounds are a rectangle, so a location of a neighboring region can be found too.
- **A city or a postcode**: the locations by distance, as before.
- **Any other place**: inside its bounds if it is larger than the `maxDistance` of `filterByDistance` (50 km without it), by distance if it is smaller. A country without any location follows this rule too, so a search for Monaco can find the locations of Nice.

The map then shows the area of the results, also after `geolocate()`, and goes back to its initial position when the search is cleared. It follows the results when more locations are loaded or when the filters change, until the visitor moves it or selects a location.

`GoogleMapsGeocoderProvider` and `NominatimProvider` support it. A custom search provider gets `{ searchByArea: true }` as the second argument of `search()` and `searchZip()`, and has to return the `bounds`, `country` and `placeType` (`country`, `region` or `city`) of its results.

## Methods

You can use the following methods on the `LocationsMap` instance:

- `setFilters(newFilters)` - set the current filters for the stores to be displayed
- `updateLocations(callback)` - to update the existing of locations (for example, if you want to modify something in their info). This receives a callback as a parameter, and the callback will receive the existing locations and should return an updated list of locations.
- `setLocations(newLocations)` - to replace the set of locations (for example, if you want to load them by AJAX)
- `closePopups()` - close the active popup
- `focusOnLocation(location)` - scroll the map to a specific location
- `openLocation(location)` - select a location on the map: scroll the map to it, highlight its marker and open its popup
- `revealLocation(location)` - show a location in the list: turn to its page, highlight its card and scroll to it. The card stays in the list when more locations are loaded, until the visitor turns to another page
- `setMapPosition(position)` - set a new position for the map
- `geolocate()` - try to geolocate the current user
- `getSearchResults(searchValue)` (promise) - get the results for a specific search string
- `doSearch()` (promise) - search for the search string in the search form
- `setZoom(value)` - set the zoom level

## Events

There are multiple events dispatched by the location map:

- `initializing.locationsMap` before initialization. It allows you to change the settings.
- `initialized.locationsMap` after the map has been initialized
- `parseLocations.locationsMap` triggered after parsing the locations
- `appliedFilters.locationsMap` after filters are updated
- `updatedLocations.locationsMap` before the locations list is updated, for example after geolocation
- `updatedLocationListContent.locationsMap` after the location list has been updated
- `search.locationsMap` (cancelable) - when the search form is submitted, before starting the search
- `updatingFromSearch.locationsMap` (cancelable) - when search is starting
- `updatedFromSearch.locationsMap` after search has been done
- `searchFailed.locationsMap` - when `doSearch()`, which also handles the search form, got an error from the search provider, for example because its service is down. The list and the map keep the previous results, so display a message. `Autocomplete` and `GooglePlacesAutocompleteProvider` also dispatch it: with `isSuggestion: true` in its detail when the suggestions can't be loaded, which then count as empty, and like a search when the details of a chosen Google place can't be loaded. It isn't dispatched for a request that a newer choice, search, reset or `geolocate()` has replaced. A newer text also replaces the suggestions and the details of a chosen place, but not a search that was already submitted. Nor is it dispatched when you call `getSearchResults()` yourself: that promise only rejects
- `geolocated.locationsMap` (cancelable) - after geolocation has been successful, unless the visitor has searched for a place in the meantime
- `geolocationFailed.locationsMap` (cancelable) - when `geolocate()` was refused or isn't available. Cancel it to display your own message instead of the browser's alert. The automatic request of `geolocateOnStart` also dispatches it, with `isAutomatic: true` in its detail, but never alerts.
- `revealLocation.locationsMap` (cancelable) - before the list scrolls to a location
- `showPopup.locationsMap` (cancelable) - when a location is clicked and a popup should be displayed
- `showPopupOnMap.locationsMap` (cancelable) - when a location is clicked and a popup should be displayed on the map
- `showPopupOutsideMap.locationsMap` (cancelable) - when a location is clicked and a popup should be displayed outside the map
- `listClick.locationsMap` (cancelable) - when a location is clicked in the list, and the map should scroll to it and close existing popups
- `listHover.locationsMap` (cancelable) - when a location is hovered in the list, and the map should scroll to it
- `updatedMapPosition.locationsMap` when the map position has been changed

## More info

The stores/locations lists and its pagination is created using [`list.js`](https://listjs.com/).
The autocomplete functionality is based on [`@tarekraafat/autocomplete.js`](https://tarekraafat.github.io/autoComplete.js/).

For more info, see the TypeScript definitions and the existing code.

## Peer dependencies

Starting with version 1.3, the optional packages have been moved to peerDependencies. This means you will need to install them in your project if you need them.

- @googlemaps/js-api-loader
- @googlemaps/markerclustererplus
- @tarekraafat/autocomplete.js
- leaflet
- leaflet.markercluster
- list.js

## French address search

Import `FranceGovSearchProvider` from `@smartimpact-it/locations-map` for cities, postcodes and street addresses in France. It uses the address index of IGN’s Géoplateforme. Credit the [Base Adresse Nationale (BAN)](https://www.data.gouv.fr/datasets/base-adresse-nationale), whose dataset record tracks updates and identifies the [Licence Ouverte 2.0](https://github.com/etalab/licence-ouverte/blob/master/LO.md). Keep your map tile attribution alongside the address credit.

The browser sends the processed address query directly to `https://data.geopf.fr/geocodage/search` when it searches or requests suggestions. IGN receives the browser’s IP address and normal connection metadata. The provider omits credentials and the HTTP referrer and sends no device coordinates. Tell visitors about this flow where they enter an address and in your privacy notice. Browser geolocation and map tiles are separate features with their own data flows.
