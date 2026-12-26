import { jsonToTsInterface } from '../json-to-interface';
import { ReactiveDrivenHtml } from './reactive-driven-html';
import { ReactiveDrivenValidator } from './reactive-driven-validator';

describe('component typed by the interface', () => {
  const component = (json: object) =>
    new ReactiveDrivenValidator(json, 'my-task').generateComponent().join('\n');
  const html = (json: object) => new ReactiveDrivenHtml(json).generate().join('\n');

  it('uses the interfaces in the data, creators and setters', () => {
    const code = component({
      id: 1,
      user_name: [{ first_name: 'a', nick: 'b' }, { first_name: 'c' }],
    });

    expect(code).toContain("import { MyTask, UserName } from './my-task.interface';");
    expect(code).toContain('@Input() data?: MyTask;');
    expect(code).toContain('createUserNameAt(item?: UserName): FormGroup {');
    expect(code).toContain('set id(value: number) {');
    expect(code).toContain('set userName(value: UserName[]) {');
    expect(code).toContain('setUserNameAtNick(index0: number, value: string | null): void {');
  });

  it('chooses the input by the type', () => {
    const template = html({ age: 1, active: true, name: 'a', rule: 'nullable|integer' });

    expect(template).toContain(`type="number" [formControlName]="'age'"`);
    expect(template).toContain(`type="checkbox" [formControlName]="'active'"`);
    expect(template).toContain(`type="text" [formControlName]="'name'"`);
    expect(template).toContain(`type="number" [formControlName]="'rule'"`);
  });

  it('reads the types from the rules', () => {
    const code = jsonToTsInterface({ a: 'html:number|required', b: 'nullable|min:3' });

    expect(code).toContain('a: number;');
    expect(code).toContain('b: string | null;');
  });

  it('does not name an interface like something the component imports', () => {
    const code = jsonToTsInterface({ input: { a: 1 }, my_task_component: { b: 1 } }, 'my-task');

    expect(code).toContain('export interface MyTaskInput {');
    expect(code).not.toContain('export interface MyTaskComponent {');
  });
});
