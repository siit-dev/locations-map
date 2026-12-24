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
  protected isCancelled = false;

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
          if (this.isCancelled) return this.noAnswer();
          const request = ++this.suggestionsRequest;
          let suggestions: AutocompleteResult[] = [];
          let failure: { error: unknown } | undefined;
          try {
            suggestions = (await this.resultLoader?.(query)) || [];
          } catch (error) {
            failure = { error };
          }
          if (request !== this.suggestionsRequest) return this.noAnswer();
          if (failure) {
            this.reportFailure(failure.error, query, true);
            // The page can reset the form when it hears about the failure.
            if (request !== this.suggestionsRequest) return this.noAnswer();
          }
          return suggestions;
        },
        keys: ['title'],
        cache: false,
      },
      selector: () => this.input,
      ...this.settings,
    });

    this.allowStart();

    // Another text, also one too short for suggestions, ends the search for the ones before, and so do a choice and
    // the Escape key, which clears the text.
    this.input.addEventListener('input', () => {
      this.suggestionsRequest++;
      this.isCancelled = false;
    });
    this.input.addEventListener('clear', () => this.cancelPending());

    // autoComplete.js keeps its selection when the suggestions close or change. Enter or Tab would then apply a
    // suggestion which isn't selected anymore, or not even visible.
    this.input.addEventListener('close', () => (this.autocomplete.cursor = -1));
    this.input.addEventListener('results', () => input?.setAttribute('aria-activedescendant', ''));

    this.input.addEventListener('selection', event => {
      // The message that nothing was found can be an item of the list too, but not a choice.
      const { value } = event.detail.selection;
      if (!value) return;
      this.cancelPending();
      onSelect(value.result);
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

  /**
   * autoComplete.js asks for the suggestions some time after the last key, so also after a search that started in the
   * meantime. None are loaded until the client types again, or until something else calls `start()`.
   */
  cancelPending = (): void => {
    this.suggestionsRequest++;
    this.isCancelled = true;
    this.autocomplete?.close?.();
  };

  /** The page can open the suggestions itself, for example when the field gets the focus. */
  protected allowStart = (): void => {
    const { start } = this.autocomplete;
    this.autocomplete.start = (query?: string) => {
      if (!this.knownResults) this.isCancelled = false;
      start?.call(this.autocomplete, query);
    };
  };

  /**
   * Nobody waits for the answer to an outdated request. autoComplete.js prints the list again for every answer it gets,
   * which would take a chosen suggestion away, open the closed list or say that nothing was found, so it gets none.
   */
  protected noAnswer = (): Promise<never> => new Promise<never>(() => undefined);

  closeNoResults = (): void => {
    if (this.autocomplete?.feedback?.results?.length === 0) this.autocomplete.close();
  };
}
