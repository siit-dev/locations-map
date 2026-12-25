// TypeScript reads "index.d.ts" as CommonJS, whose default import would be the whole module instead of the class.
export * from './index.js';
export { LocationsMap as default } from './index.js';
