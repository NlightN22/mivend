import type { PartnerCandidate } from '../api/partnerCandidates';

export type WizardStepKey = 'counterparty' | 'sites' | 'confirm';
export type WizardField = 'counterparty' | 'sites' | 'name' | 'manager';
export type WizardIssueCode =
    | 'counterpartyRequired'
    | 'counterpartyLinked'
    | 'taxIdInvalid'
    | 'noSites'
    | 'nameRequired'
    | 'managerRequired';

export interface WizardIssue {
    code: WizardIssueCode;
    severity: 'error' | 'warning';
    field: WizardField;
    step: WizardStepKey;
}

export interface WizardFacts {
    counterparty: PartnerCandidate | null;
    ownSiteCount: number;
    extraSiteCount: number;
    name: string;
    managerId: string;
}

export const WIZARD_STEPS: WizardStepKey[] = ['counterparty', 'sites', 'confirm'];

// Blocking errors first in step order, then warnings; the checklist and the focus both read this list.
export function wizardIssues(facts: WizardFacts): WizardIssue[] {
    const issues: WizardIssue[] = [];
    const error = (code: WizardIssueCode, field: WizardField, step: WizardStepKey): void => {
        issues.push({ code, severity: 'error', field, step });
    };
    const { counterparty } = facts;
    if (!counterparty) error('counterpartyRequired', 'counterparty', 'counterparty');
    else if (counterparty.linked) error('counterpartyLinked', 'counterparty', 'counterparty');
    else if (counterparty.taxIdDefect) error('taxIdInvalid', 'counterparty', 'counterparty');
    if (facts.name.trim() === '') error('nameRequired', 'name', 'confirm');
    if (facts.managerId === '') error('managerRequired', 'manager', 'confirm');
    if (counterparty && facts.ownSiteCount + facts.extraSiteCount === 0) {
        issues.push({ code: 'noSites', severity: 'warning', field: 'sites', step: 'sites' });
    }
    return issues;
}

export const errorsOf = (issues: WizardIssue[]): WizardIssue[] =>
    issues.filter(i => i.severity === 'error');

export const warningsOf = (issues: WizardIssue[]): WizardIssue[] =>
    issues.filter(i => i.severity === 'warning');

// A step may be left forward only while its own blocking errors are gone.
export function stepBlocker(issues: WizardIssue[], step: WizardStepKey): WizardIssue | null {
    return errorsOf(issues).find(i => i.step === step) ?? null;
}

export function firstError(issues: WizardIssue[]): WizardIssue | null {
    const errors = errorsOf(issues);
    return WIZARD_STEPS.flatMap(step => errors.filter(i => i.step === step))[0] ?? null;
}
