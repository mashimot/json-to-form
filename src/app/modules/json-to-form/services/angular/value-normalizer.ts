import { getValueType, VALUE_TYPES } from './value-type';

export class ValueNormalizer {
  public static normalize(value: any): any {
    const type = getValueType(value);

    if (type === VALUE_TYPES.ARRAY) {
      return this.mergeArrayItems(value);
    }

    if (type === VALUE_TYPES.OBJECT || type === VALUE_TYPES.STRING) {
      return value;
    }

    return '';
  }

  public static mergeArrayItems(value: any[]): any[] {
    if (value.length === 0) return value;

    const [first] = value;

    const objectItems = value.filter((item) => getValueType(item) === VALUE_TYPES.OBJECT);
    const allObjects = value.every((item) => getValueType(item) === VALUE_TYPES.OBJECT);

    if (allObjects) {
      return [this.deepMergeAll(value)];
    }

    if (objectItems.length > 0) {
      return [this.deepMergeAll(objectItems)];
    }

    return [first];
  }

  private static deepMergeAll(objects: any[]): any {
    return objects.reduce((merged, obj) => this.deepMerge(merged, obj), {});
  }

  private static deepMerge(target: any, source: any): any {
    const output = Object.assign({}, target);

    if (this.isPlainObject(target) && this.isPlainObject(source)) {
      Object.keys(source).forEach((key) => {
        if (this.isPlainObject(source[key])) {
          output[key] = key in output ? this.deepMerge(output[key], source[key]) : source[key];
        } else {
          output[key] = source[key];
        }
      });
    }

    return output;
  }

  private static isPlainObject(item: any): boolean {
    return item && typeof item === 'object' && !Array.isArray(item);
  }
}
