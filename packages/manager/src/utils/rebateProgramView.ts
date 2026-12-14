import type { ProgramTransition, RebateProgram, RebateProgramApproval } from '../api/rebateProgram';
import { TERM_ISSUE } from './templateTerms';

export type ProgramTransitionKind = ProgramTransition;

// Mirrors the server move rules; a draft becomes active only through its approval.
export function programActions(status: string): ProgramTransitionKind[] {
    if (status === 'draft') return ['submit'];
    if (status === 'active') return ['suspend', 'end'];
    if (status === 'suspended') return ['resume', 'end'];
    return [];
}

const REFUSALS = ['rejected', 'returned', 'cancelled', 'invalidated', 'failed'];

export interface ApprovalNotice {
    key: string;
    variant: 'info' | 'warning';
    comment: string | null;
    detail: string | null;
}

// Why a program is not running yet: never filed, waiting, or sent back by the last attempt.
export function approvalNotice(
    status: string,
    approval: RebateProgramApproval | null,
): ApprovalNotice | null {
    const plain = { comment: null, detail: null };
    if (status === 'approval') return { key: 'waiting', variant: 'info', ...plain };
    if (status !== 'draft') return null;
    if (!approval || !REFUSALS.includes(approval.state)) {
        return { key: 'draft', variant: 'info', ...plain };
    }
    const { state: key, comment, detail } = approval;
    return { key, variant: 'warning', comment: comment ?? null, detail: detail ?? null };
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
        const term = TERM_ISSUE.exec(code);
        if (term)
            return `${t(`rebateTerms.field.${term[1]}`)}: ${t(`rebateTerms.issue.${term[2]}`)}`;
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
