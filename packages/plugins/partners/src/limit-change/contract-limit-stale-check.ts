import { evaluateLimitChange } from './contract-limit-caps';
import type { ContractLimitRequest } from './contract-limit-caps';
import type { LimitState } from './contract-limit-state.service';
import type { ContractLimitChangeLine } from '../entities/contract-limit-change-request.entity';

const minor = (value: number): number => Math.round(value * 100);

// Judges an approved request against the values stored now: a figure the ERP changed since, or a cap the
// request would now break together with other approved changes, makes it stale instead of applied.
export function staleReason(state: LimitState, lines: ContractLimitChangeLine[]): string | null {
    const requests: ContractLimitRequest[] = [];
    for (const line of lines) {
        const current = state.states.find(s => s.id === line.contractId);
        if (!current) return `Contract "${line.name}" no longer exists`;
        const limitChanged = line.requestedLimit !== line.currentLimit;
        const daysChanged = line.requestedDebtDays !== line.currentDebtDays;
        if (limitChanged && current.limitMinor !== minor(line.currentLimit)) {
            return `The limit of contract "${line.name}" changed since the request`;
        }
        if (daysChanged && current.debtDays !== line.currentDebtDays) {
            return `The days of contract "${line.name}" changed since the request`;
        }
        requests.push({
            contractId: current.id,
            ...(limitChanged && { limitMinor: minor(line.requestedLimit) }),
            ...(daysChanged && { debtDays: line.requestedDebtDays }),
        });
    }
    const { violations } = evaluateLimitChange(state.states, requests, state.partner);
    return violations.length > 0 ? violations.map(v => v.message).join('; ') : null;
}
