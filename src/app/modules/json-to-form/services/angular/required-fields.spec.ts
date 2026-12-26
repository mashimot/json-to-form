import { ReactiveDrivenHtml } from './reactive-driven-html';
import { ReactiveDrivenValidator } from './reactive-driven-validator';
import { ValueNormalizer } from './value-normalizer';

describe('required and optional fields', () => {
  const component = (json: object) =>
    new ReactiveDrivenValidator(json, 'task').generateComponent().join('\n');
  const control = (data: string, validators: string) =>
    `this.formBuilder.control(${data}, [${validators}])`;

  it('requires the fields that are filled in every item', () => {
    const code = component({
      userId: 1,
      active: false,
      user_name: [{ first_name: 'casid hay', last_name: 'woo' }],
    });

    expect(code).toContain(control('this.data?.userId', 'Validators.required'));
    expect(code).toContain(control('this.data?.active', 'Validators.required'));
    expect(code).toContain(control('item?.first_name', 'Validators.required'));
    expect(code).toContain(control('item?.last_name', 'Validators.required'));
  });

  it('makes a field optional when it is missing, null or empty in some item', () => {
    const code = component({
      note: null,
      users: [
        { id: 1, a: 'x', b: 'x', c: 'x' },
        { id: 2, b: null, c: '' },
      ],
    });

    expect(code).toContain(control('this.data?.note', ''));
    expect(code).toContain(control('item?.id', 'Validators.required'));
    ['a', 'b', 'c'].forEach((key) => expect(code).toContain(control(`item?.${key}`, '')));
  });

  it('makes the fields of an optional group optional, but not the items of an optional list', () => {
    const code = component({
      users: [{ address: { zip: '1' }, phones: [{ number: '1' }] }, {}],
    });

    expect(code).toContain(control('item?.address?.zip', ''));
    expect(code).toContain(control('item?.number', 'Validators.required'));
  });

  it('resolves each position of a mixed array on its own', () => {
    const code = component({ list: ['oie', { name: 'a' }, { surname: null }] });

    expect(code).toContain(control('(this.data?.list as any)?.[0]', 'Validators.required'));
    expect(code).toContain(control('(this.data?.list as any)?.[1]?.name', 'Validators.required'));
    expect(code).toContain(control('(this.data?.list as any)?.[2]?.surname', ''));
  });

  it('keeps the rules written in the JSON', () => {
    const code = component({ a: 'nullable|min:3', b: 'required|email' });

    expect(code).toContain(control('this.data?.a', 'Validators.minLength(3)'));
    expect(code).toContain(control('this.data?.b', 'Validators.required,Validators.email'));
  });

  it('shows the required message only for required fields', () => {
    const html = (json: object) =>
      new ReactiveDrivenHtml(json, { framework: 'bootstrap' }).generate().join('\n');

    expect(html({ a: 'x' })).toContain("hasError('required')");
    expect(html({ a: null })).not.toContain("hasError('required')");
  });

  it('merges the rows of mixed arrays by position', () => {
    expect(
      ValueNormalizer.normalize([
        ['a', { x: 1 }],
        ['b', { y: 2 }],
      ]),
    ).toEqual([['a', { x: 1, y: 2 }]]);
  });
});
