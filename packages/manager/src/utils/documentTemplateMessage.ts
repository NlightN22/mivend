type Translate = (key: string) => string;

const CODE = /documentTemplate\.(CHOICE_REQUIRED|UNAVAILABLE|INVALID)/;

const TERMS_CODE = /specialTerms\.(FIXED_PRICE_EQUALS_LIST|FIXED_PRICE_TOO_HIGH)/;

// The server names these refusals by code; anything else is shown as it came.
export function serverMessage(t: Translate, error: unknown, fallback: string): string {
    if (!(error instanceof Error)) return fallback;
    const terms = TERMS_CODE.exec(error.message)?.[1];
    if (terms) return t(`specialTerms.form.errors.${terms}`);
    const code = CODE.exec(error.message)?.[1];
    return code ? t(`documentTemplates.errors.${code}`) : error.message;
}
