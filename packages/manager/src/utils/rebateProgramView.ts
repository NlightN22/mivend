import type { RebateProgram } from '../api/rebateProgram';

export type ProgramTransitionKind = 'suspend' | 'end';

// Mirrors the server move rules; activation is closed on purpose until the approval kind exists.
export function programActions(status: string): ProgramTransitionKind[] {
    if (status === 'active') return ['suspend', 'end'];
    if (status === 'suspended') return ['end'];
    return [];
}

export const canEditProgram = (status: string): boolean => status === 'draft';
export const canJoinProgram = (status: string): boolean => status === 'active';

export const isListFull = (items: readonly RebateProgram[], take: number): boolean =>
    items.length >= take;

type Translate = (key: string, named?: Record<string, unknown>) => string;

// The server answers a code and optional issue codes; each has its own text, an unknown one falls back to the generic failure.
export function programErrorText(
    t: Translate,
    te: (key: string) => boolean,
    error: { key: string; issues: string[] },
): string {
    const key = `commercialTerms.programs.errors.${error.key}`;
    const head = te(key) ? t(key) : t('commercialTerms.programs.errors.FAILED');
    const issue = (code: string): string => {
        const k = `commercialTerms.programs.issues.${code}`;
        return te(k) ? t(k) : code;
    };
    return error.issues.length ? `${head} ${error.issues.map(issue).join('; ')}` : head;
}

// A server code shows through its own i18n key; a code without a text shows as is rather than blank.
export function codeLabel(
    t: Translate,
    te: (key: string) => boolean,
    prefix: string,
    code: string,
): string {
    const key = `${prefix}.${code}`;
    return te(key) ? t(key) : code;
}
