type Translate = (key: string) => string;

const CODE = /documentTemplate\.(CHOICE_REQUIRED|UNAVAILABLE|INVALID)/;

// The server names a template refusal by code; anything else is shown as it came.
export function serverMessage(t: Translate, error: unknown, fallback: string): string {
    if (!(error instanceof Error)) return fallback;
    const code = CODE.exec(error.message)?.[1];
    return code ? t(`documentTemplates.errors.${code}`) : error.message;
}
