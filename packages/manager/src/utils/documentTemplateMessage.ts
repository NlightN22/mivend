type Translate = (key: string, params?: Record<string, unknown>) => string;

const CODE = /documentTemplate\.(CHOICE_REQUIRED|UNAVAILABLE|INVALID)/;

const TERMS_CODE =
    /specialTerms\.(FIXED_PRICE_EQUALS_LIST|FIXED_PRICE_TOO_HIGH|PERCENT_ABOVE_CAP|TERM_ABOVE_MAXIMUM|COMMITMENT_LEVEL_REQUIRED|COMMITMENT_LEVEL_NONE_WITH_LINK|COMMITMENT_LEVEL_SIGNED_NEEDS_LINK|COUNTERPARTIES_REQUIRED|FUNDING_INVALID)(?::(\d+))?/;

// The server names these refusals by code; anything else is shown as it came.
export function serverMessage(t: Translate, error: unknown, fallback: string): string {
    if (!(error instanceof Error)) return fallback;
    const [, terms, cap] = TERMS_CODE.exec(error.message) ?? [];
    if (terms) return t(`specialTerms.form.errors.${terms}`, { cap });
    const code = CODE.exec(error.message)?.[1];
    return code ? t(`documentTemplates.errors.${code}`) : error.message;
}
