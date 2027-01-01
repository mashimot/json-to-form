import { camelCasedString } from '@app/shared/utils/string.utils';
import { removeAccents } from '../unique-name';
import { PathSegmentInterface } from '../../interfaces/path-segment.interface';
import { VALUE_TYPES, ValueType } from './value-type';

export function getParentType(
  segments: PathSegmentInterface[],
  index: number = segments.length - 1,
): ValueType | undefined {
  return segments[index]?.position === undefined
    ? segments[index - 1]?.pathType
    : VALUE_TYPES.OBJECT;
}

export interface Accessors {
  methodName: string;
  params: string[];
  index: string;
  lastParam?: string;
  lastIndexParam: string;
  path: string[];
  reactiveFormType: string;
  paramCounter: number;
}

export interface FormStructure extends Accessors, MethodFromKeypath {
  attributeName: string;
  pathSegments: (string | null)[];
  index: string;
  previousValueType: string | undefined;
  currentValueType?: string;
}

export interface MethodFromKeypath {
  getter: {
    name: string;
    call: string;
    withReturn: string;
  };
  creator: {
    name: string;
    call: string;
    withReturn: (content: string[], itemType?: string) => string;
  };
}

export function creatorParam(reactiveFormType: string): 'value' | 'item' {
  return reactiveFormType === 'FormControl' ? 'value' : 'item';
}

export class CodeTemplateGenerator {
  public static createTemplate(
    name: string,
    reactiveFormType: string,
    content: string[] = [],
    itemType: string = 'any',
  ): string[] {
    const param = creatorParam(reactiveFormType);

    return [
      `${name}(${param}?: ${itemType}): ${reactiveFormType} {`,
      `  return ${content.join('\n')};`,
      `}`,
    ];
  }
}

export function quoteKey(key: string): string {
  return `'${key.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

export class FormAccessorBuilder {
  constructor(private mergePathSegments: PathSegmentInterface[] = []) {}

  private readonly REACTIVE_FORM_TYPE_MAP: Record<string, string> = {
    array: 'FormArray',
    object: 'FormGroup',
    string: 'FormControl',
  };

  private get pathKeySegments(): (string | null)[] {
    return this.mergePathSegments.map((path) => path.pathKey);
  }

  private get previousValueType(): ValueType | undefined {
    return getParentType(this.mergePathSegments);
  }

  private get currentValueType(): ValueType | undefined {
    return this.mergePathSegments?.[this.mergePathSegments.length - 1]?.pathType;
  }

  private generateMethodFromKeypath(): MethodFromKeypath {
    const { methodName, params, path, reactiveFormType } = this.buildAccessors();

    const capitalized = this.capitalize(methodName);
    const uncapitalized = this.uncapitalize(methodName);

    const hasParams = params.length > 0;
    const accessorName = hasParams ? `get${capitalized}` : `get ${uncapitalized}`;

    const createFunctionName = `create${capitalized}`;

    return {
      getter: {
        name: accessorName,
        call: hasParams ? this.buildFunctionCall(accessorName, params) : uncapitalized,
        withReturn: this.buildGetterWithReturn(accessorName, params, path, reactiveFormType),
      },
      creator: {
        name: createFunctionName,
        call: this.buildFunctionCall(createFunctionName, []),
        withReturn: (content: string[], itemType?: string) =>
          CodeTemplateGenerator.createTemplate(
            createFunctionName,
            reactiveFormType,
            content,
            itemType,
          ).join('\n'),
      },
    };
  }

  private buildGetterWithReturn(
    name: string,
    params: string[],
    pathArray: string[],
    reactiveFormType: string,
  ): string {
    const paramListTyped = params.map((p) => `${p}:number`).join(', ');

    return [
      `${name}(${paramListTyped}): ${reactiveFormType} {`,
      `return this.f.get([${pathArray.join(', ')}]) as ${reactiveFormType};`,
      `}`,
    ].join('\n');
  }

  private buildAccessors(): Accessors {
    const suffixArray = 'At';
    const indexerPrefix = 'index';
    const reactiveFormType = this.resolveReactiveType();

    const methodName = this.uncapitalize(
      this.mergePathSegments
        .map((segment, index) => {
          if (index - 1 >= 0) {
            const previousType = getParentType(this.mergePathSegments, index);
            return previousType === VALUE_TYPES.ARRAY ? suffixArray : segment.pathKeyNormalized;
          }

          return segment.pathKeyNormalized;
        })
        .map((value) => this.capitalize(value as string))
        .join(''),
    );

    const { path, paramCounter } = this.mergePathSegments.reduce(
      (acc, item: PathSegmentInterface, index: number) => {
        if (index >= 0) {
          const previousType = getParentType(this.mergePathSegments, index);
          if (previousType === VALUE_TYPES.ARRAY) {
            acc.path.push(`${indexerPrefix}${acc.paramCounter}`);
            acc.paramCounter++;
          } else {
            acc.path.push(item.position === undefined ? quoteKey(item.pathKey as string) : `${item.position}`);
          }
        }

        return acc;
      },
      { path: [] as string[], paramCounter: 0 },
    );

    const paramList = [...Array(paramCounter).keys()].map((index) => `${indexerPrefix}${index}`);

    return {
      methodName,
      params: paramList,
      index: path?.[path.length - 1],
      lastIndexParam:
        this.currentValueType === VALUE_TYPES.ARRAY ? `${indexerPrefix}${paramCounter}` : '',
      path: path,
      reactiveFormType,
      paramCounter,
    };
  }

  private getAttributeName(suffix: number = 1): string {
    const baseName = camelCasedString(removeAccents(this.pathKeySegments.join('.')), true);
    const name = suffix > 0 ? `${baseName}${suffix}` : baseName;

    return /^[a-z]/i.test(name) ? name : `item${name}`;
  }

  public formStructure(): FormStructure {
    const accessors = this.buildAccessors();

    return {
      ...accessors,
      attributeName: this.getAttributeName(accessors.paramCounter),
      pathSegments: this.pathKeySegments,
      previousValueType: this.previousValueType,
      currentValueType: this.currentValueType,
      ...this.generateMethodFromKeypath(),
    };
  }

  private resolveReactiveType(): string {
    return this.REACTIVE_FORM_TYPE_MAP[this.currentValueType!] ?? '';
  }

  private buildFunctionCall(name: string, params: string[]): string {
    return `${name}(${params.join(', ')})`;
  }

  private capitalize(str: string): string {
    return str.charAt(0).toUpperCase() + str.slice(1);
  }

  private uncapitalize(str: string): string {
    return str.charAt(0).toLowerCase() + str.slice(1);
  }
}
