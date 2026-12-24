import { distance } from './utils/locations-utils';
import { getBoundsRadius, getPositionsBounds, isInsideBounds, isSameCountry } from './utils/area-utils';
import MapsWrapperInterface, { MapMarkerInterface } from './map-providers/MapsWrapperInterface';
import {
  SearchOptions,
  SearchProvider,
  SearchResult,
  LocationContainerSettings,
  LocationData,
  Position,
  AutocompleteProvider,
  AutocompleteResult,
} from '.';
import { AdvancedPaginationProvider } from './pagination-provider/AdvancedPaginationProvider';

export const defaultSettings = {
  latitude: 0,
  longitude: 0,
  zoom: 6,
  locations: [],
  displaySearch: false,
  searchProvider: null,
  paginationProvider: null,
  autocompleteProvider: null,
  filters: [],
  autocomplete: true,
  autocompleteExtraSettings: {},
  focusedZoom: 17,
  focusedAreaZoom: 10,
  icon: null,
  clusterSettings: {},
  geolocateOnStart: true,
  searchByArea: false,
  revealOnMarkerClick: false,
  scrollToGeolocation: false,
  focusOnClick: true,
  openOnListClick: false,
  focusOnHover: false,
  focusOnHoverTimeout: 1000,
} satisfies Partial<LocationContainerSettings>;

/**
 * the class to handle the location map
 */
export default class LocationsMap {
  // store a list of the instances, so that we can retrieve the corresponding instance instead of building a new one
  static instances = new WeakMap<HTMLElement, LocationsMap>();

  protected settings: LocationContainerSettings;
  protected displaySearch = true;

  public hasSelectedSearchLocation = false;
  public geolocalized = false;
  public geolocalizedByUserAction = false;
  public hasClientAddress = false;
  #latitude: number;
  #longitude: number;
  #zoom: number;

  #markers: MapMarkerInterface[] = [];
  #locations: LocationData[] = [];
  #filteredLocations: LocationData[] = [];
  #filters: string[] = [];

  // The places found for each list of suggestions, including the ones without any location nearby.
  #foundPlaces = new WeakMap<AutocompleteResult[], AutocompleteResult[]>();

  // The answers of the geocoder and of the browser can arrive in another order than the requests.
  #requestVersion = 0;
  #isNothingFound = false;

  // Only with `searchByArea`: the place whose results are displayed, and the area that the map shows for them.
  #searchResult: Omit<SearchResult, 'name'> | null = null;
  #isAreaSearch = false;
  #isMapFollowingResults = false;
  #shownArea: string | null = null;

  #isUpdatingMap = false;

  // The location that `revealLocation` shows in the list, until the client turns to another page.
  #revealedId: LocationData['id'] | null = null;

  protected mapWrapper?: MapsWrapperInterface | null;
  protected searchProvider?: SearchProvider | null;
  protected paginationProvider?: LocationContainerSettings['paginationProvider'];
  protected autocompleteProvider?: AutocompleteProvider | null;

  protected uiContainer: HTMLElement;
  protected locationList?: HTMLElement | null;
  protected searchForm?: HTMLFormElement | null;
  protected searchInput?: HTMLInputElement | null;
  protected popupContainers: HTMLElement[] = [];

  protected templateDelimiters: [string, string] = ['{{', '}}'];
  protected cachedTemplatePlaceholderRegexes: Record<string, RegExp> = {};

  selectedMarker?: MapMarkerInterface | null = null;
  hoveredLocation?: LocationData | null = null;

  /**
   * Cache the templates to avoid re-querying the DOM for the same template multiple times.
   */
  protected cachedTemplates: Record<
    string,
    {
      html: string;
      template: HTMLTemplateElement | HTMLScriptElement;
      timestamp: number;
    }
  > = {};

  /**
   * make a new instance of LocationMap, or return an existing one for that same HTMLElement
   */
  static make(element: HTMLElement | null = null, settings: Partial<LocationContainerSettings> = {}): LocationsMap {
    element = element || document.querySelector('locations-map-container');
    if (!element) {
      throw new Error('Missing UI container for the LocationsMap!');
    }

    if (this.instances.has(element)) {
      return this.instances.get(element)!;
    }

    const newInstance = new this(element, settings);
    this.instances.set(element, newInstance);
    return newInstance;
  }

  /**
   * Get the instance for a specific UI container element
   */
  static get(element: HTMLElement): LocationsMap | null {
    if (!this.instances.has(element)) {
      return null;
    }

    return this.instances.get(element)!;
  }

  constructor(element: HTMLElement | null = null, extraSettings: Partial<LocationContainerSettings> = {}) {
    element = element || document.querySelector('locations-map-container');
    if (!element) {
      throw new Error('Missing UI container for the LocationsMap!');
    }

    this.uiContainer = element;
    this.locationList = this.uiContainer.querySelector('locations-map-list');
    this.searchForm = this.uiContainer.querySelector('[data-location-search]');
    this.popupContainers = [...this.uiContainer.querySelectorAll('locations-map-popup')] as HTMLElement[];
    this.searchInput = this.searchForm
      ? (this.searchForm.querySelector('input[type="search"]') as HTMLInputElement)
      : null;

    const settings = this.uiContainer.dataset.settings
      ? (JSON.parse(this.uiContainer.dataset.settings) as Partial<LocationContainerSettings>)
      : {};
    this.settings = {
      ...defaultSettings,
      ...settings,
      ...extraSettings,
    };
    const {
      latitude,
      longitude,
      zoom,
      locations,
      displaySearch,
      filters,
      searchProvider,
      mapProvider,
      paginationProvider,
      autocompleteProvider,
      templateDelimiters,
    } = this.settings;

    this.#latitude = latitude;
    this.#longitude = longitude;
    this.searchProvider = searchProvider;
    this.displaySearch = !!displaySearch && !!this.searchProvider;

    this.paginationProvider = paginationProvider;
    this.paginationProvider?.setParent(this);
    this.autocompleteProvider = autocompleteProvider;
    this.autocompleteProvider?.setParent(this);

    this.#zoom = zoom || defaultSettings.zoom;
    this.#filters = filters || defaultSettings.filters;
    this.mapWrapper = mapProvider;

    this.#locations = this.parseLocations(locations);

    // Custom delimiters.
    if (templateDelimiters) {
      if (!Array.isArray(templateDelimiters) || templateDelimiters.length !== 2) {
        throw new Error('Invalid template delimiters! Must be an array with 2 elements!');
      }

      this.templateDelimiters = templateDelimiters || this.templateDelimiters;
    }

    this.init();
  }

  /**
   * Get the actual underlying map wrapper.
   */
  public getMapWrapper(): MapsWrapperInterface {
    if (!this.mapWrapper) {
      throw new Error('No map wrapper found!');
    }

    return this.mapWrapper;
  }

  /**
   * parse the locations and fix their latitude/longitude
   */
  protected parseLocations(locations: LocationData[]): LocationData[] {
    locations = locations.map(location => {
      location = {
        ...location,
        latitude: parseFloat(location.latitude.toString()),
        longitude: parseFloat(location.longitude.toString()),
      };

      // try to fix when locations overlap
      const threshold = 0.0001;
      const overlappingLocation = location.latitude
        ? locations.find(
            item =>
              Math.abs(item.latitude - location.latitude) < threshold &&
              Math.abs(item.longitude - location.longitude) < threshold &&
              item.id < location.id,
          )
        : false;
      if (overlappingLocation) {
        location.latitude += threshold * (overlappingLocation.latitude > location.latitude ? -1 : 1);
        // console.log('fixing location overlap', location, overlappingLocation);
      }

      return location;
    });

    this.dispatchEvent('parseLocations', {
      detail: {
        locations,
      },
    });

    return locations;
  }

  /**
   * set the filters
   */
  setFilters(filters: string[] | null): this {
    this.#revealedId = null;
    this.applyFilters(filters || []);
    if (this.displaySearch) {
      this.updateLocationsListContent();
    }
    this.closePopups();
    this.showResultsArea();
    return this;
  }

  set filters(filters: string[] | null) {
    this.setFilters(filters);
  }

  get filters() {
    return this.#filters;
  }

  /**
   * Update the locations (maybe when setting favourites). This receives a callback as a parameter, and the callback will receive the existing locations and should return an updated list of locations.
   */
  updateLocations(callback: (locations: LocationData[]) => LocationData[]): this {
    const locations = callback(this.#locations);
    this.setLocations(locations);
    return this;
  }

  /**
   * update the locations (maybe when setting favourites)
   */
  setLocations(locations: LocationData[]): this {
    this.#locations = this.parseLocations(locations);
    if (this.mapWrapper?.map) {
      this.createMapMarkers();
    }
    this.updateContent(true);
    return this;
  }

  set locations(locations: LocationData[]) {
    this.setLocations(locations);
  }

  get locations(): LocationData[] {
    return this.#locations;
  }

  get filteredLocations(): LocationData[] {
    return this.#filteredLocations;
  }

  /**
   * close the location popups
   */
  closePopups(): this {
    if (!this.mapWrapper) {
      throw new Error('No map wrapper found!');
    }

    this.selectedMarker = null;
    this.mapWrapper.closeMarkerTooltip();
    this.mapWrapper.unhighlightMarkers();
    this.popupContainers.forEach(container => {
      container.innerHTML = '';
    });
    this.highlightListedLocation(null);
    return this;
  }

  /**
   * Highlight the card of a location in the list, and only that one. By default, the card of the selected marker.
   */
  highlightListedLocation(id: LocationData['id'] | null | undefined = this.selectedMarker?.location?.id): this {
    this.locationList?.querySelectorAll<HTMLElement>('.location-wrapper').forEach(item => {
      item.classList.toggle('in-focus', id != null && item.dataset.property == id);
    });
    return this;
  }

  /**
   * initialize the interface
   */
  protected init = async () => {
    await this.initMap();
    this.updateContent();
  };

  /**
   * update the HTML for the locations list
   */
  updateLocationsListContent = (): this => {
    if (!this.locationList) return this;

    // If the pagination provider is an advanced one, let it handle the content update.
    if (this.paginationProvider instanceof AdvancedPaginationProvider) {
      this.paginationProvider.setParent(this).setTarget(this.locationList).update();
      this.dispatchEvent('updatedLocationListContent');
      return this;
    }

    // Handle the basic pagination provider or no pagination provider at all.
    let html = '';
    html += this.generateResultsCount(this.#filteredLocations.length);
    html += '<ul class="list locations-list-inner">';
    this.#filteredLocations.forEach(location => {
      html += `<li>${this.generateLocationHTML(location)}</li>`;
    });
    html += '</ul>';
    this.locationList.innerHTML = html;
    this.locationList.id = 'locations-list';

    this.paginationProvider?.paginate();

    this.dispatchEvent('updatedLocationListContent');
    return this;
  };

  /**
   * generate the html for the results count, based on a template in the markup
   */
  public generateResultsCount = (count: number): string => {
    let html = '';
    const template = this.getTemplateHtmlBySelector(`.template-results-${count > 1 ? 'multiple' : 'single'}`);
    if (template) {
      const regex = this.getTemplatePlaceholderRegex('results');
      html = template.replace(regex, count.toString());
    }
    const detail = { html, count, template };
    this.dispatchEvent('updatedLocationsCount', { detail });
    return detail.html;
  };

  /**
   * Return the regex for a template placeholder.
   */
  protected getTemplatePlaceholderRegex = (placeholder: string): RegExp => {
    if (this.cachedTemplatePlaceholderRegexes[placeholder]) {
      return this.cachedTemplatePlaceholderRegexes[placeholder];
    }

    // Cache the regex for future use.
    this.cachedTemplatePlaceholderRegexes[placeholder] = new RegExp(
      `\\${this.templateDelimiters[0]}\\s*${placeholder}\\s*\\${this.templateDelimiters[1]}`,
      'g',
    );

    return this.cachedTemplatePlaceholderRegexes[placeholder];
  };

  /**
   * replace placeholders with location data inside html templates
   */
  public replaceHTMLPlaceholders = (html: string, location: LocationData): string => {
    const getDistance = (value: number): string | null => {
      let formattedValue = null;
      // The distance to the center of a country or of a region means nothing to the client.
      const hasPosition = (this.hasClientAddress || this.geolocalized) && !this.#isAreaSearch;
      if (hasPosition || this.settings.alwaysDisplayDistance) {
        value = value > 20 ? Math.round(value) : Math.round((value + Number.EPSILON) * 10) / 10;
        formattedValue = value.toLocaleString(document.documentElement.lang);
      }

      return formattedValue;
    };

    for (let key in location) {
      let value = location[key];

      // Calculate the distance, if needed.
      if (key == 'distance') {
        value = getDistance(value) || '';
      } else if (key == 'distance_km') {
        const distance = getDistance(value);
        value = distance ? `${distance} km` : '';
      }

      // Replace the placeholder.
      const regex = this.getTemplatePlaceholderRegex(key);
      html = html.replace(regex, (value || '').toString());
    }

    // Handle visibility attributes.
    const hasVisibleIf = html.includes('data-visible-if=');
    const hasHiddenIf = html.includes('data-hidden-if=');
    if (hasVisibleIf || hasHiddenIf) {
      const fragment = document.createElement('div');
      fragment.innerHTML = html;

      // Handle "data-visible-if" attributes.
      if (hasVisibleIf) {
        [
          ...fragment.querySelectorAll<HTMLElement>(
            '[data-visible-if=""], [data-visible-if="0"],[data-visible-if="false"]',
          ),
        ].forEach(element => element.remove());
      }

      // Handle "data-hidden-if" attributes.
      if (hasHiddenIf) {
        [
          ...fragment.querySelectorAll<HTMLElement>(
            '[data-hidden-if]:not([data-hidden-if=""], [data-hidden-if="0"],[data-hidden-if="false"]',
          ),
        ].forEach(element => element.remove());
      }

      // Return the updated HTML.
      html = fragment.innerHTML;
      fragment.remove();
    }

    const detail = { html, location };
    if (!this.settings.preventDispatchingHtmlEvents) {
      this.dispatchEvent('replaceHTMLPlaceholders', { detail });
    }
    return detail.html;
  };

  /**
   * generate the HTML for a location in the locations list
   */
  public generateLocationHTML = (location: LocationData): string => {
    // find the template
    const defaultSelector = `.template-location:not([data-location-type])`;
    const selector = location.type ? `.template-location[data-location-type="${location.type}"]` : defaultSelector;
    const template = this.getTemplateHtmlBySelector(selector) || this.getTemplateHtmlBySelector(defaultSelector);

    // replace placeholders
    if (template) {
      const innerHtml = this.replaceHTMLPlaceholders(template, location);
      const isSelected = this.selectedMarker && this.selectedMarker?.location?.id == location.id;
      const html = `<div class="location-wrapper location-item-wrapper${
        isSelected ? ' in-focus' : ''
      }" data-property="${location.id}" data-type="${location.type}">${innerHtml}</div>`;
      const detail = { html, innerHtml, isSelected, location };
      if (!this.settings.preventDispatchingHtmlEvents) {
        this.dispatchEvent('generateLocationHTML', { detail });
      }
      return detail.html;
    }

    console.error(`Template with selector "${selector}" not found`);
    return '';
  };

  /**
   * generate the HTML for a location popup
   */
  protected generateLocationPopupHTML = (location: LocationData): string => {
    // find the template
    const defaultSelector = `.template-popup-location:not([data-location-type])`;
    const selector = location.type
      ? `.template-popup-location[data-location-type="${location.type}"]`
      : defaultSelector;
    const template = this.getTemplateHtmlBySelector(selector) || this.getTemplateHtmlBySelector(defaultSelector);

    // replace placeholders
    if (template) {
      const innerHtml = this.replaceHTMLPlaceholders(template, location);
      const html = `<div class="location-wrapper location-popup-wrapper" data-property="${location.id}" data-type="${location.type}">${innerHtml}</div>`;
      const detail = { html, innerHtml, location };
      if (!this.settings.preventDispatchingHtmlEvents) {
        this.dispatchEvent('generateLocationPopupHTML', { detail });
      }
      return detail.html;
    }

    console.error(`template with selector "${selector}" not found`);
    return '';
  };

  /**
   * update the locations info (distance) after the GPS location is updated
   */
  updateLocationsDistanceAndStatus = (): void => {
    this.#locations = this.#locations
      .map(location => {
        const distanceValue = distance(location.latitude, location.longitude, this.#latitude, this.#longitude, 'K');
        return {
          ...location,
          distance: distanceValue,
          distance_km: distanceValue,
        };
      })
      .sort((a, b) => a.distance - b.distance);

    if (this.settings.customSorter) {
      this.#locations = this.#locations.sort(this.settings.customSorter);
    }

    const locations = this.#locations;
    this.dispatchEvent('updatedLocations', {
      detail: {
        locations,
      },
    });
    this.#locations = locations;
  };

  /**
   * Apply new filters on the locations to be displayed.
   */
  protected applyFilters = (filters: string[] | null = null): this => {
    if (filters !== null) {
      this.#filters = filters;
    }

    this.#filteredLocations = this.#locations.filter(location => {
      if (!this.#filters.length) return true;

      // allow using either the `filterTypes` or the `type` properties
      const types = location.filterTypes ?? location.type;
      if (Array.isArray(types)) {
        return this.#filters.find(filter => types.find(type => type === filter));
      }
      if (typeof types === 'string') {
        return this.#filters.includes(types);
      }
      return false;
    });

    const isInSearchedArea = this.#searchResult && this.getAreaFilter(this.#searchResult);
    this.#isAreaSearch = !!isInSearchedArea;
    if (isInSearchedArea) {
      this.#filteredLocations = this.#filteredLocations.filter(isInSearchedArea);
    } else if (this.settings.filterByDistance) {
      // Filter locations by distance if configured.
      const { maxDistance, executeOnInitialGeolocation = false } = this.settings.filterByDistance;
      const hasUserActionAddress =
        this.hasClientAddress &&
        (!this.geolocalized ||
          this.geolocalizedByUserAction ||
          this.hasSelectedSearchLocation ||
          executeOnInitialGeolocation);
      if (hasUserActionAddress && maxDistance > 0) {
        this.#filteredLocations = this.#filteredLocations.filter(location => {
          return !location.distance || location.distance <= maxDistance;
        });
      }
    }

    // Allow extra/custom filtering.
    if (this.settings.customFilterer) {
      this.#filteredLocations = this.#filteredLocations.filter(location => {
        return this.settings.customFilterer!(location, this.#filters);
      });
    }

    if (this.settings.customSorter) {
      this.#filteredLocations = this.#filteredLocations.sort(this.settings.customSorter);
    }

    this.#updateMap(() =>
      this.mapWrapper?.filterMarkers(marker => {
        return !!this.#filteredLocations.find(location => marker.location?.id == location.id);
      }),
    );

    // More locations or other filters can bring results to a search that had none.
    if (this.#isNothingFound && this.#hasSearchResults()) {
      this.#isNothingFound = false;
      this.autocompleteProvider?.closeNoResults?.();
    }

    this.dispatchEvent('appliedFilters', {
      detail: {
        filters,
      },
    });
    return this;
  };

  /**
   * Update the map without losing the selected location. Mapbox closes the popup to filter the clusters, and before it
   * opens the popup again.
   */
  #updateMap(update: () => void): void {
    this.#isUpdatingMap = true;
    try {
      update();
    } finally {
      this.#isUpdatingMap = false;
    }
  }

  /**
   * Whether the list shows locations found by the search. Without a maximum distance, it always shows all of them.
   */
  #hasSearchResults(): boolean {
    return (
      this.hasSelectedSearchLocation &&
      (this.#isAreaSearch || !!this.settings.filterByDistance) &&
      this.#filteredLocations.length > 0
    );
  }

  /**
   * Get the filter for the locations of a country or of a region.
   *
   * Returns `null` when the place is searched by distance: a city, a postcode or, if we don't know what it is, a place
   * that the maximum distance around its center covers. It is also the case of such a small country without any
   * location, so that the ones just across the border are found.
   */
  protected getAreaFilter({
    bounds,
    country,
    placeType,
  }: Omit<SearchResult, 'name'>): ((location: LocationData) => boolean) | null {
    const { searchByArea, filterByDistance } = this.settings;
    if (!searchByArea || placeType === 'city') return null;

    const { languages = [document.documentElement.lang || 'en', 'en'] } = searchByArea === true ? {} : searchByArea;
    const isInArea = (location: LocationData): boolean => {
      // The bounds are a rectangle, which also contains places from the neighboring countries and regions. The
      // locations only tell their country.
      const hasSameCountry = country ? isSameCountry(location.country, country, languages) : null;
      if (hasSameCountry === false) return false;
      return (placeType === 'country' && !!hasSameCountry) || (!!bounds && isInsideBounds(bounds, location));
    };

    if (placeType === 'region') return bounds ? isInArea : null;

    const isLarge = !!bounds && getBoundsRadius(bounds) > ((filterByDistance && filterByDistance.maxDistance) || 50);
    return isLarge || (placeType === 'country' && this.#locations.some(isInArea)) ? isInArea : null;
  }

  /**
   * update all the content (distances, popups)
   *
   * @param keepPopupsOpen whether to keep the existing map popups open
   */
  updateContent = (keepPopupsOpen: boolean = true): this => {
    this.dispatchEvent('updatingContent', { detail: { keepPopupsOpen } });

    if (!this.#findListedLocation(this.#revealedId)) this.#revealedId = null;

    this.updateLocationsDistanceAndStatus();
    this.applyFilters();
    this.updateLocationsListContent();
    this.#goToRevealedLocation();

    if (!keepPopupsOpen) {
      this.closePopups();
    } else if (this.selectedMarker) {
      // Another batch can turn a cross-border distance search into a country match.
      // Reopen only once, with the replacement marker and the final filtered list.
      const id = this.selectedMarker.location?.id;
      const marker = this.#markers.find(item => id != null && item.location?.id == id);
      if (marker && this.#filteredLocations.some(location => location.id == id)) {
        this.selectMarker(marker);
      } else {
        this.closePopups();
      }
    }
    this.showResultsArea();

    this.dispatchEvent('updatedContent', { detail: { keepPopupsOpen } });
    return this;
  };

  dispatchEvent = (
    type: string,
    options: CustomEventInit<Record<any, unknown>> = {},
    element: HTMLElement | null = null,
  ): boolean => {
    if (process.env.NODE_ENV === 'development') {
      console.log(`[locations-map] ${type}.locationsMap event`, options);
    }
    return (element || this.uiContainer).dispatchEvent(
      new CustomEvent(`${type}.locationsMap`, {
        bubbles: true,
        cancelable: true,
        ...options,
        detail: {
          ...(options.detail || {}),
          locationsMap: this,
        },
      }),
    );
  };

  /**
   * initialize the map
   */
  protected initMap = async () => {
    this.dispatchEvent('initializing', {
      detail: {
        settings: this.settings,
      },
    });

    if (!this.mapWrapper) {
      throw new Error('MapWrapper not set');
    }

    this.mapWrapper.setParent(this);

    const mapTarget = this.uiContainer.querySelector('locations-map-target');
    if (!mapTarget) {
      throw new Error('Map target (.locations-map-target) not found');
    }

    mapTarget.id = mapTarget.id || 'locations-map-target';

    // Once the client moves the map, it stays where they put it, even if more results arrive.
    ['pointerdown', 'wheel', 'keydown'].forEach(type =>
      mapTarget.addEventListener(type, () => (this.#isMapFollowingResults = false), { capture: true, passive: true }),
    );

    await this.mapWrapper.initializeMap(mapTarget.id, {
      ...this.settings,
      latitude: this.#latitude,
      longitude: this.#longitude,
      zoom: this.#zoom,
      icon: this.settings.icon,
    });

    // create the map markers
    this.createMapMarkers();

    // the search form + autocomplete
    this.initSearchForm();

    // trigger geolocation
    if (this.settings.geolocateOnStart && navigator.geolocation) {
      // Even a reset supersedes the initial request, including while its timer is pending.
      const superseded = () => this.#requestVersion !== 0 || this.hasClientAddress;
      setTimeout(() => {
        if (superseded()) return;
        navigator.geolocation.getCurrentPosition(
          position => {
            // The client can search, or ask for their position, before the browser answers.
            if (superseded()) return;
            if (this.dispatchEvent('geolocated', { detail: { position } })) {
              this.hasClientAddress = true;
              this.geolocalized = true;
              this.geolocalizedByUserAction = false;
              this.hasSelectedSearchLocation = false;
              this.setMapPosition(position, true);
            }
          },
          error => {
            if (superseded()) return;
            // The client didn't ask for it, so there is no alert.
            const { message } = error;
            this.dispatchEvent('geolocationFailed', { detail: { message, error, isAutomatic: true } });
          },
          this.settings.geolocationOptions,
        );
      }, 2500);
    }

    this.addListeners();

    this.dispatchEvent('initialized', {
      detail: {
        settings: this.settings,
      },
    });
  };

  /**
   * create the map markers and the clusterer
   */
  protected createMapMarkers = () => {
    this.#markers = this.#locations.map(location => {
      return {
        latitude: location.latitude as number,
        longitude: location.longitude as number,
        location,
      };
    });
    // Replacing a marker can fire a close event. updateContent reconciles the selection after filtering.
    this.#updateMap(() => this.mapWrapper?.addMapMarkers(this.#markers));
    return this.mapWrapper;
  };

  /**
   * get the markers info
   **/
  get mapMarkers() {
    return this.#markers;
  }

  /**
   * initialize the search form + autocomplete functionality
   */
  protected initSearchForm = async () => {
    if (!this.searchForm) return;

    this.searchForm.addEventListener('submit', e => {
      if (this.dispatchEvent('search')) {
        e.stopPropagation();
        e.preventDefault();
        void this.doSearch().catch(() => undefined);
      }
    });

    this.searchForm.addEventListener('reset', e => {
      // The text is gone, also when the page handles the rest itself.
      this.autocompleteProvider?.cancelPending?.();
      if (this.dispatchEvent('searchReset')) {
        this.clearUserAddress();
      }
    });

    if (this.searchInput) {
      // The choice replaces what is still loading at once, although its own details can take a while. The message that
      // nothing was found isn't a choice.
      this.searchInput.addEventListener('selection', ({ detail }) => {
        if (detail?.selection?.value) this.#requestVersion++;
      });
      this.autocompleteProvider?.setup({
        getResults: this.getAutocompleteResults,
        searchByArea: !!this.settings.searchByArea,
        input: this.searchInput,
        onSelect: (selected: SearchResult) => {
          this.#requestVersion++;
          this.updateFromSearch(selected);
        },
      });
    }
  };

  getSearchInput(): HTMLInputElement | null {
    return this.searchInput ?? null;
  }

  /**
   * add some event listeners
   */
  protected addListeners = () => {
    // geolocate
    const geolocationTriggers = this.uiContainer.querySelectorAll('[data-geolocate-trigger]');
    // `geolocate` has already reported its failure when it rejects.
    [...geolocationTriggers].forEach(button =>
      button.addEventListener('click', () => {
        this.geolocate().catch(() => undefined);
      }),
    );

    if (this.locationList) {
      // pan to location when clicking on the list
      this.locationList.addEventListener('click', this.onListedLocationClick);

      // pan to location when hovering on a location
      this.locationList.addEventListener('mouseenter', this.onListedLocationHover, true);
      this.locationList.addEventListener('mouseleave', this.onListedLocationHoverOut, true);
    }

    // listen to marker clicks
    this.mapWrapper?.addMarkerClickCallback(this.onMarkerClick);

    // listen to popup closing
    this.uiContainer.addEventListener('closedPopup.locationsMap', () => {
      if (!this.#isUpdatingMap) this.closePopups();
    });

    // listen to "close-popup" click
    this.uiContainer.addEventListener('click', e => {
      const closeButton = (e.target as HTMLElement).closest('[data-close-popup]');
      if (closeButton) {
        e.preventDefault();
        this.closePopups();
      }
    });

    return this;
  };

  /**
   * Open a specific location
   */
  public openLocation = ({ id }: Partial<LocationData>): boolean => {
    const marker = this.#markers.find(marker => marker.location?.id == id);
    if (!marker || !marker.location) {
      return false;
    }

    this.selectMarker(marker);
    this.focusOnLocation(marker.location);
    return true;
  };

  /**
   * Show a location in the list: turn to its page, highlight its card and scroll to it.
   *
   * @returns the card, or `null` if the location isn't in the current results
   */
  public revealLocation = ({ id }: Pick<LocationData, 'id'>): HTMLElement | null => {
    this.#revealedId = id;
    const location = this.#goToRevealedLocation();
    if (!location) {
      return null;
    }

    this.highlightListedLocation(id);
    const element = this.#findListedLocation(id);
    if (element && this.dispatchEvent('revealLocation', { detail: { location, element } })) {
      const hasReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      element.scrollIntoView({ behavior: hasReducedMotion ? 'auto' : 'smooth', block: 'center' });
    }
    return element;
  };

  /**
   * Turn to the page of the revealed location, wherever it is in the list now.
   */
  #goToRevealedLocation(): LocationData | null {
    const id = this.#revealedId;
    const index = this.#filteredLocations.findIndex(location => id != null && location.id == id);
    if (index < 0 || !this.locationList) {
      this.#revealedId = null;
      return null;
    }

    this.paginationProvider?.goToItem?.(index);
    return this.#filteredLocations[index];
  }

  /**
   * Find the card of a location, if it is on the current page of the list.
   */
  #findListedLocation(id: LocationData['id'] | null): HTMLElement | null {
    const cards = this.locationList?.querySelectorAll<HTMLElement>('.location-wrapper') || [];
    return [...cards].find(({ dataset }) => id != null && dataset.property == id) || null;
  }

  /**
   * handle marker clicks
   */
  protected onMarkerClick = (marker: MapMarkerInterface) => {
    this.selectMarker(marker);
    if (this.settings.revealOnMarkerClick && marker.location) {
      this.revealLocation(marker.location);
    }
  };

  /**
   * Highlight a marker and its card, and display its popup.
   */
  protected selectMarker = (marker: MapMarkerInterface) => {
    if (!marker.location) {
      return;
    }

    this.#isMapFollowingResults = false;
    this.highlightListedLocation(marker.location.id);

    // make sure we have the updated distance values
    const location = this.#locations.find(location => location.id == marker.location?.id);
    if (!location) {
      return;
    }

    const popupHtml = this.generateLocationPopupHTML(location);
    const detail = {
      marker,
      location,
      popupHtml,
    };
    if (this.dispatchEvent('showPopup', { detail })) {
      this.selectedMarker = marker;
      // change the map marker icon
      this.mapWrapper?.unhighlightMarkers();
      this.mapWrapper?.highlightMapMarker(marker);

      // display popups in a container outside the map
      if (this.dispatchEvent('showPopupOutsideMap', { detail })) {
        this.popupContainers.forEach(container => {
          container.innerHTML = popupHtml;
        });
      }

      // display popups on the map
      if (
        this.dispatchEvent('showPopupOnMap', {
          detail,
        })
      ) {
        this.#updateMap(() => this.mapWrapper?.displayMarkerTooltip(marker, popupHtml));
      }
    }
  };

  /**
   * handle clicks on the listed locations
   */
  protected onListedLocationClick = (e: MouseEvent) => {
    const target = e.target as HTMLElement;
    const locationEl = target.closest('.location-wrapper') as HTMLElement;
    if (!locationEl || target.closest('a')) return;

    const locationId = locationEl.dataset.property;
    const location = this.#locations.find(location => location.id == locationId);
    let allowed = true;
    if (location) {
      allowed = this.dispatchEvent('listClick', {
        detail: {
          originalEvent: e,
          locationId,
          location,
          mapWrapper: this.mapWrapper,
        },
      });
      if (allowed) {
        if (this.settings.openOnListClick) {
          this.openLocation(location);
        } else if (this.settings.focusOnClick) {
          this.focusOnLocation(location);
        }
      }
    }

    if (allowed && !this.settings.openOnListClick) {
      this.closePopups();
    }
  };

  /**
   * focus on a location when hovering on it
   */
  protected onListedLocationHover = (e: MouseEvent) => {
    if (!this.settings.focusOnHover) {
      return;
    }
    const target = e.target as HTMLElement;
    const locationEl = target.closest('.location-wrapper') as HTMLElement;
    if (!locationEl || target.closest('a')) return;

    const locationId = locationEl.dataset.property;
    const location = this.#locations.find(location => location.id == locationId);
    let allowed = true;
    if (location) {
      // don't trigger twice
      if (this.hoveredLocation && this.hoveredLocation.id == location.id) {
        return;
      }

      allowed = this.dispatchEvent('listHover', {
        detail: {
          originalEvent: e,
          locationId,
          location,
          mapWrapper: this.mapWrapper,
        },
      });
      if (allowed) {
        this.hoveredLocation = location;
        setTimeout(() => {
          if (this.hoveredLocation && this.hoveredLocation.id == location.id) {
            this.focusOnLocation(location);
          }
        }, this.settings.focusOnHoverTimeout);
      }
    }
  };

  /**
   * hover out of a location
   */
  protected onListedLocationHoverOut = (e: MouseEvent) => {
    if (!this.hoveredLocation) return;

    const target = e.target as HTMLElement;
    const locationEl = target.closest('.location-wrapper') as HTMLElement;
    if (!locationEl || target.closest('a')) return;

    const locationId = locationEl.dataset.property;
    const location = this.#locations.find(location => location.id == locationId);
    if (location) {
      if (this.hoveredLocation && this.hoveredLocation.id == location.id) {
        this.hoveredLocation = null;
      }
    }
  };

  /**
   * focus on a specific location
   * @param location
   */
  focusOnLocation = (location: LocationData): this => {
    this.#isMapFollowingResults = false;
    const zoom = this.settings.focusedZoom || 17;
    this.mapWrapper?.panTo(location, zoom);
    return this;
  };

  /**
   * set the map position
   * @param position
   * @param firstTime
   * @param panToLocation whether to force scrolling to the location, even if it's not the first time. Leave `null` to use the default behavior.
   */
  setMapPosition = (
    position: Position | GeolocationPosition,
    firstTime: boolean = false,
    panToLocation: boolean | null = null,
  ): this => {
    // The area of the last search doesn't apply to another position.
    this.#searchResult = null;
    this.#isMapFollowingResults = false;
    return this.#applyPosition(position, firstTime, panToLocation);
  };

  #applyPosition(position: Position | GeolocationPosition, firstTime: boolean, panToLocation: boolean | null): this {
    // The nearest locations are on the first page.
    this.#revealedId = null;
    this.#latitude = position.coords.latitude;
    this.#longitude = position.coords.longitude;

    const toScroll = panToLocation ?? (!firstTime || this.settings.scrollToGeolocation || panToLocation);
    if (toScroll) {
      this.mapWrapper?.panTo({
        latitude: this.#latitude,
        longitude: this.#longitude,
      });
    }
    this.updateContent();
    this.dispatchEvent('updatedMapPosition', { detail: { position, firstTime } });
    return this;
  }

  /**
   * Update the results for a new place, or for the position of the client, and show their area on the map.
   */
  protected showResults(place: Omit<SearchResult, 'name'>): void {
    // The selected location may not be in the new results.
    this.closePopups();
    this.#isMapFollowingResults = false;
    this.#searchResult = place;
    this.#applyPosition({ coords: place }, false, false);

    this.#isMapFollowingResults = true;
    this.#shownArea = null;
    this.showResultsArea();
  }

  /**
   * Show the area of the results on the map: the locations found and, for a search by distance, the position they are
   * near to. Without results, show the place itself.
   *
   * The results also change after the search, when more locations are loaded or with the filters. The map follows them
   * until the client moves it or selects a location.
   */
  protected showResultsArea(): void {
    const position = this.#searchResult;
    if (!position || !this.#isMapFollowingResults) return;

    let bounds = null;
    if (this.#isAreaSearch) {
      // A country can have locations far away from it (overseas territories), which would zoom out to the whole world.
      const { bounds: placeBounds } = position;
      const inside = placeBounds
        ? this.#filteredLocations.filter(location => isInsideBounds(placeBounds, location))
        : [];
      bounds = getPositionsBounds(inside.length ? inside : this.#filteredLocations) || placeBounds;
    } else if (this.settings.filterByDistance && this.#filteredLocations.length) {
      bounds = getPositionsBounds([...this.#filteredLocations, position]);
    }

    const area = JSON.stringify(bounds);
    if (area === this.#shownArea) return;
    this.#shownArea = area;

    if (bounds && this.mapWrapper?.fitBounds) {
      this.mapWrapper.fitBounds(bounds);
    } else {
      this.mapWrapper?.panTo(position, this.settings.focusedAreaZoom || 10);
    }
  }

  /**
   * Report a failed geolocation. The message is only displayed if nothing else handles the event.
   */
  protected onGeolocationFailed = (message: string, error?: GeolocationPositionError): void => {
    if (this.dispatchEvent('geolocationFailed', { detail: { message, error, isAutomatic: false } })) {
      alert(message);
    }
  };

  /**
   * Replace everything that is still loading: the search, the position, the suggestions and the chosen suggestion.
   */
  #startRequest = (): number => {
    this.autocompleteProvider?.cancelPending?.();
    return ++this.#requestVersion;
  };

  /**
   * trigger geolocation
   */
  geolocate = (): Promise<GeolocationPosition> => {
    const request = this.#startRequest();
    return new Promise((resolve, reject) => {
      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          position => {
            // The client can search for a place before the browser answers.
            const isLastRequest = request === this.#requestVersion;
            if (isLastRequest && this.dispatchEvent('geolocated', { detail: { position } })) {
              this.hasClientAddress = true;
              this.geolocalizedByUserAction = true;
              this.hasSelectedSearchLocation = false;
              if (this.settings.searchByArea) {
                this.showResults(position.coords);
              } else {
                this.closePopups();
                this.setMapPosition(position);
              }
            }
            resolve(position);
          },
          error => {
            // Still reject the caller's promise, but don't show an error for an obsolete request.
            if (request === this.#requestVersion) {
              this.onGeolocationFailed(error.message, error);
              console.error(error);
            }
            reject(error);
          },
          this.settings.geolocationOptions,
        );
      } else {
        reject('Not available');
        this.onGeolocationFailed('Geolocation not available');
      }
    });
  };

  /**
   * get the autocomplete search results for addresses
   */
  getSearchResults = async (searchValue: string): Promise<SearchResult[]> => {
    const zipcodeRegex = /^(([0-8][0-9])|(9[0-5])|(2[ab]))[0-9]{3}$/;

    if (!this.searchProvider) {
      return [];
    }

    const options: [SearchOptions] | [] = this.settings.searchByArea ? [{ searchByArea: true }] : [];
    let searchPromise: Promise<SearchResult[]>;
    if (searchValue.match(zipcodeRegex)) {
      searchPromise = this.searchProvider.searchZip(searchValue, ...options);
    } else {
      searchPromise = this.searchProvider.search(searchValue, ...options);
    }

    return await searchPromise;
  };

  /**
   * update the current position and distances based on the selected location
   * @param result the selected search result
   * @returns this
   */
  protected updateFromSearch = (result: SearchResult): this => {
    if (!this.dispatchEvent('updatingFromSearch', { detail: { result } })) {
      return this;
    }

    this.#latitude = result.latitude;
    this.#longitude = result.longitude;
    this.hasClientAddress = true;
    this.geolocalizedByUserAction = false;
    this.hasSelectedSearchLocation = true;

    if (this.settings.searchByArea) {
      this.showResults(result);
      this.dispatchEvent('updatedFromSearch', { detail: { result } });
      return this;
    }

    // The selected location may not be in the new results.
    this.closePopups();
    this.setMapPosition({
      coords: result,
    });

    this.mapWrapper?.panTo(
      {
        latitude: this.#latitude,
        longitude: this.#longitude,
      },
      this.settings.focusedAreaZoom || 10,
    );
    this.updateContent();

    this.dispatchEvent('updatedFromSearch', { detail: { result } });
    return this;
  };

  /**
   * execute the search and update the current GPS location
   */
  doSearch = async () => {
    const searchValue = this.searchInput ? this.searchInput.value : '';
    const request = this.#startRequest();
    this.#isNothingFound = false;

    if (!searchValue.trim().length && this.settings.searchByArea) {
      this.clearUserAddress();
    } else if (!searchValue.trim().length && this.geolocalized) {
      this.mapWrapper?.panTo(
        {
          latitude: this.#latitude,
          longitude: this.#longitude,
        },
        this.settings.zoom,
      );
      this.geolocalized = false;
      this.geolocalizedByUserAction = false;
      this.hasSelectedSearchLocation = false;
      this.hasClientAddress = false;

      this.updateContent();
    } else {
      let results: AutocompleteResult[];
      try {
        results = this.autocompleteProvider?.getResults
          ? await this.autocompleteProvider.getResults(searchValue)
          : await this.getAutocompleteResults(searchValue);
      } catch (error) {
        if (request === this.#requestVersion) {
          this.dispatchEvent('searchFailed', { detail: { searchValue, error, isSuggestion: false } });
        }
        throw error;
      }
      if (request !== this.#requestVersion) return;

      // Without locations near any of the places, the list and the map show it too, instead of the previous results.
      const place = results[0] || this.#foundPlaces.get(results)?.[0];
      if (place) {
        this.updateFromSearch(place.result);
      }
      // The suggestions can have a smaller maximum distance than the list, which then has results.
      if (!results.length && !(place && this.#hasSearchResults())) {
        this.#isNothingFound = !!place;
        this.autocompleteProvider?.start?.(searchValue, results);
      }
    }
  };

  /**
   * Get the search provider.
   */
  getSearchProvider(): SearchProvider | null {
    return this.searchProvider || null;
  }

  /**
   * get the results for the autocomplete dropdown
   */
  protected getAutocompleteResults = async (
    searchValue: string = this.searchInput?.value || '',
  ): Promise<AutocompleteResult[]> => {
    if (!this.searchInput) return [];

    // The provider's latest response may already belong to another query or another map.
    const response = await this.getSearchResults(searchValue);
    const places = this.searchProvider?.getAutocompleteData(response) || [];
    let results = places;

    // Limit the results only to those that have locations in the maxDistance area.
    const { maxDistance = null } = this.settings.filterAutocompleteResults || {};
    if (maxDistance && maxDistance > 0) {
      // Find the results that have locations in their area, or within the maxDistance.
      results = results.filter(({ result }) => {
        const isInArea =
          this.getAreaFilter(result) ||
          (location =>
            distance(location.latitude, location.longitude, result.latitude, result.longitude, 'K') <= maxDistance);
        return this.#locations.some(isInArea);
      });
    }

    // Make sure results are unique by name.
    const uniqueResults: Record<string, AutocompleteResult> = {};
    results.forEach(result => {
      if (!uniqueResults[result.title]) {
        uniqueResults[result.title] = result;
      }
    });

    // Convert back to an array.
    const suggestions = Object.values(uniqueResults);
    this.#foundPlaces.set(suggestions, places);
    return suggestions;
  };

  clearUserAddress = (): this => {
    // The map followed the search, so it goes back to its initial position too.
    if (this.settings.searchByArea && this.hasClientAddress) {
      const { latitude, longitude } = this.settings;
      this.closePopups();
      this.mapWrapper?.panTo({ latitude, longitude }, this.#zoom);
    }

    if (this.hasClientAddress) this.#revealedId = null;
    this.#startRequest();
    this.#isNothingFound = false;
    this.#searchResult = null;
    this.#isMapFollowingResults = false;
    this.hasClientAddress = false;
    this.geolocalized = false;
    this.geolocalizedByUserAction = false;
    this.hasSelectedSearchLocation = false;
    this.#latitude = 0;
    this.#longitude = 0;
    this.updateContent();
    return this;
  };

  /**
   * scroll to a specific location
   */
  scrollTo = (location: HTMLElement | null = null): this => {
    location = location || this.uiContainer.querySelector('.location-wrapper');
    location?.scrollIntoView();
    return this;
  };

  /**
   * Set the zoom value on the map
   */
  setZoom = (value: number): this => {
    this.#zoom = value;
    this.mapWrapper?.setZoom(this.#zoom);
    return this;
  };

  set zoom(value: number) {
    this.setZoom(value);
  }

  zoomToContent = (): this => {
    this.mapWrapper?.zoomToContent();
    return this;
  };

  /**
   * get the locations list element
   */
  getLocationsList = (): HTMLElement | null => {
    return this.locationList || null;
  };

  /**
   * Get the HTML template by selector.
   * This method caches the templates to avoid re-querying the DOM for the same template multiple times.
   */
  protected getTemplateHtmlBySelector(selector: string, container: HTMLElement | Document = document): string | null {
    // Check the cache first.
    if (this.cachedTemplates[selector]) {
      const cached = this.cachedTemplates[selector];

      // Check if the cached template is still valid each minute.
      if (cached.timestamp < Date.now() - 60 * 1000 && !cached.template.isConnected) {
        delete this.cachedTemplates[selector];
      } else {
        return cached.html;
      }
    }

    // Query the template from the container.
    const template = container.querySelector(
      `template${selector}, script[type="text/locations-map-template"]${selector}`,
    ) as HTMLTemplateElement | HTMLScriptElement;
    if (!template) {
      console.warn(`[locations-map] Template with selector "${selector}" not found.`);
      return null;
    }

    // Store the template in the cache.
    this.cachedTemplates[selector] = {
      html: template.innerHTML,
      template,
      timestamp: Date.now(),
    };

    return this.cachedTemplates[selector].html;
  }

  /**
   * Clear the cached templates. This can be useful if the templates in the DOM change and you want to ensure that the next call to getTemplateHtmlBySelector fetches the latest version.
   */
  clearTemplatesCache = (): this => {
    this.cachedTemplates = {};
    return this;
  };
}
