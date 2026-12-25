const asked = new WeakMap<HTMLElement, number>();

/** Un bouton qui fait tout perdre se clique deux fois, en moins de trois secondes. */
export function sure(button: HTMLElement) {
  if (asked.has(button)) return true;
  const said = button.textContent!;
  button.textContent = 'Sûr ? Clique encore';
  asked.set(button, window.setTimeout(() => {
    button.textContent = said;
    asked.delete(button);
  }, 3000));
  return false;
}
