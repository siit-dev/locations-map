/// <reference types="google.maps" />
/// <reference types="leaflet" />

import { MarkerClustererOptions } from '@googlemaps/markerclustererplus';
import { AdvancedPaginationProvider, AutocompleteProvider, GoogleIcon, PaginationProvider } from '..';
import MapsWrapperInterface from '../map-providers/MapsWrapperInterface';

export interface LocationData {
  id: string | number;
  latitude: number;
  longitude: number;
  type?: string;
  name?: string;
  filterTypes?: string | string[];
  hours?: object | string;
  [key: string]: any;
}

export interface IndexedLocationData {
  [key: string]: LocationData;
}

export type IconCallback = (
  location: LocationData,
  selected?: boolean,
) => string | GoogleIcon | google.maps.Symbol | L.Icon | L.DivIcon | HTMLElement;
export type Icon = IconCallback | string | GoogleIcon | google.maps.Symbol | L.Icon | L.DivIcon | HTMLElement;

export interface LocationContainerSettings {
  latitude: number;
  longitude: number;
  locations: Array<LocationData>;
  zoom?: number;
  focusedZoom?: number;
  focusedAreaZoom?: number;
  displaySearch?: boolean;
  mapProvider?: MapsWrapperInterface | null;
  searchProvider?: SearchProvider | null;
  paginationProvider?: PaginationProvider | AdvancedPaginationProvider | null;
  autocompleteProvider?: AutocompleteProvider | null;
  filters?: string[];
  icon?: Icon | null;
  clusterSettings?: MarkerClustererOptions;
  geolocateOnStart?: boolean;
  /** The options for the browser's geolocation, for example a timeout. */
  geolocationOptions?: PositionOptions;
  scrollToGeolocation?: boolean;
  focusOnClick?: boolean;
  focusOnHover?: boolean;
  focusOnHoverTimeout?: number;
  alwaysDisplayDistance?: boolean;
  templateDelimiters?: [string, string];
  preventDispatchingHtmlEvents?: boolean;
  customSorter?: (a: LocationData, b: LocationData) => number;
  customFilterer?: (location: LocationData, filters: string[]) => boolean;
  filterByDistance?:
    | {
        maxDistance: number;
        executeOnInitialGeolocation?: boolean;
      }
    | false;
  /**
   * Search countries and other large places as an area: keep the locations of that country or inside that place,
   * instead of the ones around its center. The map then shows the area of the results.
   */
  searchByArea?: boolean | SearchByAreaSettings;
  /** When clicking on a marker, show the location in the list too, even if it is on another page. */
  revealOnMarkerClick?: boolean;
  filterAutocompleteResults?:
    | {
        maxDistance: number;
      }
    | false;
  [key: string]: any;
}

export interface SearchByAreaSettings {
  /** The languages in which the `country` of the locations may be written. @default the page's language and English */
  languages?: string[];
}

export interface SearchOptions {
  /** Find any place, countries included, and return its `bounds`, its `country` and its `placeType`. */
  searchByArea?: boolean;
}

export interface SearchProvider {
  search: (searchFor: string, options?: SearchOptions) => Promise<SearchResult[]>;
  searchZip: (searchFor: string, options?: SearchOptions) => Promise<SearchResult[]>;
  /** Format this request's results. Without an argument, use the latest response. */
  getAutocompleteData: (results?: SearchResult[]) => AutocompleteResult[];
}

export interface SearchResult {
  latitude: number;
  longitude: number;
  name: string;
  originalInfo?: object;
  /** The area covered by the place, if the provider knows it. */
  bounds?: MapBounds;
  /** The country of the place, if the provider knows it. */
  country?: {
    /** ISO 3166-1 alpha-2 code */
    code: string;
    name?: string;
  };
  /**
   * What the place is, if the provider knows it. A postcode and a district count as a `city`. Without it, the size of
   * the `bounds` decides whether to search by area.
   */
  placeType?: 'country' | 'region' | 'city';
}

export interface MapBounds {
  north: number;
  south: number;
  east: number;
  west: number;
}

export interface AutocompleteResult {
  title: string;
  result: SearchResult;
  [key: string]: any;
}

export interface Position {
  coords: { latitude: number; longitude: number };
}
