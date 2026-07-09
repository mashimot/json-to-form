import { __ARRAY__ } from '@app/modules/json-to-form/enums/reserved-name.enum';
import { PathSegmentInterface } from '@app/modules/json-to-form/interfaces/path-segment.interface';
import { FormAccessorBuilder, FormStructure } from './form-accessor-builder';
import { VALUE_TYPES, ValueType, getValueType } from './value-type';
import { ValueNormalizer } from './value-normalizer';

export interface FormContext {
  key: string;
  value: any;
  currentValueType: ValueType | undefined;
  fullKeyPath: PathSegmentInterface['pathKey'][];
  currentFormStructure: FormStructure;
  previousValueType: ValueType | undefined;
  formStructureStack: FormStructure[];
  nameDotNotation: string;
  pathSegments: PathSegmentInterface[];
}

export function normalize(rows: (string | null)[][], mode: 'reuse' | 'enumerate' = 'reuse') {
  const mapping = new Map<string, string>();
  const used = new Set<string>();
  const counters = new Map<string, number>();

  const makeBase = (s: string) =>
    String(s)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_') || 'x';

  function getNameFor(keyLower: string) {
    if (mapping.has(keyLower)) return mapping.get(keyLower)!;

    const base = makeBase(keyLower);
    if (mode === 'reuse') {
      let name = base;
      let i = 0;
      while (used.has(name)) {
        i += 1;
        name = base + i;
      }
      mapping.set(keyLower, name);
      used.add(name);
      counters.set(base, (counters.get(base) || 0) + 1);
      return name;
    } else {
      const count = counters.get(base) || 0;
      const name = count === 0 ? base : base + count;
      mapping.set(keyLower, name);
      used.add(name);
      counters.set(base, count + 1);
      return name;
    }
  }

  const normalizedRows = rows.map((row) =>
    row.map((token) => (token === null ? token : getNameFor(String(token)))),
  );
  return { normalizedRows };
}

export abstract class JsonStructureProcessor {
  private names: (string | null)[][] = [];

  public process(
    object: { [key: string]: any },
    pathSegments: PathSegmentInterface[] = [],
    formStructureStack: FormStructure[] = [],
  ): string[] {
    if (pathSegments.length === 0) {
      this.names = [];
    }

    const results: string[] = [];

    for (const key in object) {
      const value = object[key];
      const normalizedValue = ValueNormalizer.normalize(value);
      const currentValueType = getValueType(normalizedValue);
      const mergedPathSegments = this.buildPathSegments(key, pathSegments, currentValueType);
      const fullKeyPath = mergedPathSegments.map((path) => path.pathKey);
      const fullKeyPathNormalized = mergedPathSegments.map((path) => path.pathKeyNormalized);
      const currentFormStructure = new FormAccessorBuilder(mergedPathSegments).formStructure();
      const nameDotNotation = this.buildNameDotNotation(fullKeyPathNormalized).join('.');

      const fullContext: FormContext = {
        key,
        value: normalizedValue,
        previousValueType: this.getPreviousValueType(mergedPathSegments),
        currentValueType: this.getCurrentValueType(mergedPathSegments),
        fullKeyPath,
        currentFormStructure,
        formStructureStack,
        nameDotNotation,
        pathSegments: mergedPathSegments,
      };

      results.push(this.handleContext(fullContext));
    }

    return results.filter((el) => el);
  }

  public abstract handleContext(context: FormContext): string;

  private buildNameDotNotation(name: (string | null)[]): string[] {
    return name.map((segment) => (segment === null ? 'At' : segment));
  }

  private buildPathSegments(
    currentKey: string,
    pathSegments: PathSegmentInterface[],
    currentValueType: ValueType,
  ): PathSegmentInterface[] {
    const isPreviousArray = this.getCurrentValueType(pathSegments) === VALUE_TYPES.ARRAY;
    const newPathSegment = {
      pathKey: isPreviousArray ? __ARRAY__ : currentKey,
      pathType: currentValueType,
    };

    const mergedPathSegments = [...pathSegments, newPathSegment];

    const fullKeyPath = mergedPathSegments.map((segment) => segment.pathKey);
    this.names.push(fullKeyPath);

    const { normalizedRows } = normalize(this.names, 'reuse');
    const lastNormalizedRow = normalizedRows[normalizedRows.length - 1];

    return mergedPathSegments.map((segment, index) => ({
      ...segment,
      pathKeyNormalized: lastNormalizedRow[index],
    }));
  }

  private getPreviousValueType(pathSegments: PathSegmentInterface[]): ValueType | undefined {
    return pathSegments?.[pathSegments.length - 2]?.pathType;
  }

  private getCurrentValueType(pathSegments: PathSegmentInterface[]): ValueType | undefined {
    return pathSegments?.[pathSegments.length - 1]?.pathType;
  }
}
