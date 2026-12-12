import type { ActionMenuItem } from '@mivend/ui-kit';

export interface PrintFormInfo {
    code: string;
    pdfUrl: string | null;
}

// A form without a url yet is listed but disabled, marked as being prepared.
export function printFormItems(
    forms: PrintFormInfo[],
    name: (code: string) => string,
    preparing: string,
): ActionMenuItem[] {
    return forms.map(form => ({
        key: form.code,
        label: form.pdfUrl ? name(form.code) : `${name(form.code)} (${preparing})`,
        disabled: !form.pdfUrl,
    }));
}

export function printFormHref(forms: PrintFormInfo[], code: string): string | null {
    return forms.find(form => form.code === code)?.pdfUrl ?? null;
}
