import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

export function validateJsonObject(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    if (!control.value) {
      return { invalidJson: true, messages: ['JSON is empty'] };
    }

    let parsed: any;

    if (typeof control.value === 'string') {
      try {
        parsed = JSON.parse(control.value);
      } catch {
        return { invalidJson: true, messages: ['Invalid JSON format'] };
      }
    } else {
      parsed = control.value;
    }

    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        invalidJson: true,
        messages: ['JSON must be an object starting with `{}`'],
      };
    }

    if (Object.keys(parsed).length === 0) {
      return {
        invalidJson: true,
        messages: ['JSON must not be empty'],
      };
    }

    return null;
  };
}
