import { __ARRAY__ } from '../enums/reserved-name.enum';
import { ValueType } from '../services/angular/models/value.type';

export interface PathSegmentInterface {
  pathKey: string | typeof __ARRAY__;
  pathKeyNormalized: string | typeof __ARRAY__;
  pathType: ValueType;
  /** Fixed index of the item, set only when its parent array mixes objects, arrays and values. */
  position?: number;
}
