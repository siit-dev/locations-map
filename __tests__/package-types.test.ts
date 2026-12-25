import path from 'path';
import ts from 'typescript';

const root = path.resolve(__dirname, '..');

/** Compile a file which imports the built package by its name, and return the errors. */
const getErrors = (
  fileName: string,
  code: string,
  module: ts.ModuleKind,
  moduleResolution: ts.ModuleResolutionKind,
) => {
  const file = path.join(root, fileName);
  const options: ts.CompilerOptions = {
    module,
    moduleResolution,
    target: ts.ScriptTarget.ES2022,
    strict: true,
    skipLibCheck: true,
    noEmit: true,
    types: [],
  };
  const host = ts.createCompilerHost(options);
  const { fileExists, getSourceFile } = host;
  host.fileExists = name => name === file || fileExists(name);
  host.getSourceFile = (name, languageVersion, ...rest) =>
    name === file ? ts.createSourceFile(name, code, languageVersion) : getSourceFile(name, languageVersion, ...rest);
  return ts
    .getPreEmitDiagnostics(ts.createProgram([file], options, host))
    .map(({ messageText }) => ts.flattenDiagnosticMessageText(messageText, ' '));
};

// The assignment to a number has to fail: it shows that the class has its types and isn't "any".
const usage = `
const map = new LocationsMap({} as ConstructorParameters<typeof LocationsMap>[0]);
new FranceGovSearchProvider({ type: 'street' });
export const wrong: number = map;
`;
const esm = `import LocationsMap, { FranceGovSearchProvider } from '@smartimpact-it/locations-map';${usage}`;
const commonJs = `import library = require('@smartimpact-it/locations-map');
const { default: LocationsMap, FranceGovSearchProvider } = library;${usage}`;

it.each([
  ['a bundler', 'consumer.ts', esm, ts.ModuleKind.ESNext, ts.ModuleResolutionKind.Bundler],
  ['an import in Node.js', 'consumer.mts', esm, ts.ModuleKind.NodeNext, ts.ModuleResolutionKind.NodeNext],
  ['a require in Node.js', 'consumer.cts', commonJs, ts.ModuleKind.NodeNext, ts.ModuleResolutionKind.NodeNext],
])('has types for %s', (_, fileName, code, module, moduleResolution) => {
  expect(getErrors(fileName, code, module, moduleResolution)).toEqual([
    "Type 'LocationsMap' is not assignable to type 'number'.",
  ]);
});
