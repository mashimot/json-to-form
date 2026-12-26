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

  /**
   * Items that are all alike are reduced to a single one, used as the model of the list.
   * A mixed array is kept as it is, because each position has its own structure.
   */
  public static mergeArrayItems(value: any[]): any[] {
    if (this.isMixedArray(value)) return value;

    const items = value.filter((item) => item !== null);
    if (items.length === 0) return value.slice(0, 1);

    if (items.every((item) => this.isPlainObject(item))) return [this.deepMergeAll(items)];
    if (items.every((item) => Array.isArray(item)))
      if (items.every((item) => Array.isArray(item))) {
        return [items.reduce((all, item) => this.mergeArrays(all, item))];
      }

    return [items[0]];
  }

  /** Whether the array holds more than one of: objects, arrays and simple values. */
  public static isMixedArray(value: unknown): boolean {
    if (!Array.isArray(value)) return false;

    const structures = value
      .filter((item) => item !== null)
      .map((item) =>
        Array.isArray(item) ? 'array' : typeof item === 'object' ? 'object' : 'value',
      );

    return new Set(structures).size > 1;
  }

  /** Lists are joined; mixed arrays are merged position by position. */
  private static mergeArrays(a: any[], b: any[]): any[] {
    if (!this.isMixedArray([...a, ...b])) return [...a, ...b];

    const longest = a.length >= b.length ? a : b;
    return longest.map((_, index) => {
      const [left, right] = [a[index], b[index]];
      if (this.isPlainObject(left) && this.isPlainObject(right)) return this.deepMerge(left, right);
      if (Array.isArray(left) && Array.isArray(right)) return this.mergeArrays(left, right);
      return left ?? right;
    });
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
        } else if (Array.isArray(source[key]) && Array.isArray(output[key])) {
          output[key] = this.mergeArrays(output[key], source[key]);
        } else if (source[key] !== null || !(key in output)) {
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
