import { evaluateLimitChange } from './contract-limit-caps';
import type { ContractLimitRequest } from './contract-limit-caps';
import type { LimitState } from './contract-limit-state.service';
import type {
    ContractLimitChangeLine,
    StaleCode,
    StaleFact,
} from '../entities/contract-limit-change-request.entity';

export interface StaleOutcome {
    code: StaleCode;
    text: string;
    facts: StaleFact[];
}

const minor = (value: number): number => Math.round(value * 100);

// Judges an approved request against the values stored now: a figure the ERP changed since, or a cap the
// request would now break together with other approved changes, makes it stale instead of applied.
export function staleReason(
    state: LimitState,
    lines: ContractLimitChangeLine[],
): StaleOutcome | null {
    const requests: ContractLimitRequest[] = [];
    for (const line of lines) {
        const current = state.states.find(s => s.id === line.contractId);
        const contract = state.contracts.find(c => Number(c.id) === line.contractId);
        const fact: StaleFact = {
            contractName: line.name,
            contractNumber: contract?.number ?? null,
        };
        if (!current) {
            return {
                code: 'CONTRACT_MISSING',
                text: `Contract "${line.name}" no longer exists`,
                facts: [fact],
            };
        }
        const limitChanged = line.requestedLimit !== line.currentLimit;
        const daysChanged = line.requestedDebtDays !== line.currentDebtDays;
        if (limitChanged && current.limitMinor !== minor(line.currentLimit)) {
            return {
                code: 'BASELINE_CHANGED',
                text: `The limit of contract "${line.name}" changed since the request`,
                facts: [{ ...fact, figure: 'amount' }],
            };
        }
        if (daysChanged && current.debtDays !== line.currentDebtDays) {
            return {
                code: 'BASELINE_CHANGED',
                text: `The days of contract "${line.name}" changed since the request`,
                facts: [{ ...fact, figure: 'days' }],
            };
        }
        requests.push({
            contractId: current.id,
            ...(limitChanged && { limitMinor: minor(line.requestedLimit) }),
            ...(daysChanged && { debtDays: line.requestedDebtDays }),
        });
    }
    const { violations } = evaluateLimitChange(state.states, requests, state.partner);
    if (violations.length === 0) return null;
    return {
        code: 'CAP_EXCEEDED',
        text: violations.map(v => v.message).join('; '),
        facts: violations.map(v => ({
            contractName: v.subjectLevel === 'contract' ? v.subjectName : null,
            figure: v.figure,
            capLevel: v.capLevel,
            exceededBy: v.exceededBy,
        })),
    };
}
