import { RequestContextService, ScheduledTask } from '@vendure/core';
import { cronEveryMs } from 'shared';

import { createTradingPointApprovalTask } from './trading-point/trading-point-task';

import { OrderApprovalFlowService } from './order-approval-flow.service';
import { ResultRetentionService } from './result-retention';
import { RequestCancelSenderService } from './request-cancel-sender.service';
import { RequestSenderService } from './request-sender.service';
import { PlanRequestSenderService } from './plan/plan-request-sender.service';
import { PlanCancelSenderService } from './plan-cancel/plan-cancel-sender.service';
import { SliceSetSenderService } from './slice-set/slice-set-sender.service';
import { GrantRequestSenderService } from './grant/grant-request-sender.service';
import {
    createContractLimitApprovalSenderTask,
    createPartnerCreditApprovalSenderTask,
} from './credit-limit-sender-tasks';
import { RebateRequestCancelService } from './rebate-agreement/rebate-request-cancel.service';
import { RebateAgreementRequestSenderService } from './rebate-agreement/rebate-agreement-request-sender.service';
import { CreditTermRequestSenderService } from './credit-term/credit-term-request-sender.service';
import { ReservationTermCancelService } from './reservation-term/reservation-term-cancel.service';
import { ReservationTermSenderService } from './reservation-term/reservation-term-sender.service';
import { TransferCancelSenderService } from './transfer/transfer-cancel-sender.service';
import { CommitmentDecisionPlannerService } from './commitment-decision/commitment-decision-planner.service';
import { CommitmentDecisionSenderService } from './commitment-decision/commitment-decision-sender.service';
import { ContractTermPlannerService } from './contract-term/contract-term-planner.service';
import { ContractTermSenderService } from './contract-term/contract-term-sender.service';
import { PartnerEmptyPlannerService } from './partner-empty/partner-empty-planner.service';
import { PartnerEmptySenderService } from './partner-empty/partner-empty-sender.service';
import { PartnerFollowupPlannerService } from './partner-followup/partner-followup-planner.service';
import { PartnerFollowupSenderService } from './partner-followup/partner-followup-sender.service';
import { PlanReviewPlannerService } from './plan-review/plan-review-planner.service';
import { PlanReviewSenderService } from './plan-review/plan-review-sender.service';
import { RangeGainTaskPlannerService } from './territory-task/range-gain-planner.service';
import { planTaskLists } from './territory-task/plan-task-lists';
import { TerritoryTaskPlannerService } from './territory-task/territory-task-planner.service';
import { TerritoryTaskSenderService } from './territory-task/territory-task-sender.service';
import { TransferRequestSenderService } from './transfer/transfer-request-sender.service';
import { ApprovalCauseReevaluationService } from './cause/approval-cause-reevaluation.service';
import { RequestResweepService } from './request-resweep.service';
import { RequestSweepService } from './request-sweep.service';
import type { ExternalApprovalsOptions } from './types';

const SEND_EVERY_MS = 15_000;
const PLAN_REVIEW_EVERY_MS = 60_000;
const SWEEP_EVERY_MS = 5 * 60_000;
const RETENTION_EVERY_MS = 6 * 60 * 60_000;

export function createApprovalSenderTask(options: ExternalApprovalsOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'external-approvals-sender',
        description:
            'Sends queued approval requests and cancels to the external approvals service (central only).',
        schedule: cronEveryMs(SEND_EVERY_MS),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            const sent = await injector.get(RequestSenderService).processDue();
            return { ...sent, ...(await injector.get(RequestCancelSenderService).processDue()) };
        },
    });
}

export function createApprovalSweepTask(options: ExternalApprovalsOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'external-approvals-request-sweep',
        description:
            'Queues approval requests for over-limit orders that have none (central only).',
        schedule: cronEveryMs(SWEEP_EVERY_MS),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            return { created: await injector.get(RequestSweepService).sweep() };
        },
    });
}

export function createResultRetentionTask(options: ExternalApprovalsOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'external-approvals-result-retention',
        description: 'Prunes old processed approval results (central only).',
        schedule: cronEveryMs(RETENTION_EVERY_MS),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            return injector.get(ResultRetentionService).prune();
        },
    });
}

export function createApprovedReleaseSweepTask(options: ExternalApprovalsOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'external-approvals-approved-release-sweep',
        description: 'Releases approved orders whose event was lost (central only).',
        schedule: cronEveryMs(SWEEP_EVERY_MS),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            const ctx = await injector.get(RequestContextService).create({ apiType: 'admin' });
            const flow = injector.get(OrderApprovalFlowService);
            return { released: await flow.sweepApprovedHeld(ctx) };
        },
    });
}

export function createPlanApprovalSenderTask(options: ExternalApprovalsOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'external-approvals-plan-sender',
        description:
            'Sends queued sales plan part approval and cancellation requests (central only).',
        schedule: cronEveryMs(SEND_EVERY_MS),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            const parts = await injector.get(PlanRequestSenderService).processDue();
            const cancels = await injector.get(PlanCancelSenderService).processDue();
            const sets = await injector.get(SliceSetSenderService).processDue();
            return { claimed: parts.claimed + cancels.claimed + sets.claimed };
        },
    });
}

export function createTransferApprovalSenderTask(options: ExternalApprovalsOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'external-approvals-transfer-sender',
        description:
            'Sends queued territory transfer approval requests and their cancellations (central only).',
        schedule: cronEveryMs(SEND_EVERY_MS),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            const sent = await injector.get(TransferRequestSenderService).processDue();
            const cancelled = await injector.get(TransferCancelSenderService).processDue();
            return { claimed: sent.claimed, cancelled: cancelled.claimed };
        },
    });
}

export function createGrantApprovalSenderTask(options: ExternalApprovalsOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'external-approvals-grant-sender',
        description: 'Sends queued discount grant approval requests (central only).',
        schedule: cronEveryMs(SEND_EVERY_MS),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            return injector.get(GrantRequestSenderService).processDue();
        },
    });
}

export function createCreditTermApprovalSenderTask(
    options: ExternalApprovalsOptions,
): ScheduledTask {
    return new ScheduledTask({
        id: 'external-approvals-credit-term-sender',
        description: 'Sends queued payment term extension approval requests (central only).',
        schedule: cronEveryMs(SEND_EVERY_MS),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            return injector.get(CreditTermRequestSenderService).processDue();
        },
    });
}

export function createRebateAgreementApprovalSenderTask(
    options: ExternalApprovalsOptions,
): ScheduledTask {
    return new ScheduledTask({
        id: 'external-approvals-rebate-agreement-sender',
        description: 'Sends queued rebate agreement approval requests (central only).',
        schedule: cronEveryMs(SEND_EVERY_MS),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            const sent = await injector.get(RebateAgreementRequestSenderService).processDue();
            return { ...sent, ...(await injector.get(RebateRequestCancelService).processDue()) };
        },
    });
}

export function createReservationTermSenderTask(options: ExternalApprovalsOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'external-approvals-reservation-term-sender',
        description: 'Sends queued reservation term approval requests and cancels (central only).',
        schedule: cronEveryMs(SEND_EVERY_MS),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            const sent = await injector.get(ReservationTermSenderService).processDue();
            return { ...sent, ...(await injector.get(ReservationTermCancelService).processDue()) };
        },
    });
}

export function createPlanReviewPlanTask(options: ExternalApprovalsOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'external-approvals-plan-review-plan',
        description:
            'Queues review tasks for plan owners whose primary territory lost a product range, and closes the covered ones (central only).',
        schedule: cronEveryMs(PLAN_REVIEW_EVERY_MS),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            return injector.get(PlanReviewPlannerService).planAll();
        },
    });
}

export function createPlanReviewSenderTask(options: ExternalApprovalsOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'external-approvals-plan-review-sender',
        description: 'Sends queued plan review tasks to the external task service (central only).',
        schedule: cronEveryMs(SEND_EVERY_MS),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            return injector.get(PlanReviewSenderService).processDue();
        },
    });
}

export function createCommitmentDecisionPlanTask(options: ExternalApprovalsOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'external-approvals-commitment-decision-plan',
        description:
            'Queues decision tasks for managers of unreachable commitments and closes the decided ones (central only).',
        schedule: cronEveryMs(PLAN_REVIEW_EVERY_MS),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            return injector.get(CommitmentDecisionPlannerService).planAll();
        },
    });
}

export function createCommitmentDecisionSenderTask(
    options: ExternalApprovalsOptions,
): ScheduledTask {
    return new ScheduledTask({
        id: 'external-approvals-commitment-decision-sender',
        description:
            'Sends queued commitment decision tasks to the external task service (central only).',
        schedule: cronEveryMs(SEND_EVERY_MS),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            return injector.get(CommitmentDecisionSenderService).processDue();
        },
    });
}

export function createContractTermPlanTask(options: ExternalApprovalsOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'external-approvals-contract-term-plan',
        description:
            'Queues tasks for managers about ending contract terms and ended contracts that cannot be closed (central only).',
        schedule: cronEveryMs(SWEEP_EVERY_MS),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            return injector.get(ContractTermPlannerService).planAll();
        },
    });
}

export function createContractTermSenderTask(options: ExternalApprovalsOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'external-approvals-contract-term-sender',
        description:
            'Sends queued contract term tasks to the external task service (central only).',
        schedule: cronEveryMs(SEND_EVERY_MS),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            return injector.get(ContractTermSenderService).processDue();
        },
    });
}

export function createPartnerFollowupPlanTask(options: ExternalApprovalsOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'external-approvals-partner-followup-plan',
        description:
            'Queues follow-up tasks for manager records with a next-action date and cancels those no longer needed (central only).',
        schedule: cronEveryMs(PLAN_REVIEW_EVERY_MS),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            return injector.get(PartnerFollowupPlannerService).planAll();
        },
    });
}

export function createPartnerFollowupSenderTask(options: ExternalApprovalsOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'external-approvals-partner-followup-sender',
        description:
            'Sends queued partner follow-up tasks to the external task service (central only).',
        schedule: cronEveryMs(SEND_EVERY_MS),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            return injector.get(PartnerFollowupSenderService).processDue();
        },
    });
}

export function createPartnerEmptyPlanTask(options: ExternalApprovalsOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'external-approvals-partner-empty-plan',
        description:
            'Updates or ends the open tasks of partners without an open counterparty (central only).',
        schedule: cronEveryMs(PLAN_REVIEW_EVERY_MS),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            return injector.get(PartnerEmptyPlannerService).planAll();
        },
    });
}

export function createPartnerEmptySenderTask(options: ExternalApprovalsOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'external-approvals-partner-empty-sender',
        description:
            'Sends queued partner-without-counterparty tasks to the external task service (central only).',
        schedule: cronEveryMs(SEND_EVERY_MS),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            return injector.get(PartnerEmptySenderService).processDue();
        },
    });
}

export function createTerritoryTaskPlanTask(options: ExternalApprovalsOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'external-approvals-territory-task-plan',
        description:
            'Daily: queues the lists of counterparties without a territory and of product range gains for the external task service (central only).',
        schedule: '0 0 5 * * *',
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            return planTaskLists(
                injector.get(TerritoryTaskPlannerService),
                injector.get(RangeGainTaskPlannerService),
            );
        },
    });
}

export function createTerritoryTaskSenderTask(options: ExternalApprovalsOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'external-approvals-territory-task-sender',
        description:
            'Sends queued territory task lists to the external task service (central only).',
        schedule: cronEveryMs(SEND_EVERY_MS),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            return injector.get(TerritoryTaskSenderService).processDue();
        },
    });
}

export function createFailedRequestResendTask(options: ExternalApprovalsOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'external-approvals-failed-resend',
        description:
            'Queues a new approval request version for orders whose last request ended failed (central only).',
        schedule: cronEveryMs(SWEEP_EVERY_MS),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            return { resent: await injector.get(RequestResweepService).resendFailed() };
        },
    });
}

export function createHeldOrderReevaluationTask(options: ExternalApprovalsOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'external-approvals-held-reevaluation',
        description:
            'Re-evaluates orders held without a manager or an ERP id once the cause is gone (central only).',
        schedule: cronEveryMs(SWEEP_EVERY_MS),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            return { requested: await injector.get(RequestResweepService).reevaluateHeld() };
        },
    });
}

export function createCauseReevaluationTask(options: ExternalApprovalsOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'external-approvals-cause-reevaluation',
        description:
            'Closes open approvals whose cause is gone, a safety net for the fact-change trigger (central only).',
        schedule: cronEveryMs(SWEEP_EVERY_MS),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            return { closed: await injector.get(ApprovalCauseReevaluationService).sweep() };
        },
    });
}

export function externalApprovalTasks(options: ExternalApprovalsOptions): ScheduledTask[] {
    return [
        createApprovalSenderTask(options),
        createApprovalSweepTask(options),
        createFailedRequestResendTask(options),
        createHeldOrderReevaluationTask(options),
        createCauseReevaluationTask(options),
        createResultRetentionTask(options),
        createPlanApprovalSenderTask(options),
        createTransferApprovalSenderTask(options),
        createGrantApprovalSenderTask(options),
        createCreditTermApprovalSenderTask(options),
        createTradingPointApprovalTask(options),
        createContractLimitApprovalSenderTask(options),
        createPartnerCreditApprovalSenderTask(options),
        createRebateAgreementApprovalSenderTask(options),
        createReservationTermSenderTask(options),
        createApprovedReleaseSweepTask(options),
        createPlanReviewPlanTask(options),
        createPlanReviewSenderTask(options),
        createCommitmentDecisionPlanTask(options),
        createCommitmentDecisionSenderTask(options),
        createContractTermPlanTask(options),
        createContractTermSenderTask(options),
        createPartnerFollowupPlanTask(options),
        createPartnerFollowupSenderTask(options),
        createPartnerEmptyPlanTask(options),
        createPartnerEmptySenderTask(options),
        createTerritoryTaskPlanTask(options),
        createTerritoryTaskSenderTask(options),
    ];
}
