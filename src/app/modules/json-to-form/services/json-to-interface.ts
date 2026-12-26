import { VALUE_TYPES } from './angular/value-type';
import { PathSegmentInterface } from '../interfaces/path-segment.interface';
import { inferSchema, resolveField, SchemaField, SchemaNode, simpleTypes } from './json-schema';

const INDENT = ' '.repeat(4);
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
/** Built-in types and the names imported by the generated component. */
const RESERVED_NAMES = [
  ...['Array', 'Boolean', 'Date', 'Number', 'Object', 'String'],
  ...['AsyncPipe', 'Component', 'Input', 'JsonPipe', 'NgFor', 'NgIf', 'OnInit'],
  ...['FormArray', 'FormBuilder', 'FormControl', 'FormGroup', 'ReactiveFormsModule', 'Validators'],
];
const IRREGULAR_SINGULARS: Record<string, string> = {
  children: 'child',
  cookies: 'cookie',
  movies: 'movie',
  people: 'person',
  series: 'series',
};

export function jsonToTsInterface(json: unknown, rootName = 'Root'): string {
  return new JsonInterface(json, rootName).code;
}

/** The interfaces of a JSON, and the type of each one of its fields. */
export class JsonInterface {
  public readonly schema: SchemaNode;
  public readonly code: string;
  public readonly rootName: string;

  private readonly reservedNames: Set<string>;
  private readonly types = new Map<SchemaNode, string>();
  /** Interface name -> source code, parents before children. */
  private readonly interfaces = new Map<string, string>();
  private readonly signatures = new Map<string, string>();

  constructor(json: unknown, rootName = 'Root') {
    this.schema = inferSchema(json);
    this.reservedNames = new Set([...RESERVED_NAMES, `${pascalCase(rootName)}Component`]);
    this.rootName = this.addInterface(pascalCase(rootName), this.schema.fields ?? new Map());
    this.code = [...this.interfaces.values()].join('\n\n') + '\n';
  }

  public get names(): string[] {
    return [...this.interfaces.keys()];
  }

  /**
   * Type of a field. It is `any` when the sample does not tell it, and inside mixed arrays,
   * because the interface does not describe each one of their positions.
   */
  public typeAt(pathSegments: PathSegmentInterface[]): string {
    if (pathSegments.some(({ position }) => position !== undefined)) return 'any';

    const node = resolveField(this.schema, pathSegments)?.node;
    const type = node && this.types.get(node);

    return !type || type === 'unknown' || type === VALUE_TYPES.NULL ? 'any' : type;
  }

  private addInterface(baseName: string, fields: Map<string, SchemaField>, parent = ''): string {
    const signature = fieldsSignature(fields);
    const name = this.resolveName(baseName, signature, parent);

    // Reserves the position, so that the parent is printed before its children.
    if (!this.interfaces.has(name)) this.interfaces.set(name, '');
    this.signatures.set(name, signature);

    const rows = [...fields].map(([key, { node, optional }]) => ({
      label: `${IDENTIFIER.test(key) ? key : JSON.stringify(key)}${optional ? '?' : ''}:`,
      type: this.typeOf(node, key, name),
    }));
    const width = Math.max(0, ...rows.map(({ label }) => label.length));
    const body = rows.map(({ label, type }) => `${INDENT}${label.padEnd(width)} ${type};`);

    this.interfaces.set(name, [`export interface ${name} {`, ...body, '}'].join('\n'));
    return name;
  }

  private typeOf(node: SchemaNode, key: string, parent: string): string {
    return this.unionOf(node, key, parent).join(' | ') || 'unknown';
  }

  private unionOf(node: SchemaNode, key: string, parent: string): string[] {
    const types: string[] = [];
    const primitives = simpleTypes(node);

    if (node.fields) {
      const isMixed = primitives.length > 0 || !!node.items;
      const name = `${pascalCase(key)}${isMixed ? 'Class' : ''}`;
      types.push(this.addInterface(name, node.fields, parent));
    }

    if (node.items) {
      types.push(this.arrayOf(node.items, singularize(key), parent));
    }

    types.push(...primitives);

    if (node.primitives.has(VALUE_TYPES.NULL)) {
      types.push(VALUE_TYPES.NULL);
    }

    this.types.set(node, types.join(' | '));

    return types;
  }

  private arrayOf(items: SchemaNode, key: string, parent: string): string {
    const types = this.unionOf(items, key, parent);

    return types.length > 1 ? `Array<${types.join(' | ')}>` : `${types[0] ?? 'unknown'}[]`;
  }

  /** Same name and shape reuses the interface; a different shape gets its own name. */
  private resolveName(baseName: string, signature: string, parent: string): string {
    const isAvailable = (name: string) =>
      !this.reservedNames.has(name) &&
      (!this.signatures.has(name) || this.signatures.get(name) === signature);

    if (isAvailable(baseName)) return baseName;

    const qualifiedName = `${parent}${baseName}`;
    let name = qualifiedName;
    for (let i = 2; !isAvailable(name); i++) {
      name = `${qualifiedName}${i}`;
    }
    return name;
  }
}

function fieldsSignature(fields: Map<string, SchemaField>): string {
  const entries = [...fields.keys()].sort().map((key) => {
    const { node, optional } = fields.get(key)!;
    return `${JSON.stringify(key)}${optional ? '?' : ''}:${nodeSignature(node)}`;
  });
  return `{${entries.join(',')}}`;
}

function nodeSignature(node: SchemaNode): string {
  return [
    ...[...node.primitives].sort(),
    ...(node.fields ? [fieldsSignature(node.fields)] : []),
    ...(node.items ? [`[${nodeSignature(node.items)}]`] : []),
  ].join('|');
}

function pascalCase(value: string): string {
  const name = value
    .split(/[^A-Za-z0-9]+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('');

  return /^[A-Za-z]/.test(name) ? name : `_${name}`;
}

/** Singularizes the last word of a key: `favorites_ornstars` -> `favorites_ornstar`. */
function singularize(key: string): string {
  return key.replace(/[A-Za-z][a-z]*$/, (word) => {
    const irregular = IRREGULAR_SINGULARS[word.toLowerCase()];
    if (irregular) return word.charAt(0) + irregular.slice(1);
    if (/[^aeiou]ies$/.test(word)) return word.replace(/ies$/, 'y');
    if (/(ss|sh|ch|x)es$/.test(word)) return word.slice(0, -2);
    if (/[^sui]s$/.test(word)) return word.slice(0, -1);
    return word;
  });
}
