import { ScheduledTask } from '@vendure/core';
import { cronEveryMs } from 'shared';

import { ContractLimitRequestSenderService } from './contract-limit/contract-limit-request-sender.service';
import { PartnerCreditRequestSenderService } from './partner-credit/partner-credit-request-sender.service';
import type { ExternalApprovalsOptions } from './types';

const SEND_EVERY_MS = 15_000;

export function createContractLimitApprovalSenderTask(
    options: ExternalApprovalsOptions,
): ScheduledTask {
    return new ScheduledTask({
        id: 'external-approvals-contract-limit-sender',
        description: 'Sends queued contract limit change approval requests (central only).',
        schedule: cronEveryMs(SEND_EVERY_MS),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            return injector.get(ContractLimitRequestSenderService).processDue();
        },
    });
}

export function createPartnerCreditApprovalSenderTask(
    options: ExternalApprovalsOptions,
): ScheduledTask {
    return new ScheduledTask({
        id: 'external-approvals-partner-credit-sender',
        description: 'Sends queued partner credit change approval requests (central only).',
        schedule: cronEveryMs(SEND_EVERY_MS),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            return injector.get(PartnerCreditRequestSenderService).processDue();
        },
    });
}
