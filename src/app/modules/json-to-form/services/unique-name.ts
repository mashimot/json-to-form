export function numberedName(name: string, isAvailable: (candidate: string) => boolean): string {
  let candidate = name;
  for (let i = 2; !isAvailable(candidate); i++) {
    candidate = `${name}${i}`;
  }
  return candidate;
}

export function pascalCase(value: string): string {
  const name = removeAccents(value)
    .split(/[^A-Za-z0-9]+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('');

  return /^[A-Za-z]/.test(name) ? name : `_${name}`;
}

export function removeAccents(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}
