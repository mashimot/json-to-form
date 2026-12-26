import { PathSegmentInterface } from '../interfaces/path-segment.interface';
import { getValueType, VALUE_TYPES } from './angular/value-type';

const RULE_WORDS = /(^|\|)\s*(required|nullable|email)\s*(\||$)/;
const RULES_WITH_PARAMS = /(^|\|)\s*(html|min|max|in|between_length|unique|date_format):/;
const NUMBER_RULES = /(^|\|)\s*(html:number|integer|numeric|number)\s*(\||$)/;
const BOOLEAN_RULES = /(^|\|)\s*boolean\s*(\||$)/;
const NULLABLE_RULE = /(^|\|)\s*nullable\s*(\||$)/;

export interface SchemaField {
  node: SchemaNode;
  optional: boolean;
}

/**
 * Every shape a value was seen with. A node can hold several at once
 * (e.g. `["a", { "b": 1 }]` yields items with a primitive and an object).
 * A node with none of them is unknown, like the items of an empty array.
 */
export interface SchemaNode {
  primitives: Set<string>;
  fields?: Map<string, SchemaField>;
  /** Every item of the list merged into one. */
  items?: SchemaNode;
  /** The same items kept by index, for lists whose positions have different structures. */
  positions?: SchemaField[];
  /** Whether an empty string was seen. */
  hasBlank?: boolean;
}

export interface ResolvedField {
  node: SchemaNode;
  isRequired: boolean;
}

/** Whether the string describes validations (`required|min:3`) instead of being sample data. */
export function isRuleString(value: unknown): value is string {
  return typeof value === 'string' && (RULE_WORDS.test(value) || RULES_WITH_PARAMS.test(value));
}

export function inferSchema(value: unknown): SchemaNode {
  const type = getValueType(value);

  if (type === VALUE_TYPES.ARRAY) {
    const nodes = (value as unknown[]).map(inferSchema);
    return {
      ...emptyNode(),
      items: nodes.reduce(mergeSchemas, emptyNode()),
      positions: nodes.map((node) => ({ node, optional: false })),
    };
  }

  if (type === VALUE_TYPES.OBJECT) {
    const fields = new Map(
      Object.entries(value as object).map(([key, child]): [string, SchemaField] => [
        key,
        { node: inferSchema(child), optional: false },
      ]),
    );
    return { ...emptyNode(), fields };
  }

  if (isRuleString(value)) return { primitives: typesFromRules(value) };

  return { primitives: new Set([type]), hasBlank: value === '' };
}

export function mergeSchemas(a: SchemaNode, b: SchemaNode): SchemaNode {
  return {
    primitives: new Set([...a.primitives, ...b.primitives]),
    fields: a.fields && b.fields ? mergeFields(a.fields, b.fields) : (a.fields ?? b.fields),
    items: a.items && b.items ? mergeSchemas(a.items, b.items) : (a.items ?? b.items),
    positions:
      a.positions && b.positions
        ? mergePositions(a.positions, b.positions)
        : (a.positions ?? b.positions),
    hasBlank: a.hasBlank || b.hasBlank,
  };
}

/**
 * Finds a field by its path. It is required when it was filled in every item where it could
 * appear; the fields of an optional group are optional too. Each item of a list counts on its
 * own, since the list may be empty.
 */
export function resolveField(
  schema: SchemaNode,
  pathSegments: PathSegmentInterface[],
): ResolvedField | undefined {
  let node: SchemaNode | undefined = schema;
  let isPresent = true;

  for (const [index, { pathKey, position }] of pathSegments.entries()) {
    if (pathKey === null) {
      node = node.items;
      isPresent = true;
    } else {
      const isGroupOptional = pathSegments[index - 1]?.pathKey !== null && node.primitives.size > 0;
      const field: SchemaField | undefined =
        position === undefined ? node.fields?.get(pathKey) : node.positions?.[position];

      isPresent = isPresent && !isGroupOptional && !field?.optional;
      node = field?.node;
    }

    if (!node) return undefined;
  }

  return {
    node,
    isRequired: isPresent && !node.hasBlank && !node.primitives.has(VALUE_TYPES.NULL),
  };
}

/** Whether every value seen, apart from null, was an object (`fields`) or a list (`items`). */
export function holdsOnly(node: SchemaNode | undefined, structure: 'fields' | 'items'): boolean {
  if (!node?.[structure]) return false;

  return !(node.fields && node.items) && simpleTypes(node).length === 0;
}

/** The simple types seen in a node, apart from null. */
export function simpleTypes(node: SchemaNode): string[] {
  return [...node.primitives].filter((type) => type !== VALUE_TYPES.NULL).sort();
}

function typesFromRules(rules: string): Set<string> {
  const type = NUMBER_RULES.test(rules)
    ? VALUE_TYPES.NUMBER
    : BOOLEAN_RULES.test(rules)
      ? VALUE_TYPES.BOOLEAN
      : VALUE_TYPES.STRING;

  return new Set(NULLABLE_RULE.test(rules) ? [type, VALUE_TYPES.NULL] : [type]);
}

function mergePositions(a: SchemaField[], b: SchemaField[]): SchemaField[] {
  const longest = a.length >= b.length ? a : b;

  return longest.map((field, index) =>
    a[index] && b[index]
      ? {
          node: mergeSchemas(a[index].node, b[index].node),
          optional: a[index].optional || b[index].optional,
        }
      : { ...field, optional: true },
  );
}

/** A field missing from either side becomes optional. */
function mergeFields(
  a: Map<string, SchemaField>,
  b: Map<string, SchemaField>,
): Map<string, SchemaField> {
  const merged = new Map<string, SchemaField>();

  for (const key of new Set([...a.keys(), ...b.keys()])) {
    const left = a.get(key);
    const right = b.get(key);

    merged.set(
      key,
      left && right
        ? {
            node: mergeSchemas(left.node, right.node),
            optional: left.optional || right.optional,
          }
        : { node: (left ?? right)!.node, optional: true },
    );
  }

  return merged;
}

function emptyNode(): SchemaNode {
  return { primitives: new Set() };
}
