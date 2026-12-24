import { AutocompleteResult, LocationsMap, SearchResult } from '..';

export interface AutocompleteSetupSettings {
  searchByArea?: boolean;
  getResults: (query?: string) => Promise<AutocompleteResult[]>;
  input: HTMLInputElement | null;
  onSelect: (selected: SearchResult) => any | void;
}

export interface AutocompleteProvider {
  parent: LocationsMap | null;
  input: HTMLInputElement | null;

  setParent: (parent: LocationsMap) => this;
  setup: (settings: AutocompleteSetupSettings) => any;
  getResults?: (query?: string) => Promise<AutocompleteResult[]>;
  /** Open the suggestions of a query. With `results`, show these instead of searching for them again. */
  start?: (query?: string, results?: AutocompleteResult[]) => void;
  /** Close the message that nothing was found, but not the suggestions. */
  closeNoResults?: () => void;
  /** Close the suggestions, and forget the ones and the choice that are still loading: something else replaces them. */
  cancelPending?: () => void;
}
