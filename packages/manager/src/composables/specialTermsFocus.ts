import type { SpecialTermsField } from '../components/special-terms/specialTermsForm';

export const fieldId = (field: SpecialTermsField): string => `special-terms-field-${field}`;

export function focusField(field: SpecialTermsField): void {
    // The period shares one wrapper; its end is the last input in it.
    const isEnd = field === 'validTo';
    const wrapper = document.getElementById(fieldId(isEnd ? 'validFrom' : field));
    wrapper?.scrollIntoView({ block: 'center' });
    const controls = wrapper?.querySelectorAll<HTMLElement>(
        isEnd ? 'input' : 'input, select, textarea, button',
    );
    controls?.[isEnd ? controls.length - 1 : 0]?.focus();
}
