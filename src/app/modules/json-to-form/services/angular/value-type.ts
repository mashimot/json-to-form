import { typeMap } from '../../constants/type-map.constant';

export const VALUE_TYPES = {
  BOOLEAN: 'boolean',
  NUMBER: 'number',
  STRING: 'string',
  FUNCTION: 'function',
  ARRAY: 'array',
  DATE: 'date',
  REGEXP: 'regExp',
  OBJECT: 'object',
  ERROR: 'error',
  NULL: 'null',
  UNDEFINED: 'undefined',
} as const;

export type ValueType = (typeof VALUE_TYPES)[keyof typeof VALUE_TYPES];

export function getValueType(value: unknown): ValueType {
  const rawType = Object.prototype.toString.call(value);
  const typeofValue = typeof value;

  if (typeofValue === VALUE_TYPES.OBJECT || typeofValue === VALUE_TYPES.FUNCTION) {
    return typeMap[rawType] ?? (typeofValue as ValueType);
  }

  return typeofValue as ValueType;
}
