import path from 'path';
import ts from 'typescript';

/** The type errors of a page that uses the library. Jest compiles the other tests without checking their types. */
const getTypeErrors = (code: string): string[] => {
  const file = path.resolve(__dirname, '../src/page.ts');
  const options: ts.CompilerOptions = {
    noEmit: true,
    strict: true,
    skipLibCheck: true,
    esModuleInterop: true,
    target: ts.ScriptTarget.ES2020,
    module: ts.ModuleKind.ES2020,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    types: ['node', 'google.maps', 'markerclustererplus'],
  };
  const host = ts.createCompilerHost(options);
  const { fileExists, getSourceFile } = host;
  host.fileExists = name => name === file || fileExists(name);
  host.getSourceFile = (name, ...rest) =>
    name === file ? ts.createSourceFile(name, code, options.target!) : getSourceFile(name, ...rest);
  const program = ts.createProgram([file], options, host);
  return program
    .getSemanticDiagnostics(program.getSourceFile(file))
    .map(({ messageText }) => ts.flattenDiagnosticMessageText(messageText, '\n'));
};

it('declares the details of the failed geolocation', () => {
  const read = (type: string, name: string) => `
    import './index';
    declare const event: ElementEventMap['geolocationFailed.locationsMap'];
    const value: ${type} = event.detail.${name};
    export default value;
  `;
  expect(getTypeErrors(read('boolean', 'isAutomatic'))).toEqual([]);
  expect(getTypeErrors(read('boolean', 'isUnknown'))).toHaveLength(1);
}, 30000);
