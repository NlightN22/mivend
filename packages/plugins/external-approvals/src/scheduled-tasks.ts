import { RequestContextService, ScheduledTask } from '@vendure/core';
import { cronEveryMs } from 'shared';

import { createSenderTickTask } from './sender-tick/sender-tick.task';
import { createTradingPointApprovalTask } from './trading-point/trading-point-task';

import { OrderApprovalFlowService } from './order-approval-flow.service';
import { ResultRetentionService } from './result-retention';
import { CommitmentWarningPlannerService } from './commitment-warning/commitment-warning-planner.service';
import { CommitmentDecisionPlannerService } from './commitment-decision/commitment-decision-planner.service';
import { EquipmentSettlementPlannerService } from './equipment-settlement/equipment-settlement-planner.service';
import { NonFulfilmentPlannerService } from './commitment-non-fulfilment/non-fulfilment-planner.service';
import { runAllPlanners } from './equipment-shortfall/run-all-planners';
import { EquipmentShortfallPlannerService } from './equipment-shortfall/equipment-shortfall-planner.service';
import { ContractTermPlannerService } from './contract-term/contract-term-planner.service';
import { PartnerEmptyPlannerService } from './partner-empty/partner-empty-planner.service';
import { PartnerFollowupPlannerService } from './partner-followup/partner-followup-planner.service';
import { SignedCopyNoticePlannerService } from './signed-copy-notice/signed-copy-notice-planner.service';
import { PlanReviewPlannerService } from './plan-review/plan-review-planner.service';
import { RangeGainTaskPlannerService } from './territory-task/range-gain-planner.service';
import { planTaskLists } from './territory-task/plan-task-lists';
import { TerritoryTaskPlannerService } from './territory-task/territory-task-planner.service';
import { ApprovalCauseReevaluationService } from './cause/approval-cause-reevaluation.service';
import { RequestResweepService } from './request-resweep.service';
import { RequestSweepService } from './request-sweep.service';
import type { ExternalApprovalsOptions } from './types';

const PLAN_REVIEW_EVERY_MS = 60_000;
const SWEEP_EVERY_MS = 5 * 60_000;
const RETENTION_EVERY_MS = 6 * 60 * 60_000;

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

export function createCommitmentWarningPlanTask(options: ExternalApprovalsOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'external-approvals-commitment-warning-plan',
        description:
            'Queues warning tasks for managers of commitments forecast to fall short and closes the ended ones (central only).',
        schedule: cronEveryMs(PLAN_REVIEW_EVERY_MS),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            return injector.get(CommitmentWarningPlannerService).planAll();
        },
    });
}

export function createNonFulfilmentPlanTask(options: ExternalApprovalsOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'external-approvals-non-fulfilment-plan',
        description:
            'Queues one approval request per commitment whose period ended unfulfilled (central only).',
        schedule: cronEveryMs(SWEEP_EVERY_MS),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            return runAllPlanners({
                commitments: () => injector.get(NonFulfilmentPlannerService).planAll(),
                equipment: () => injector.get(EquipmentShortfallPlannerService).planAll(),
                settlementActs: () => injector.get(EquipmentSettlementPlannerService).planAll(),
            });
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

export function createSignedCopyNoticePlanTask(options: ExternalApprovalsOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'external-approvals-signed-copy-notice-plan',
        description:
            'Queues the reminder before the signed-copy check blocks, one per responsible manager and block date, and closes it when nothing is left (central only).',
        schedule: cronEveryMs(PLAN_REVIEW_EVERY_MS),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            return injector.get(SignedCopyNoticePlannerService).planAll();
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
        createApprovalSweepTask(options),
        createFailedRequestResendTask(options),
        createHeldOrderReevaluationTask(options),
        createCauseReevaluationTask(options),
        createResultRetentionTask(options),
        createSenderTickTask(options),
        createTradingPointApprovalTask(options),
        createApprovedReleaseSweepTask(options),
        createPlanReviewPlanTask(options),
        createCommitmentDecisionPlanTask(options),
        createCommitmentWarningPlanTask(options),
        createNonFulfilmentPlanTask(options),
        createContractTermPlanTask(options),
        createPartnerFollowupPlanTask(options),
        createSignedCopyNoticePlanTask(options),
        createPartnerEmptyPlanTask(options),
        createTerritoryTaskPlanTask(options),
    ];
}
