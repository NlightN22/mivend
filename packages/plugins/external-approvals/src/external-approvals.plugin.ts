import { concatAST } from 'graphql';
import { NotificationPlugin } from '@mivend/plugin-notification';
import { LanguageCode, PluginCommonModule, VendurePlugin } from '@vendure/core';
import type { RuntimeVendureConfig, Type } from '@vendure/core';
import { AnalyticsPlugin } from '@mivend/plugin-analytics';
import { CounterpartyPlugin } from '@mivend/plugin-counterparty';
import { DeferredPaymentPlugin } from '@mivend/plugin-deferred-payment';
import { ErpOrderPlugin } from '@mivend/plugin-erp-order';
import { NumberingPlugin } from '@mivend/plugin-numbering';
import { PriceEntryPlugin } from '@mivend/plugin-price-entry';
import { ReservationPlugin } from '@mivend/plugin-reservation';
import { SalesPlanningPlugin } from '@mivend/plugin-sales-planning';
import { SettlementPlugin } from '@mivend/plugin-settlement';
import { TerritoriesPlugin } from '@mivend/plugin-territories';

import { ExternalApprovalListResolver } from './list/external-approval-list.resolver';
import { externalApprovalListSchema } from './list/external-approval-list.schema';
import { ExternalApprovalListService } from './list/external-approval-list.service';
import { ApprovalResendResolver, approvalResendSchema } from './resend/approval-resend.resolver';
import { ApprovalResendService } from './resend/approval-resend.service';
import { PrepaymentApprovalResolver } from './prepayment/prepayment-approval.resolver';
import { prepaymentApprovalSchema } from './prepayment/prepayment-approval.schema';
import { PrepaymentApprovalService } from './prepayment/prepayment-approval.service';
import { ApprovalHealthResolver } from './health/approval-health.resolver';
import { approvalHealthSchema } from './health/approval-health.schema';
import { ApprovalHealthService } from './health/approval-health.service';
import { DEFAULT_APPROVAL_STATE } from './approval-state';
import { ExternalApprovalRequest } from './entities/external-approval-request.entity';
import { ExternalApprovalResult } from './entities/external-approval-result.entity';
import { ExternalPlanApprovalRequest } from './entities/external-plan-approval-request.entity';
import { ExternalTransferApprovalRequest } from './entities/external-transfer-approval-request.entity';
import { TransferApprovalRequestService } from './transfer/transfer-approval-request.service';
import { TransferCancelSenderService } from './transfer/transfer-cancel-sender.service';
import { TransferRequestSenderService } from './transfer/transfer-request-sender.service';
import { ExternalTerritoryTaskEpisode } from './entities/external-territory-task-episode.entity';
import { ExternalPlanReviewTask } from './entities/external-plan-review-task.entity';
import { PlanReviewCloseHandler } from './plan-review/plan-review-close.handler';
import { PlanReviewFactsService } from './plan-review/plan-review-facts.service';
import { PlanReviewTransfersService } from './plan-review/plan-review-transfers.service';
import { PlanReviewPlannerService } from './plan-review/plan-review-planner.service';
import { PlanReviewSenderService } from './plan-review/plan-review-sender.service';
import { TerritoryTaskCloseHandler } from './territory-task/territory-task-close.handler';
import { TerritoryTaskPlannerService } from './territory-task/territory-task-planner.service';
import { TerritoryTaskTypeRegistrar } from './territory-task/territory-task-type.registrar';
import { TerritoryTaskSenderService } from './territory-task/territory-task-sender.service';
import { ExternalGrantApprovalRequest } from './entities/external-grant-approval-request.entity';
import { GrantApprovalRequestService } from './grant/grant-approval-request.service';
import { GrantRequestSenderService } from './grant/grant-request-sender.service';
import { GrantResultHandler } from './grant/grant-result.handler';
import { ExternalCreditTermApprovalRequest } from './entities/external-credit-term-approval-request.entity';
import { CreditTermApprovalRequestService } from './credit-term/credit-term-request.service';
import { CreditTermRequestSenderService } from './credit-term/credit-term-request-sender.service';
import { CreditTermResultHandler } from './credit-term/credit-term-result.handler';
import { TransferResultHandler } from './transfer/transfer-result.handler';
import { TransferApprovalUrlResolver } from './transfer/transfer-approval-url.resolver';
import { PlanApprovalRequestService } from './plan/plan-approval-request.service';
import { PlanFactsService } from './plan/plan-facts.service';
import { PlanRequestSenderService } from './plan/plan-request-sender.service';
import { PlanResultHandler } from './plan/plan-result.handler';
import { ApprovalsClient } from './approvals.client';
import { APPROVAL_KINDS } from './approval-kind';
import type { ApprovalKind } from './approval-kind';
import { CreditApprovalKind } from './credit-approval-kind';
import { CreditFactsService } from './credit-facts.service';
import { DiscountApprovalKind } from './discount-approval-kind';
import { DiscountFactsService } from './discount-facts.service';
import { FloorPurchasesService } from './floor-purchases.service';
import { FloorApprovalKind } from './floor-approval-kind';
import { FloorFactsService } from './floor-facts.service';
import { OrderCreditGuardService } from './order-credit-guard.service';
import { OrderDiscountGuardService } from './order-discount-guard.service';
import { OrderFloorGuardService } from './order-floor-guard.service';
import { OrderPrepaidAdapter } from './order-prepaid.adapter';
import { OrderPaymentGuardService } from './order-payment-guard.service';
import { ExternalApprovalRequestService } from './external-approval-request.service';
import { OrderApprovalFlowListener } from './order-approval-flow.listener';
import { OrderApprovalFlowService, SqlReserveForApproval } from './order-approval-flow.service';
import { OrderEditReevaluationService, SqlEditAssessment } from './order-edit-reevaluation.service';
import { SqlOrderFlowStore } from './order-flow.store';
import { OrderPlacedApprovalListener } from './order-placed.listener';
import { ApprovalResultService } from './approval-result.service';
import { ResultConsumerBootstrapService } from './result-consumer.bootstrap';
import { ResultRetentionService } from './result-retention';
import { SqlResultStore } from './sql-result-store';
import { SqlRequestOutbox } from './request-outbox.store';
import { ApprovalCancelService } from './approval-cancel.service';
import { RequestCancelSenderService } from './request-cancel-sender.service';
import { SqlRequestCancelStore } from './request-cancel.store';
import { RequestSenderService } from './request-sender.service';
import { RequestResweepService } from './request-resweep.service';
import { RequestSweepService } from './request-sweep.service';
import {
    createApprovalSenderTask,
    createApprovedReleaseSweepTask,
    createPlanReviewPlanTask,
    createPlanReviewSenderTask,
    createTerritoryTaskPlanTask,
    createTerritoryTaskSenderTask,
    createApprovalSweepTask,
    createFailedRequestResendTask,
    createHeldOrderReevaluationTask,
    createPlanApprovalSenderTask,
    createTransferApprovalSenderTask,
    createGrantApprovalSenderTask,
    createCreditTermApprovalSenderTask,
    createResultRetentionTask,
} from './scheduled-tasks';
import { EXTERNAL_APPROVALS_OPTIONS } from './types';
import type { ExternalApprovalsOptions } from './types';

declare module '@vendure/core' {
    interface CustomOrderFields {
        approvalState?: string;
        approvalReason?: string | null;
        approvalDetail?: string | null;
    }
}

@VendurePlugin({
    imports: [
        PluginCommonModule,
        AnalyticsPlugin,
        CounterpartyPlugin,
        DeferredPaymentPlugin,
        ErpOrderPlugin,
        NotificationPlugin,
        NumberingPlugin,
        PriceEntryPlugin,
        ReservationPlugin,
        SalesPlanningPlugin,
        SettlementPlugin,
        TerritoriesPlugin,
    ],
    entities: [
        ExternalApprovalRequest,
        ExternalApprovalResult,
        ExternalPlanApprovalRequest,
        ExternalTransferApprovalRequest,
        ExternalGrantApprovalRequest,
        ExternalCreditTermApprovalRequest,
        ExternalTerritoryTaskEpisode,
        ExternalPlanReviewTask,
    ],
    exports: [
        OrderFloorGuardService,
        OrderDiscountGuardService,
        OrderPaymentGuardService,
        OrderCreditGuardService,
    ],
    providers: [
        { provide: EXTERNAL_APPROVALS_OPTIONS, useFactory: () => ExternalApprovalsPlugin.options },
        ApprovalsClient,
        CreditFactsService,
        CreditApprovalKind,
        FloorFactsService,
        FloorPurchasesService,
        FloorApprovalKind,
        OrderFloorGuardService,
        DiscountFactsService,
        DiscountApprovalKind,
        OrderDiscountGuardService,
        OrderPaymentGuardService,
        OrderPrepaidAdapter,
        OrderCreditGuardService,
        {
            provide: APPROVAL_KINDS,
            useFactory: (
                credit: CreditApprovalKind,
                floor: FloorApprovalKind,
                discount: DiscountApprovalKind,
            ): ApprovalKind[] => [credit, floor, discount],
            inject: [CreditApprovalKind, FloorApprovalKind, DiscountApprovalKind],
        },
        ExternalApprovalRequestService,
        OrderPlacedApprovalListener,
        SqlOrderFlowStore,
        SqlReserveForApproval,
        OrderApprovalFlowService,
        OrderApprovalFlowListener,
        SqlEditAssessment,
        OrderEditReevaluationService,
        RequestSweepService,
        RequestResweepService,
        SqlRequestOutbox,
        RequestSenderService,
        SqlRequestCancelStore,
        ApprovalCancelService,
        RequestCancelSenderService,
        SqlResultStore,
        ApprovalResultService,
        ResultConsumerBootstrapService,
        ResultRetentionService,
        ApprovalHealthService,
        PrepaymentApprovalService,
        ApprovalResendService,
        ExternalApprovalListService,
        PlanFactsService,
        PlanApprovalRequestService,
        PlanRequestSenderService,
        PlanResultHandler,
        TransferApprovalRequestService,
        TransferRequestSenderService,
        TransferCancelSenderService,
        TransferResultHandler,
        GrantApprovalRequestService,
        GrantRequestSenderService,
        GrantResultHandler,
        CreditTermApprovalRequestService,
        CreditTermRequestSenderService,
        CreditTermResultHandler,
        TerritoryTaskPlannerService,
        TerritoryTaskSenderService,
        TerritoryTaskCloseHandler,
        TerritoryTaskTypeRegistrar,
        PlanReviewFactsService,
        PlanReviewTransfersService,
        PlanReviewPlannerService,
        PlanReviewSenderService,
        PlanReviewCloseHandler,
    ],
    adminApiExtensions: {
        schema: concatAST([
            approvalHealthSchema,
            externalApprovalListSchema,
            prepaymentApprovalSchema,
            approvalResendSchema,
        ]),
        resolvers: [
            ApprovalHealthResolver,
            ExternalApprovalListResolver,
            TransferApprovalUrlResolver,
            PrepaymentApprovalResolver,
            ApprovalResendResolver,
        ],
    },
    configuration: (config: RuntimeVendureConfig) => {
        config.schedulerOptions.tasks = [
            ...(config.schedulerOptions.tasks ?? []),
            createApprovalSenderTask(ExternalApprovalsPlugin.options),
            createApprovalSweepTask(ExternalApprovalsPlugin.options),
            createFailedRequestResendTask(ExternalApprovalsPlugin.options),
            createHeldOrderReevaluationTask(ExternalApprovalsPlugin.options),
            createResultRetentionTask(ExternalApprovalsPlugin.options),
            createPlanApprovalSenderTask(ExternalApprovalsPlugin.options),
            createTransferApprovalSenderTask(ExternalApprovalsPlugin.options),
            createGrantApprovalSenderTask(ExternalApprovalsPlugin.options),
            createCreditTermApprovalSenderTask(ExternalApprovalsPlugin.options),
            createApprovedReleaseSweepTask(ExternalApprovalsPlugin.options),
            createPlanReviewPlanTask(ExternalApprovalsPlugin.options),
            createPlanReviewSenderTask(ExternalApprovalsPlugin.options),
            createTerritoryTaskPlanTask(ExternalApprovalsPlugin.options),
            createTerritoryTaskSenderTask(ExternalApprovalsPlugin.options),
        ];
        config.customFields.Order = [
            ...(config.customFields.Order ?? []),
            {
                name: 'approvalState',
                type: 'string' as const,
                nullable: false,
                defaultValue: DEFAULT_APPROVAL_STATE,
                public: false,
                readonly: true,
                label: [{ languageCode: LanguageCode.en, value: 'Approval state' }],
                description: [
                    {
                        languageCode: LanguageCode.en,
                        value: 'NOT_REQUIRED | AWAITING_APPROVAL | NEEDS_MANAGER_DECISION | APPROVED — see docs/order-flow.md.',
                    },
                ],
            },
            {
                name: 'approvalReason',
                type: 'text' as const,
                nullable: true,
                public: false,
                readonly: true,
                label: [{ languageCode: LanguageCode.en, value: 'Approval reason' }],
            },
            {
                name: 'approvalDetail',
                type: 'text' as const,
                nullable: true,
                public: false,
                readonly: true,
                label: [{ languageCode: LanguageCode.en, value: 'Approval detail' }],
            },
        ];
        return config;
    },
    compatibility: '>0.0.0',
})
export class ExternalApprovalsPlugin {
    static options: ExternalApprovalsOptions = { instanceType: 'branch' };

    static init(options: ExternalApprovalsOptions): Type<ExternalApprovalsPlugin> {
        this.options = options;
        return ExternalApprovalsPlugin;
    }
}
