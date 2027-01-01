import { VALUE_TYPES } from './angular/value-type';
import { PathSegmentInterface } from '../interfaces/path-segment.interface';
import { numberedName, pascalCase } from './unique-name';
import { inferSchema, resolveField, SchemaField, SchemaNode, simpleTypes } from './json-schema';

const INDENT = ' '.repeat(4);
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
const RESERVED_NAMES = [
  ...['Array', 'Boolean', 'Date', 'Number', 'Object', 'String'],
  ...['AsyncPipe', 'Component', 'Input', 'JsonPipe', 'NgFor', 'NgIf', 'OnInit'],
  ...['FormArray', 'FormBuilder', 'FormControl', 'FormGroup', 'ReactiveFormsModule', 'Validators'],
];

export function jsonToTsInterface(json: unknown, rootName = 'Root'): string {
  return new JsonInterface(json, rootName).code;
}

export class JsonInterface {
  public readonly schema: SchemaNode;
  public readonly code: string;
  public readonly rootName: string;

  private readonly reservedNames: Set<string>;
  private readonly types = new Map<SchemaNode, string>();
  private readonly interfaces = new Map<string, string>();
  private readonly signatures = new Map<string, string>();
  private rootFieldNames = new Set<string>();

  constructor(json: unknown, rootName = 'Root') {
    this.schema = inferSchema(json);
    this.reservedNames = new Set([...RESERVED_NAMES, `${pascalCase(rootName)}Component`]);
    this.rootFieldNames = new Set(
      siblingNames(this.schema.fields ?? new Map()).values(),
    );
    this.rootName = this.addInterface(pascalCase(rootName), this.schema.fields ?? new Map());
    this.code = [...this.interfaces.values()].join('\n\n') + '\n';
  }

  public get names(): string[] {
    return [...this.interfaces.keys()];
  }

  public typeAt(pathSegments: PathSegmentInterface[]): string {
    if (pathSegments.some(({ position }) => position !== undefined)) return 'any';

    const node = resolveField(this.schema, pathSegments)?.node;
    const type = node && this.types.get(node);

    return !type || type === 'unknown' || type === VALUE_TYPES.NULL ? 'any' : type;
  }

  private addInterface(baseName: string, fields: Map<string, SchemaField>, parent = ''): string {
    const signature = fieldsSignature(fields);
    const name = this.resolveName(baseName, signature, parent);

    if (!this.interfaces.has(name)) this.interfaces.set(name, '');
    this.signatures.set(name, signature);

    const names = siblingNames(fields);
    const rows = [...fields].map(([key, { node, optional }]) => ({
      label: `${IDENTIFIER.test(key) ? key : JSON.stringify(key)}${optional ? '?' : ''}:`,
      type: this.typeOf(node, names.get(key)!, name),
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
      types.push(this.arrayOf(node.items, key, parent));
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

  private resolveName(baseName: string, signature: string, parent: string): string {
    const isAvailable = (name: string) =>
      !this.reservedNames.has(name) &&
      (!this.signatures.has(name) || this.signatures.get(name) === signature);
    const isNested = !!parent && parent !== this.interfaces.keys().next().value;
    const isTaken = isNested && this.rootFieldNames.has(baseName) && !this.signatures.has(baseName);

    if (!isTaken && isAvailable(baseName)) return baseName;

    return numberedName(`${parent}${baseName}`, isAvailable);
  }
}

function siblingNames(fields: Map<string, SchemaField>): Map<string, string> {
  const used = new Set<string>();

  return new Map(
    [...fields.keys()].map((key): [string, string] => {
      const name = numberedName(pascalCase(key), (candidate) => !used.has(candidate));
      used.add(name);
      return [key, name];
    }),
  );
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
