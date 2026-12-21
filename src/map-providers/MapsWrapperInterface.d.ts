import { GoogleIcon } from '..';
import { Icon, LocationData, MapBounds } from '../types/interfaces';
import LocationsMap from '../LocationsMap';

export interface MapPositionInterface {
  latitude: number;
  longitude: number;
}

export interface MapMarkerInterface extends MapPositionInterface {
  icon?: string;
  popup?: string;
  location?: LocationData;
}

export interface MapSettingsInterface {
  latitude?: number;
  longitude?: number;
  zoom?: number;
  icon?: Icon | L.IconOptions | GoogleIcon | null;
  [key: string]: any;
}

export default interface MapsWrapperInterface {
  map?: any;
  mapMarkers?: any[];
  parent?: LocationsMap | null;

  initializeMap: (elementId?: string, settings?: MapSettingsInterface) => Promise<any>;
  setParent: (parent: LocationsMap) => this;
  addMapMarkers: (markers: MapMarkerInterface[]) => this;
  addMarkerHoverCallback: (fn: (e: any) => void) => this;
  addMarkerClickCallback: (fn: (marker: MapMarkerInterface) => void) => this;
  filterMarkers(fn: (marker: MapMarkerInterface) => boolean): this;
  highlightMapMarker: (marker: MapMarkerInterface) => this;
  unhighlightMarkers: () => this;

  panTo: (position: MapPositionInterface, zoom?: number | null) => this;
  setZoom: (zoom: number) => this;

  /**
   * Zoom to the bounds of the map markers
   */
  zoomToContent: () => this;

  /**
   * Show the whole bounds on the map. Optional, for the providers created before it existed.
   */
  fitBounds?: (bounds: MapBounds) => this;

  displayMarkerTooltip: (marker: MapMarkerInterface, content: string) => this;
  closeMarkerTooltip: () => this;
}
