import { jsonToTsInterface } from './json-to-interface';

describe('jsonToTsInterface', () => {
  const lines = (...content: string[]) => content.join('\n') + '\n';

  it('merges the objects of a mixed array into one interface with optional fields', () => {
    const json = {
      userId: 1,
      id: 1,
      title: 'delectus aut autem',
      completed: false,
      favorites_ornstars: ['oie', { name: 'casid hay' }, { surname: 'woo' }],
    };

    expect(jsonToTsInterface(json, 'pokedex')).toBe(
      lines(
        'export interface Pokedex {',
        '    userId:             number;',
        '    id:                 number;',
        '    title:              string;',
        '    completed:          boolean;',
        '    favorites_ornstars: Array<FavoritesOrnstarsClass | string>;',
        '}',
        '',
        'export interface FavoritesOrnstarsClass {',
        '    name?:    string;',
        '    surname?: string;',
        '}',
      ),
    );
  });

  it('keeps a field required when every item has it, and unions its types', () => {
    const json = {
      users: [
        { id: 1, tag: null },
        { id: 'a', tag: 'x' },
        { id: 2, tag: 'y' },
      ],
    };

    expect(jsonToTsInterface(json)).toBe(
      lines(
        'export interface Root {',
        '    users: Users[];',
        '}',
        '',
        'export interface Users {',
        '    id:  number | string;',
        '    tag: string | null;',
        '}',
      ),
    );
  });

  it('handles nested, mixed and empty arrays', () => {
    const json = { matrix: [[1], ['a']], empty: [], nested: [[{ a: 1 }], [{ b: 2 }]] };
    const result = jsonToTsInterface(json);

    expect(result).toContain('matrix: Array<number | string>[];');
    expect(result).toContain('empty:  unknown[];');
    expect(result).toContain('nested: Nested[][];');
    expect(result).toContain('    a?: number;\n    b?: number;');
  });

  it('reuses equal shapes and renames different shapes that share a key', () => {
    const json = {
      home: { address: { zip: 1 } },
      work: { address: { zip: 2 } },
      shop: { address: { street: 'x' } },
    };
    const result = jsonToTsInterface(json);

    expect(result.match(/export interface Address /g)?.length).toBe(1);
    expect(result).toContain('address: ShopAddress;');
    expect(result).toContain('export interface ShopAddress {\n    street: string;');
  });

  it('quotes invalid identifiers and does not shadow built-in types', () => {
    const result = jsonToTsInterface({ 'first-name': 'a', array: { x: 1 } });

    expect(result).toContain('"first-name": string;');
    expect(result).toContain('export interface RootArray {');
  });
});
