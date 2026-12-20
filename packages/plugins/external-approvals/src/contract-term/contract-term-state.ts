import { addDays, type ContractCloseReason } from '@mivend/plugin-counterparty';

import {
    CONTRACT_BLOCKED_KIND,
    CONTRACT_EXPIRY_KIND,
    type ContractTermKind,
    type ExpiryState,
} from './contract-term-body';

export interface ContractTermRow {
    live: boolean;
    finishedOn: string | null;
    autoRenewal: boolean;
    renewalNoticeDays: number | null;
    validTo: string | null;
    closeBlockers: ContractCloseReason[] | null;
}

export type WantedTask =
    | {
          kind: typeof CONTRACT_EXPIRY_KIND;
          endDate: string;
          state: ExpiryState;
          stage: number | null;
          contentKey: string;
      }
    | {
          kind: typeof CONTRACT_BLOCKED_KIND;
          endDate: string;
          reasons: ContractCloseReason[];
          contentKey: string;
      };

const dayNumber = (day: string): number => Date.parse(`${day}T00:00:00Z`) / 86_400_000;

// The smallest threshold already reached; null while the deadline is further than every threshold.
export const reminderStage = (daysLeft: number, thresholds: readonly number[]): number | null =>
    [...thresholds].sort((a, b) => a - b).find(days => daysLeft <= days) ?? null;

function expiry(
    contract: ContractTermRow,
    today: string,
    thresholds: readonly number[],
): WantedTask | null {
    const { validTo, autoRenewal } = contract;
    if (!contract.live || contract.finishedOn || !validTo) return null;
    const deadline = autoRenewal ? addDays(validTo, -(contract.renewalNoticeDays ?? 0)) : validTo;
    if (deadline < today) return null;
    const mode = autoRenewal ? 'auto-renewal' : 'no-renewal';
    const daysLeft = dayNumber(deadline) - dayNumber(today);
    const stage = reminderStage(daysLeft, thresholds);
    return {
        kind: CONTRACT_EXPIRY_KIND,
        endDate: validTo,
        state: { mode, endDate: validTo, deadline, daysLeft },
        stage,
        contentKey: `${mode}|${deadline}|${stage ?? ''}`,
    };
}

function blocked(contract: ContractTermRow, today: string): WantedTask | null {
    const { validTo, closeBlockers } = contract;
    if (!contract.live || contract.finishedOn || contract.autoRenewal) return null;
    if (!validTo || validTo >= today || !closeBlockers?.length) return null;
    const reasons = [...closeBlockers].sort();
    return {
        kind: CONTRACT_BLOCKED_KIND,
        endDate: validTo,
        reasons,
        contentKey: reasons.join(','),
    };
}

export function wantedTask(
    kind: ContractTermKind,
    contract: ContractTermRow,
    today: string,
    thresholds: readonly number[],
): WantedTask | null {
    return kind === CONTRACT_EXPIRY_KIND
        ? expiry(contract, today, thresholds)
        : blocked(contract, today);
}
