const FOCUSABLE = ['input', 'select', 'textarea', 'button']
    .map(s => `${s}:not([disabled])`)
    .join(', ');

// Moves focus to the first control inside the element with this id, opening a collapsed section around it.
export function focusFormField(id: string): boolean {
    const field = document.getElementById(id);
    if (!field) return false;
    const section = field.closest('details');
    if (section) section.open = true;
    const control = field.querySelector<HTMLElement>(FOCUSABLE);
    control?.focus({ preventScroll: true });
    field.scrollIntoView?.({ block: 'center' });
    return !!control;
}
