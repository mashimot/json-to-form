import { camelCasedString, wrapLines } from '@shared/utils/string.utils';
import { AccessModifier } from '../../enums/reserved-name.enum';
import { PathSegmentInterface } from '../../interfaces/path-segment.interface';
import { holdsOnly, resolveField } from '../json-schema';
import { JsonInterface } from '../json-to-interface';
import { FormStructure } from './form-accessor-builder';
import { FormContext, JsonStructureProcessor } from './json-structure-processor';
import { VALUE_TYPES } from './value-type';
import { ValidatorRuleHelper } from './validator-rule-helper';

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

/** The JSON the form is built from: sample data or validation rules. */
export type FormRules = Record<string, unknown>;

export interface ReactiveDrivenOptions {
  formBuildMode?: FormOutputFormat;
}

/** The kinds of control: FormControl (string), FormGroup (object) and FormArray (array). */
type ControlType =
  | typeof VALUE_TYPES.STRING
  | typeof VALUE_TYPES.OBJECT
  | typeof VALUE_TYPES.ARRAY;

interface Wrapper {
  OPEN: string;
  CLOSE: string;
}

type OptionChoice = string | { id: number; mock: number };

/** A control of the form, with the controls inside it. */
interface ControlNode {
  key: string;
  type: ControlType;
  structure: FormStructure;
  path: PathSegmentInterface[];
  rules: string[];
  children: ControlNode[];
}

/** An expression of the generated code that reads the data of a control. */
interface DataSource {
  code: string;
  isAny: boolean;
}

export class Validator {
  private rules: string[];

  public constructor(rules: string[]) {
    this.rules = rules;
  }

  public get(): string[] {
    return this.rules
      .reduce((acc: string[], rule: string) => {
        acc.push(this.validate('', rule));

        return acc;
      }, [])
      .filter((el) => el);
  }

  //$attribute, $value, $parameters, $this
  public validate(attribute: string, rule: string): string {
    const [newRule, parameters] = ValidatorRuleHelper.parseStringRule(rule); //{rule}:{parameters}
    //$value = $this->getValue($attribute);

    if (newRule === 'min') {
      return this.validateMin(parameters);
    }
    if (newRule === 'max') {
      return this.validateMax(parameters);
    }
    if (newRule === 'required') {
      return this.validateRequired();
    }
    if (newRule === 'email') {
      return this.validateEmail();
    }
    if (newRule === 'between_length') {
      return this.validateBetweenLength(parameters);
    }

    return '';
  }

  public validateBetweenLength(parameters: string[]): string {
    const [min, max] = parameters[0].split(',');

    return [this.validateMin([min]), max ? this.validateMax([max]) : ''].filter(Boolean).join(',');
  }

  public validateMax(parameters: string[]): string {
    return `Validators.maxLength(${parameters[0]})`;
  }

  public validateEmail(): string {
    return `Validators.email`;
  }

  public validateMin(parameters: string[]): string {
    return `Validators.minLength(${parameters[0]})`;
  }

  public validateRequired(): string {
    return `Validators.required`;
  }
}

export enum FormOutputFormat {
  Json = 'JSON',
  AngularFormBuilder = 'ANGULAR_FORM_BUILDER',
  AngularRawInstance = 'ANGULAR_RAW_INSTANCE',
}

export const FORM_OUTPUT_WRAPPERS: Record<FormOutputFormat, Record<ControlType, Wrapper>> = {
  [FormOutputFormat.Json]: {
    [VALUE_TYPES.ARRAY]: { OPEN: '[', CLOSE: ']' },
    [VALUE_TYPES.OBJECT]: { OPEN: '{', CLOSE: '}' },
    [VALUE_TYPES.STRING]: { OPEN: '"', CLOSE: '"' },
  },
  [FormOutputFormat.AngularFormBuilder]: {
    [VALUE_TYPES.ARRAY]: { OPEN: `${AccessModifier.this}.formBuilder.array(`, CLOSE: ')' },
    [VALUE_TYPES.OBJECT]: { OPEN: `${AccessModifier.this}.formBuilder.group({`, CLOSE: '})' },
    [VALUE_TYPES.STRING]: { OPEN: `${AccessModifier.this}.formBuilder.control(`, CLOSE: ')' },
  },
  [FormOutputFormat.AngularRawInstance]: {
    [VALUE_TYPES.ARRAY]: { OPEN: 'new FormArray(', CLOSE: ')' },
    [VALUE_TYPES.OBJECT]: { OPEN: 'new FormGroup({', CLOSE: '})' },
    [VALUE_TYPES.STRING]: { OPEN: 'new FormControl(', CLOSE: ')' },
  },
} as const;

export class ReactiveDrivenValidator extends JsonStructureProcessor {
  private rules!: FormRules;
  private formName: string = 'form';
  private formBuildMode: FormOutputFormat = FormOutputFormat.AngularFormBuilder;
  private model!: JsonInterface;
  private nodes: ControlNode[] = [];
  private optionChoices: string[] = [];

  constructor(
    rules: FormRules,
    private componentName: string,
    options?: ReactiveDrivenOptions,
  ) {
    super();
    this.setOptions(options);
    this.setRules(rules);
  }

  private setOptions(options?: ReactiveDrivenOptions): void {
    this.formBuildMode = options?.formBuildMode || FormOutputFormat.AngularFormBuilder;
  }

  private setRules(rules: FormRules): void {
    this.rules = rules;
  }

  public generateFormBuilder(): string[] {
    this.buildTree();

    return this.formLines();
  }

  public generateComponent(): string[] {
    this.buildTree();

    const formGroup = this.formLines();
    const nodes = this.flatten(this.nodes);
    const getters = nodes.map((node) => node.structure.getter.withReturn);
    const creators = nodes.filter((node) => this.isListItem(node)).map((node) => this.creator(node));
    const members = [...getters, ...creators];

    return [
      ...this.imports(members),
      this.addNewLine(),
      ...this.componentDecorator(),
      `export class ${camelCasedString(this.componentName)}Component implements OnInit {`,
      ...this.classAttributes(),
      ...this.optionChoices,
      this.addNewLine(),
      ...this.getConstructor(),
      this.addNewLine(),
      ...this.getNgOnInit(formGroup),
      this.addNewLine(),
      ...this.submitMethod(),
      this.addNewLine(),
      `get f(): FormGroup {`,
      `return ${AccessModifier.this}.${this.formName} as FormGroup;`,
      `}`,
      ...members,
      `}`,
    ];
  }

  handleContext(context: FormContext): string {
    const { key, value, currentValueType, currentFormStructure, pathSegments } = context;
    const node: ControlNode = {
      key,
      type: currentValueType as ControlType,
      structure: currentFormStructure,
      path: pathSegments,
      rules: currentValueType === VALUE_TYPES.STRING ? this.extractRules(value) : [],
      children: [],
    };
    this.nodes.push(node);

    if (currentValueType === VALUE_TYPES.STRING) {
      this.addOptionChoices(node);
    } else {
      const siblings = this.nodes;
      this.nodes = node.children;
      this.process(value, pathSegments);
      this.nodes = siblings;
    }

    return '';
  }

  private buildTree(): void {
    this.model = new JsonInterface(this.rules, this.componentName);
    this.nodes = [];
    this.optionChoices = [];
    this.process(this.rules);
  }

  private formLines(): string[] {
    const { OPEN, CLOSE } = this.getFormWrapper(VALUE_TYPES.OBJECT);
    const data: DataSource = { code: `${AccessModifier.this}.data`, isAny: false };

    return [
      `${AccessModifier.this}.${this.formName} = ${OPEN}`,
      ...this.renderFields(this.nodes, [], data),
      `${CLOSE};`,
    ];
  }

  /** The code that creates a control, filled with the given data. */
  private render(node: ControlNode, data: DataSource): string {
    const { OPEN, CLOSE } = this.getFormWrapper(node.type);

    if (node.type === VALUE_TYPES.STRING) {
      const validators = new Validator(node.rules).get().join(',');

      return `${OPEN}${data.code}, [${validators}]${CLOSE}`;
    }

    if (node.type === VALUE_TYPES.OBJECT) {
      return wrapLines([OPEN, ...this.renderFields(node.children, node.path, data), CLOSE]);
    }

    const [first] = node.children;

    if (first && this.isListItem(first)) {
      const source = this.cast(node.path, data);
      const param = source.isAny ? '(item: any)' : '(item)';
      const create = `${AccessModifier.this}.${first.structure.creator.name}(item)`;

      return `${OPEN}(${source.code} ?? []).map(${param} => ${create})${CLOSE}`;
    }

    const items = node.children.map((child) =>
      this.render(child, this.access(node.path, data, child)),
    );

    return `${OPEN}[${items.join(',\n')}]${CLOSE}`;
  }

  private renderFields(
    children: ControlNode[],
    path: PathSegmentInterface[],
    data: DataSource,
  ): string[] {
    return children.map(
      (child) =>
        `${JSON.stringify(child.key)}: ${this.render(child, this.access(path, data, child))},`,
    );
  }

  /** Reads the field or the position of a child from the data of its parent. */
  private access(path: PathSegmentInterface[], data: DataSource, child: ControlNode): DataSource {
    const { position } = child.path[child.path.length - 1];
    const source = this.cast(path, data, position !== undefined);
    const property =
      position !== undefined
        ? `[${position}]`
        : IDENTIFIER.test(child.key)
          ? child.key
          : `[${this.quote(child.key)}]`;

    return { code: `${source.code}?.${property}`, isAny: source.isAny };
  }

  /**
   * The interface does not describe each position of a mixed array, and a value that may have
   * other shapes can not be read directly. Both are read as `any`.
   */
  private cast(path: PathSegmentInterface[], data: DataSource, isMixed = false): DataSource {
    if (data.isAny || path.length === 0) return data;

    const isObject = path[path.length - 1].pathType === VALUE_TYPES.OBJECT;
    const node = resolveField(this.model.schema, path)?.node;

    if (!isMixed && holdsOnly(node, isObject ? 'fields' : 'items')) return data;

    return { code: `(${data.code} as any)`, isAny: true };
  }

  private creator(node: ControlNode): string {
    const type = this.model.typeAt(node.path);
    const body = this.render(node, { code: 'item', isAny: type === 'any' });

    return node.structure.creator.withReturn([body], type);
  }

  /** An item of a list built by a creator. The positions of mixed arrays are not. */
  private isListItem(node: ControlNode): boolean {
    const segment = node.path[node.path.length - 1];
    const parent = node.path[node.path.length - 2];

    return segment.position === undefined && parent?.pathType === VALUE_TYPES.ARRAY;
  }

  private flatten(nodes: ControlNode[]): ControlNode[] {
    return nodes.reduce<ControlNode[]>(
      (all, node) => all.concat(node, this.flatten(node.children)),
      [],
    );
  }

  private imports(members: string[]): string[] {
    const code = members.join('\n');
    const interfaces = this.model.names.filter(
      (name) => name === this.model.rootName || new RegExp(`\\b${name}\\b`).test(code),
    );

    return [
      `import { Component, Input, OnInit } from '@angular/core';`,
      `import { Validators, FormControl, FormGroup, FormBuilder, FormArray, ReactiveFormsModule } from '@angular/forms';`,
      this.optionChoices.length ? `import { of } from 'rxjs';` : '',
      `import { AsyncPipe, JsonPipe, NgFor, NgIf } from '@angular/common';`,
      `import { ${interfaces.join(', ')} } from './${this.componentName}.interface';`,
    ].filter(Boolean);
  }

  /* eslint-disable */
  private componentDecorator(): string[] {
    const asyncPipe = this.optionChoices.length > 0 ? 'AsyncPipe' : '';
    return [
      `@Component({`,
        `selector: 'app-${this.componentName}',`,
        `templateUrl: './${this.componentName}.component.html',`,
        `styleUrls: ['./${this.componentName}.component.css'],`,
        `standalone: true,`,
        `imports: [`,
          `ReactiveFormsModule,`,
          `NgIf,`,
          `NgFor,`,
          `JsonPipe,`,
          asyncPipe,
        `]`,
      `})`,
    ]
    .filter(el => el);
  }

  private classAttributes(): string[] {
    return [
      `${this.formName}!: FormGroup;`,
      `formSubmitAttempt: boolean = false;`,
      `@Input() data?: ${this.model.rootName};`,
    ];
  }

  private getConstructor(): string[] {
    return [`constructor(`, `private formBuilder: FormBuilder`, `) {}`];
  }

  /* eslint-disable */
  private getNgOnInit(formGroup: string[]): string[] {
    return [
      `ngOnInit(): void {`,
        `${AccessModifier.this}.buildForm();`,
      `}`,
      this.addNewLine(),
      `buildForm(): void {`,
        `${wrapLines(formGroup)}`,
      `}`,
    ];
  }

  /* eslint-disable */
  private submitMethod(): string[] {
    return [
      `onSubmit(): void {`,
        `${AccessModifier.this}.formSubmitAttempt = true;`,
        `if (${AccessModifier.this}.f.valid) {`,
          `console.log('form submitted');`,
        `}`,
      `}`,
    ];
  }

  private addNewLine(): string {
    return '';
  }

  private getFormWrapper(type: ControlType): Wrapper {
    return FORM_OUTPUT_WRAPPERS[this.formBuildMode][type];
  }

  private extractRules(value: string): string[] {
    return value.split('|');
  }

  private quote(key: string): string {
    return `'${key.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
  }

  private addOptionChoices(node: ControlNode): void {
    const choices = this.generateValues(node.rules);

    if (choices.length > 0) {
      this.optionChoices.push(
        `${AccessModifier.public} ${node.structure.methodName}$ = of(${JSON.stringify(choices)});`,
      );
    }
  }

  private generateValues(rules: string[]): OptionChoice[] {
    for (const rule of rules) {
      const [ruleName, ruleParameters] = ValidatorRuleHelper.parseStringRule(rule);

      if (ruleName === 'in') {
        return ruleParameters;
      }

      const requiresOptionChoices =
        ruleName === 'html' && ['select', 'radio', 'checkbox'].includes(ruleParameters?.[0]);

      if (requiresOptionChoices) {
        return [
          { id: 1, mock: 1 },
          { id: 2, mock: 2 },
          { id: 3, mock: 3 },
        ];
      }
    }

    return [];
  }
}
