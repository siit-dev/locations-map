import { AutocompleteResult, LocationsMap, AutocompleteProvider, AutocompleteSetupSettings } from '..';
import autoComplete from '@tarekraafat/autocomplete.js';
import type { AutoCompleteConfig } from '../types/autocomplete-config';

declare global {
  interface ElementEventMap {
    selection: CustomEvent<{
      event: Event;
      query: string;
      matches: any[];
      selection: {
        index: number;
        key: string;
        match: string;
        value: Record<string, any>;
      };
    }>;
  }
}

export const defaultSettings: Partial<AutoCompleteConfig> = {
  threshold: 3,
  debounce: 300,
  diacritics: true,
  searchEngine: () => true,
  resultsList: {
    maxResults: 10,
  },
  resultItem: {
    element: (source: HTMLElement, data: any) => {
      source.textContent = String(data.value.title);
    },
  },
};

export default class Autocomplete implements AutocompleteProvider {
  parent: LocationsMap | null = null;
  input: HTMLInputElement | null = null;
  autocomplete?: any = null;
  protected settings: Partial<AutoCompleteConfig>;
  protected resultLoader?: AutocompleteSetupSettings['getResults'];
  protected knownResults?: AutocompleteResult[];
  private suggestionsRequest = 0;

  constructor(settings: Partial<AutoCompleteConfig> = {}) {
    this.settings = {
      ...defaultSettings,
      ...settings,
    };
  }

  setParent = (parent: LocationsMap): this => {
    this.parent = parent;
    return this;
  };

  setup = ({ getResults, input, onSelect }: AutocompleteSetupSettings): this => {
    this.resultLoader = getResults;
    this.input = input;
    if (!this.input) {
      throw new Error('Autocomplete input is not defined');
    }

    this.input.autocomplete = 'off';

    this.autocomplete = new autoComplete({
      data: {
        src: async (query?: string) => {
          if (this.knownResults) return this.knownResults;
          const request = ++this.suggestionsRequest;
          let suggestions: AutocompleteResult[] = [];
          let failure: { error: unknown } | undefined;
          try {
            suggestions = (await this.resultLoader?.(query)) || [];
          } catch (error) {
            failure = { error };
          }
          // Nobody waits for this answer anymore. autoComplete.js prints the list again for every answer it gets, which
          // would take a chosen suggestion away or open the closed list, so it gets none.
          if (request !== this.suggestionsRequest) return new Promise<never>(() => undefined);
          if (failure) this.reportFailure(failure.error, query, true);
          return suggestions;
        },
        keys: ['title'],
        cache: false,
      },
      selector: () => this.input,
      ...this.settings,
    });

    // Another text, also one too short for suggestions, ends the search for the ones before, and so does a choice.
    this.input.addEventListener('input', () => this.suggestionsRequest++);
    this.input.addEventListener('selection', () => this.suggestionsRequest++);

    // autoComplete.js keeps its selection when the suggestions close or change. Enter or Tab would then apply a
    // suggestion which isn't selected anymore, or not even visible.
    this.input.addEventListener('close', () => (this.autocomplete.cursor = -1));
    this.input.addEventListener('results', () => input?.setAttribute('aria-activedescendant', ''));

    this.input.addEventListener('selection', event => {
      // The message that nothing was found can be an item of the list too.
      const { value } = event.detail.selection;
      if (value) onSelect(value.result);
    });

    return this;
  };

  protected reportFailure = (error: unknown, searchValue = '', isSuggestion: boolean): void => {
    this.parent?.dispatchEvent('searchFailed', { detail: { searchValue, error, isSuggestion } });
  };

  getResults = async (query?: string): Promise<AutocompleteResult[]> => {
    const normalizedQuery = this.settings.query && query !== undefined ? this.settings.query(query) : query;
    return (await this.resultLoader?.(normalizedQuery)) || [];
  };

  start = (query?: string, results?: AutocompleteResult[]): void => {
    // autoComplete.js asks for the results at once, before this method returns.
    this.knownResults = results;
    this.autocomplete?.start?.(query);
    this.knownResults = undefined;
  };

  closeNoResults = (): void => {
    if (this.autocomplete?.feedback?.results?.length === 0) this.autocomplete.close();
  };
}
