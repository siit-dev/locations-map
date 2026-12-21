import { LocationsMap } from '..';

export abstract class AdvancedPaginationProvider {
  parent: LocationsMap | null = null;
  target: HTMLElement | null = null;

  abstract setParent: (parent: LocationsMap) => this;
  abstract setTarget: (target: HTMLElement) => this;
  abstract update: () => this;
  abstract clear: () => this;

  /**
   * Turn to the page of an item, by its index in the filtered locations. Not abstract, for the providers created
   * before it existed.
   */
  goToItem(_index: number): void {}
}
