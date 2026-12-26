import { ReactiveDrivenHtml } from './reactive-driven-html';
import { ReactiveDrivenValidator } from './reactive-driven-validator';
import { ValueNormalizer } from './value-normalizer';

describe('arrays with items of different structures', () => {
  const component = (json: object) =>
    new ReactiveDrivenValidator(json, 'task').generateComponent().join('\n');
  const html = (json: object) => new ReactiveDrivenHtml(json).generate().join('\n');

  const mixed = { my_list: ['oie', { name: 'a' }, { surname: 'b' }, [true, false]] };

  it('keeps every item of a mixed array and merges the items of a uniform one', () => {
    expect(ValueNormalizer.normalize(mixed.my_list)).toEqual(mixed.my_list);
    expect(ValueNormalizer.normalize([{ a: 1 }, { b: 2 }])).toEqual([{ a: 1, b: 2 }]);
    expect(ValueNormalizer.normalize([[1], [2]])).toEqual([[1, 2]]);
    expect(ValueNormalizer.normalize([null, 'a', 1])).toEqual(['a']);
  });

  it('builds each position with its own structure and data', () => {
    const code = component(mixed);

    expect(code).toContain(
      'this.formBuilder.control((this.data?.my_list as any)?.[0], [Validators.required])',
    );
    expect(code).toContain(
      '"name": this.formBuilder.control((this.data?.my_list as any)?.[1]?.name, [Validators.required])',
    );
    expect(code).toContain(
      '"surname": this.formBuilder.control((this.data?.my_list as any)?.[2]?.surname, [Validators.required])',
    );
    expect(code).toContain(
      '((this.data?.my_list as any)?.[3] ?? []).map((item: any) => this.createMyListAt3At(item))',
    );
  });

  it('generates camelCased getters and setters', () => {
    const code = component(mixed);

    expect(code).toContain('get myListAt1Name(): FormControl {');
    expect(code).toContain('set myListAt1Name(value: any) {');
    expect(code).toContain('getMyListAt3At(index0:number): FormControl {');
    expect(code).toContain('setMyListAt3At(index0: number, value: any): void {');
  });

  it('renders each position without a loop, except for the uniform list inside it', () => {
    const template = html(mixed);

    expect(template).toContain('[formControlName]="0"');
    expect(template).toContain('[formGroupName]="1"');
    expect(template).toContain('[formGroupName]="2"');
    expect(template).toContain('[formArrayName]="3"');
    expect(template.split('*ngFor').length - 1).toBe(1);
  });
});
