export type DocumentLanguage = 'ru' | 'en';

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/;

// One formatter per document language: the Russian body prints DD.MM.YYYY, English keeps ISO; non-dates pass through.
export function formatDocumentDate(
    value: string | null | undefined,
    language: DocumentLanguage,
): string | null {
    if (value === null || value === undefined || value === '') return null;
    const m = ISO_DATE.exec(value);
    if (!m || language === 'en') return value;
    return `${m[3]}.${m[2]}.${m[1]}`;
}
