import { UserInputError } from '@vendure/core';
import { toAlphaCurrency } from 'shared';

import {
    counterpartyFigures,
    evaluateLimitChange,
    minorToNumber,
    type ContractLimitRequest,
    type LimitViolation,
} from './contract-limit-caps';
import type { LimitState } from './contract-limit-state.service';
import type { ContractLimitChangeLine } from '../entities/contract-limit-change-request.entity';

export interface ContractLimitLineInput {
    contractId: string;
    requestedLimit?: string | null;
    requestedDebtDays?: number | null;
}

export interface ContractLimitChangeInput {
    counterpartyId: string;
    lines: ContractLimitLineInput[];
    justification?: string | null;
}

export interface LimitChangePlan {
    currency: string;
    lines: ContractLimitChangeLine[];
    violations: LimitViolation[];
}

export const MAX_CONTRACT_LINES = 99;
export const MAX_DAYS = 36_500;
export const MAX_JUSTIFICATION = 4000;
export const MIN_JUSTIFICATION = 40;
const LIMIT_FORMAT = /^[0-9]{1,15}(\.[0-9]{1,2})?$/;

function parseLine(line: ContractLimitLineInput): ContractLimitRequest {
    const limit = line.requestedLimit ?? null;
    const days = line.requestedDebtDays ?? null;
    if (limit === null && days === null) {
        throw new UserInputError('Each line must request a limit or a number of days');
    }
    if (limit !== null && !LIMIT_FORMAT.test(limit)) {
        throw new UserInputError(
            'The requested limit must be a non-negative amount with up to 2 decimals',
        );
    }
    if (days !== null && !(Number.isInteger(days) && days >= 0 && days <= MAX_DAYS)) {
        throw new UserInputError(`The requested days must be a whole number from 0 to ${MAX_DAYS}`);
    }
    return {
        contractId: Number(line.contractId),
        ...(limit !== null && { limitMinor: Math.round(Number(limit) * 100) }),
        ...(days !== null && { debtDays: days }),
    };
}

export function parseRequests(lines: ContractLimitLineInput[]): ContractLimitRequest[] {
    if (lines.length === 0 || lines.length > MAX_CONTRACT_LINES) {
        throw new UserInputError(`A request carries 1 to ${MAX_CONTRACT_LINES} contract lines`);
    }
    const parsed = lines.map(parseLine);
    if (new Set(parsed.map(r => r.contractId)).size !== parsed.length) {
        throw new UserInputError('A contract appears in the request more than once');
    }
    return parsed;
}

export function buildPlan(
    state: LimitState,
    requests: ContractLimitRequest[],
    counterparty: { erpId: string; name: string },
    channelCurrency: string,
): LimitChangePlan {
    const byId = new Map(state.states.map(s => [s.id, s]));
    const currencies = new Set<string>();
    const contractLines = requests.map(r => {
        const current = byId.get(r.contractId);
        const contract = state.contracts.find(c => Number(c.id) === r.contractId);
        if (!current || !contract) throw new UserInputError('Contract not found for this customer');
        if (!current.erpId) throw new UserInputError(`Contract "${current.name}" awaits the ERP`);
        if (!current.isActive || current.finished)
            throw new UserInputError(`Contract "${current.name}" is terminated`);
        if (contract.currency) currencies.add(toAlphaCurrency(contract.currency));
        const limitMinor = r.limitMinor ?? current.limitMinor;
        const days = r.debtDays ?? current.debtDays;
        return {
            level: 'contract' as const,
            subjectId: current.erpId,
            contractId: r.contractId,
            name: current.name,
            currentLimit: minorToNumber(current.limitMinor),
            requestedLimit: minorToNumber(limitMinor),
            currentDebtDays: current.debtDays,
            requestedDebtDays: days,
        };
    });
    if (currencies.size > 1) {
        throw new UserInputError('The contracts of one request must share one currency');
    }
    if (
        !contractLines.some(
            l => l.currentLimit !== l.requestedLimit || l.currentDebtDays !== l.requestedDebtDays,
        )
    ) {
        throw new UserInputError('The request changes nothing');
    }
    const { violations, next } = evaluateLimitChange(state.states, requests, state.partner);
    const before = counterpartyFigures(state.states);
    const after = counterpartyFigures(next);
    const head: ContractLimitChangeLine = {
        level: 'counterparty',
        subjectId: counterparty.erpId,
        contractId: null,
        name: counterparty.name,
        currentLimit: minorToNumber(before.poolMinor),
        requestedLimit: minorToNumber(after.poolMinor),
        currentDebtDays: before.debtDays,
        requestedDebtDays: after.debtDays,
    };
    return {
        currency: [...currencies][0] ?? channelCurrency,
        lines: [head, ...contractLines],
        violations,
    };
}
