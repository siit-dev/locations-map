import { ListOptions } from 'list.js';
import { LocationsMap } from '..';

export interface PaginationSettings extends ListOptions {
  [key: string]: unknown;
}

export interface PaginationProvider {
  parent: LocationsMap | null;

  setParent: (parent: LocationsMap) => this;
  paginate: () => void;
  clear: () => void;
  /** Turn to the page of an item, by its index in the filtered locations. */
  goToItem?: (index: number) => void;
}

export type { AdvancedPaginationProvider } from './AdvancedPaginationProvider';
export type { AdvancedPagination, AdvancedPaginationSettings } from './AdvancedPagination';
