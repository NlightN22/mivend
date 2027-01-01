import { concatAST } from 'graphql';
import { NotificationPlugin, registerNotificationTypes } from '@mivend/plugin-notification';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import type { RuntimeVendureConfig, Type } from '@vendure/core';
import { ChecksPlugin } from '@mivend/plugin-checks';
import { AccessControlPlugin } from '@mivend/plugin-access-control';
import { AnalyticsPlugin } from '@mivend/plugin-analytics';
import { CounterpartyPlugin } from '@mivend/plugin-counterparty';
import { DeferredPaymentPlugin } from '@mivend/plugin-deferred-payment';
import { DocumentsPlugin } from '@mivend/plugin-documents';
import { ErpOrderPlugin } from '@mivend/plugin-erp-order';
import { PartnersPlugin } from '@mivend/plugin-partners';
import { NumberingPlugin } from '@mivend/plugin-numbering';
import { PriceEntryPlugin } from '@mivend/plugin-price-entry';
import { RebatePlugin } from '@mivend/plugin-rebate';
import { ReservationPlugin } from '@mivend/plugin-reservation';
import { SalesPlanningPlugin } from '@mivend/plugin-sales-planning';
import { SettlementPlugin } from '@mivend/plugin-settlement';
import { TerritoriesPlugin } from '@mivend/plugin-territories';

import { ExternalApprovalListResolver } from './list/external-approval-list.resolver';
import { externalApprovalListSchema } from './list/external-approval-list.schema';
import { ExternalApprovalListService } from './list/external-approval-list.service';
import { ApprovalResendResolver, approvalResendSchema } from './resend/approval-resend.resolver';
import {
    ApprovalRedriveResolver,
    approvalRedriveSchema,
} from './redrive/approval-redrive.resolver';
import { ApprovalRedriveService } from './redrive/approval-redrive.service';
import { ApprovalResendService } from './resend/approval-resend.service';
import { ApprovalCausesResolver } from './cause/approval-causes.resolver';
import { approvalCausesSchema } from './cause/approval-causes.schema';
import {
    UnpaidDifferenceResolver,
    unpaidDifferenceSchema,
} from './prepayment/unpaid-difference.resolver';
import { PrepaymentApprovalResolver } from './prepayment/prepayment-approval.resolver';
import { prepaymentApprovalSchema } from './prepayment/prepayment-approval.schema';
import { PrepaymentApprovalService } from './prepayment/prepayment-approval.service';
import { ApprovalHealthResolver } from './health/approval-health.resolver';
import { approvalHealthSchema } from './health/approval-health.schema';
import { ApprovalHealthService } from './health/approval-health.service';
import { ApprovalInboundErrorProvider } from './health/approval-inbound-error.provider';
import { APPROVAL_ORDER_FIELDS } from './approval-order-fields';
import { ExternalApprovalRequest } from './entities/external-approval-request.entity';
import { ExternalApprovalResult } from './entities/external-approval-result.entity';
import { ExternalPlanApprovalRequest } from './entities/external-plan-approval-request.entity';
import { ExternalPlanCancelRequest, PLAN_CANCEL_PROVIDERS } from './plan-cancel/providers';
import { ExternalSliceSetRequest, SLICE_SET_PROVIDERS } from './slice-set/providers';
import { ExternalTransferApprovalRequest } from './entities/external-transfer-approval-request.entity';
import { TransferApprovalRequestService } from './transfer/transfer-approval-request.service';
import { TransferCancelSenderService } from './transfer/transfer-cancel-sender.service';
import { TransferRequestSenderService } from './transfer/transfer-request-sender.service';
import { ExternalTerritoryTaskEpisode } from './entities/external-territory-task-episode.entity';
import { ExternalCommitmentDecisionTask } from './entities/external-commitment-decision-task.entity';
import { ExternalCommitmentWarningTask } from './entities/external-commitment-warning-task.entity';
import { ExternalCommitmentNonFulfilmentRequest } from './entities/external-commitment-non-fulfilment-request.entity';
import { EquipmentSettlementPlannerService } from './equipment-settlement/equipment-settlement-planner.service';
import {
    EquipmentSettlementWithdrawResolver,
    equipmentSettlementWithdrawSchema,
} from './equipment-settlement/equipment-settlement-withdraw.resolver';
import { EquipmentSettlementFailureService } from './equipment-settlement/equipment-settlement-failure.service';
import { EquipmentSettlementWithdrawService } from './equipment-settlement/equipment-settlement-withdraw.service';
import { EquipmentSettlementResultHandler } from './equipment-settlement/equipment-settlement-result.handler';
import { NonFulfilmentFactsService } from './commitment-non-fulfilment/non-fulfilment-facts.service';
import { EquipmentShortfallPlannerService } from './equipment-shortfall/equipment-shortfall-planner.service';
import { NonFulfilmentPlannerService } from './commitment-non-fulfilment/non-fulfilment-planner.service';
import { NonFulfilmentResultHandler } from './commitment-non-fulfilment/non-fulfilment-result.handler';
import { NonFulfilmentSenderService } from './commitment-non-fulfilment/non-fulfilment-sender.service';
import { ExternalPartnerEmptyTask } from './entities/external-partner-empty-task.entity';
import { ExchangeStuckTaskService } from './exchange-stuck/exchange-stuck-task.service';
import { PartnerEmptyCloseHandler } from './partner-empty/partner-empty-close.handler';
import { PartnerEmptyHangService } from './partner-empty/partner-empty-hang.service';
import { PartnerEmptyPlannerService } from './partner-empty/partner-empty-planner.service';
import { PartnerEmptySenderService } from './partner-empty/partner-empty-sender.service';
import { PartnerEmptyService } from './partner-empty/partner-empty.service';
import { ExternalPartnerFollowupTask } from './entities/external-partner-followup-task.entity';
import { ExternalSignedCopyNoticeTask } from './entities/external-signed-copy-notice-task.entity';
import { SignedCopyNoticeCloseHandler } from './signed-copy-notice/signed-copy-notice-close.handler';
import { SignedCopyNoticeFactsService } from './signed-copy-notice/signed-copy-notice-facts.service';
import { SignedCopyNoticePlannerService } from './signed-copy-notice/signed-copy-notice-planner.service';
import { SignedCopyNoticeSenderService } from './signed-copy-notice/signed-copy-notice-sender.service';
import { PartnerFollowupCloseHandler } from './partner-followup/partner-followup-close.handler';
import { PartnerFollowupFactsService } from './partner-followup/partner-followup-facts.service';
import { PartnerFollowupPlannerService } from './partner-followup/partner-followup-planner.service';
import { PartnerFollowupSenderService } from './partner-followup/partner-followup-sender.service';
import { CommitmentDecisionCloseHandler } from './commitment-decision/commitment-decision-close.handler';
import { CommitmentDecisionFactsService } from './commitment-decision/commitment-decision-facts.service';
import { CommitmentDecisionPlannerService } from './commitment-decision/commitment-decision-planner.service';
import { CommitmentDecisionSenderService } from './commitment-decision/commitment-decision-sender.service';
import { CommitmentWarningFactsService } from './commitment-warning/commitment-warning-facts.service';
import { CommitmentWarningPlannerService } from './commitment-warning/commitment-warning-planner.service';
import { CommitmentWarningSenderService } from './commitment-warning/commitment-warning-sender.service';
import { ContractTermCloseHandler } from './contract-term/contract-term-close.handler';
import { ContractTermFactsService } from './contract-term/contract-term-facts.service';
import { ContractTermPlannerService } from './contract-term/contract-term-planner.service';
import { ContractTermSenderService } from './contract-term/contract-term-sender.service';
import { ContractTermTaskStore } from './contract-term/contract-term-task.store';
import { ExternalContractTermTask } from './entities/external-contract-term-task.entity';
import { ExternalPlanReviewTask } from './entities/external-plan-review-task.entity';
import { PlanReviewCloseHandler } from './plan-review/plan-review-close.handler';
import { PlanReviewFactsService } from './plan-review/plan-review-facts.service';
import { PlanReviewResolutionService } from './plan-review/plan-review-resolution.service';
import { PlanReviewPlannerService } from './plan-review/plan-review-planner.service';
import { PlanReviewSenderService } from './plan-review/plan-review-sender.service';
import { RangeGainTaskPlannerService } from './territory-task/range-gain-planner.service';
import { TerritoryTaskCloseHandler } from './territory-task/territory-task-close.handler';
import { TerritoryTaskPlannerService } from './territory-task/territory-task-planner.service';
import { TerritoryTaskTypeRegistrar } from './territory-task/territory-task-type.registrar';
import { TerritoryTaskSenderService } from './territory-task/territory-task-sender.service';
import { ExternalGrantApprovalRequest } from './entities/external-grant-approval-request.entity';
import { GrantApprovalRequestService } from './grant/grant-approval-request.service';
import { GrantFactsService } from './grant/grant-facts.service';
import { GrantRequestSenderService } from './grant/grant-request-sender.service';
import { GrantResultHandler } from './grant/grant-result.handler';
import { ExternalCreditTermApprovalRequest } from './entities/external-credit-term-approval-request.entity';
import { ExternalTradingPointApprovalRequest } from './entities/external-trading-point-approval-request.entity';
import { TradingPointRequestSenderService } from './trading-point/trading-point-request-sender.service';
import {
    TRADING_POINT_NOTIFICATION_TYPE,
    TradingPointApprovalRequestService,
} from './trading-point/trading-point-request.service';
import { TradingPointResultHandler } from './trading-point/trading-point-result.handler';
import { CreditTermApprovalRequestService } from './credit-term/credit-term-request.service';
import { ContractLimitContextResolver } from './contract-limit/contract-limit-context.resolver';
import { contractLimitContextSchema } from './contract-limit/contract-limit-context.schema';
import { creditLimitEntities, creditLimitProviders } from './credit-limit.registrations';
import { RebateAgreementApprovalRequestService } from './rebate-agreement/rebate-agreement-request.service';
import { RebateAgreementRequestSenderService } from './rebate-agreement/rebate-agreement-request-sender.service';
import { RebateAgreementResultHandler } from './rebate-agreement/rebate-agreement-result.handler';
import { RebateDocuments } from './rebate-agreement/rebate-document';
import { RebateProgramApprovalRequestService } from './rebate-agreement/rebate-program-request.service';
import { RebateRequestCancelService } from './rebate-agreement/rebate-request-cancel.service';
import { RebateParticipationApprovalRequestService } from './rebate-agreement/rebate-participation-request.service';
import { RebateSettlementApprovalRequestService } from './rebate-agreement/rebate-settlement-request.service';
import { ExternalRebateAgreementApprovalRequest } from './entities/external-rebate-agreement-approval-request.entity';
import { CreditTermRequestSenderService } from './credit-term/credit-term-request-sender.service';
import { CreditTermResultHandler } from './credit-term/credit-term-result.handler';
import { TransferResultHandler } from './transfer/transfer-result.handler';
import { ExternalReservationApprovalRequest } from './entities/external-reservation-approval-request.entity';
import { ReservationTermApprovalRequestService } from './reservation-term/reservation-term-request.service';
import { ReservationTermResultHandler } from './reservation-term/reservation-term-result.handler';
import { ReservationTermCancelService } from './reservation-term/reservation-term-cancel.service';
import { ReservationTermSenderService } from './reservation-term/reservation-term-sender.service';
import {
    ReservationTermUrlResolver,
    reservationTermUrlSchema,
} from './reservation-term/reservation-term-url.resolver';
import {
    ActivityApprovalUrlResolver,
    RegistryEntryApprovalUrlResolver,
    grantApprovalUrlSchema,
} from './grant/grant-approval-url.resolver';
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
import { OrderSendChecksRegistrar } from './order-send-checks.registrar';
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
import { ApprovalDueProbeService } from './sender-tick/approval-due-probe.service';
import { RequestResweepService } from './request-resweep.service';
import { APPROVAL_CAUSE_ADAPTERS } from './cause/approval-cause-adapter';
import type { ApprovalCauseAdapter } from './cause/approval-cause-adapter';
import { ApprovalCauseListener } from './cause/approval-cause.listener';
import { ApprovalCauseReevaluationService } from './cause/approval-cause-reevaluation.service';
import { CreditCauseAdapter } from './cause/credit-cause.adapter';
import { RequestSweepService } from './request-sweep.service';
import { externalApprovalTasks } from './scheduled-tasks';
import { WorkTasksResolver } from './work-tasks/work-tasks.resolver';
import { workTasksSchema } from './work-tasks/work-tasks.schema';
import { WorkTasksService } from './work-tasks/work-tasks.service';
import { EXTERNAL_APPROVALS_OPTIONS } from './types';
import type { ExternalApprovalsOptions } from './types';

@VendurePlugin({
    imports: [
        PluginCommonModule,
        AccessControlPlugin,
        AnalyticsPlugin,
        ChecksPlugin,
        CounterpartyPlugin,
        DeferredPaymentPlugin,
        DocumentsPlugin,
        ErpOrderPlugin,
        NotificationPlugin,
        NumberingPlugin,
        PartnersPlugin,
        PriceEntryPlugin,
        RebatePlugin,
        ReservationPlugin,
        SalesPlanningPlugin,
        SettlementPlugin,
        TerritoriesPlugin,
    ],
    entities: [
        ExternalApprovalRequest,
        ExternalApprovalResult,
        ExternalPlanApprovalRequest,
        ExternalPlanCancelRequest,
        ExternalSliceSetRequest,
        ExternalTransferApprovalRequest,
        ExternalGrantApprovalRequest,
        ExternalCreditTermApprovalRequest,
        ExternalTradingPointApprovalRequest,
        ...creditLimitEntities,
        ExternalRebateAgreementApprovalRequest,
        ExternalReservationApprovalRequest,
        ExternalTerritoryTaskEpisode,
        ExternalPlanReviewTask,
        ExternalCommitmentDecisionTask,
        ExternalCommitmentWarningTask,
        ExternalCommitmentNonFulfilmentRequest,
        ExternalPartnerFollowupTask,
        ExternalSignedCopyNoticeTask,
        ExternalPartnerEmptyTask,
        ExternalContractTermTask,
    ],
    exports: [
        OrderFloorGuardService,
        OrderDiscountGuardService,
        OrderPaymentGuardService,
        OrderCreditGuardService,
        ExchangeStuckTaskService,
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
        OrderSendChecksRegistrar,
        {
            provide: APPROVAL_KINDS,
            useFactory: (
                credit: CreditApprovalKind,
                floor: FloorApprovalKind,
                discount: DiscountApprovalKind,
            ): ApprovalKind[] => [credit, floor, discount],
            inject: [CreditApprovalKind, FloorApprovalKind, DiscountApprovalKind],
        },
        CreditCauseAdapter,
        {
            provide: APPROVAL_CAUSE_ADAPTERS,
            useFactory: (credit: CreditCauseAdapter): ApprovalCauseAdapter[] => [credit],
            inject: [CreditCauseAdapter],
        },
        ApprovalCauseReevaluationService,
        ApprovalCauseListener,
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
        ApprovalDueProbeService,
        SqlRequestCancelStore,
        ApprovalCancelService,
        RequestCancelSenderService,
        SqlResultStore,
        ApprovalResultService,
        ResultConsumerBootstrapService,
        ResultRetentionService,
        ApprovalHealthService,
        ApprovalInboundErrorProvider,
        PrepaymentApprovalService,
        ApprovalResendService,
        ApprovalRedriveService,
        ExternalApprovalListService,
        WorkTasksService,
        PlanFactsService,
        PlanApprovalRequestService,
        PlanRequestSenderService,
        PlanResultHandler,
        ...PLAN_CANCEL_PROVIDERS,
        ...SLICE_SET_PROVIDERS,
        TransferApprovalRequestService,
        TransferRequestSenderService,
        TransferCancelSenderService,
        TransferResultHandler,
        GrantApprovalRequestService,
        GrantFactsService,
        GrantRequestSenderService,
        GrantResultHandler,
        CreditTermApprovalRequestService,
        CreditTermRequestSenderService,
        CreditTermResultHandler,
        TradingPointApprovalRequestService,
        TradingPointRequestSenderService,
        TradingPointResultHandler,
        registerNotificationTypes([TRADING_POINT_NOTIFICATION_TYPE]),
        ...creditLimitProviders,
        RebateAgreementApprovalRequestService,
        RebateAgreementRequestSenderService,
        RebateAgreementResultHandler,
        RebateProgramApprovalRequestService,
        RebateSettlementApprovalRequestService,
        RebateParticipationApprovalRequestService,
        RebateRequestCancelService,
        RebateDocuments,
        ReservationTermApprovalRequestService,
        ReservationTermSenderService,
        ReservationTermCancelService,
        ReservationTermResultHandler,
        TerritoryTaskPlannerService,
        RangeGainTaskPlannerService,
        TerritoryTaskSenderService,
        TerritoryTaskCloseHandler,
        TerritoryTaskTypeRegistrar,
        PlanReviewFactsService,
        PlanReviewPlannerService,
        PlanReviewResolutionService,
        PlanReviewSenderService,
        PlanReviewCloseHandler,
        CommitmentDecisionFactsService,
        CommitmentDecisionPlannerService,
        CommitmentDecisionSenderService,
        CommitmentDecisionCloseHandler,
        CommitmentWarningFactsService,
        CommitmentWarningPlannerService,
        CommitmentWarningSenderService,
        NonFulfilmentFactsService,
        NonFulfilmentPlannerService,
        EquipmentShortfallPlannerService,
        NonFulfilmentSenderService,
        NonFulfilmentResultHandler,
        EquipmentSettlementPlannerService,
        EquipmentSettlementResultHandler,
        EquipmentSettlementWithdrawService,
        EquipmentSettlementFailureService,
        ContractTermFactsService,
        ContractTermTaskStore,
        ContractTermPlannerService,
        ContractTermSenderService,
        ContractTermCloseHandler,
        PartnerFollowupFactsService,
        PartnerFollowupPlannerService,
        PartnerFollowupSenderService,
        PartnerFollowupCloseHandler,
        SignedCopyNoticeFactsService,
        SignedCopyNoticePlannerService,
        SignedCopyNoticeSenderService,
        SignedCopyNoticeCloseHandler,
        PartnerEmptyHangService,
        PartnerEmptyService,
        PartnerEmptyPlannerService,
        PartnerEmptySenderService,
        PartnerEmptyCloseHandler,
        ExchangeStuckTaskService,
    ],
    shopApiExtensions: {
        schema: unpaidDifferenceSchema,
        resolvers: [UnpaidDifferenceResolver],
    },
    adminApiExtensions: {
        schema: concatAST([
            approvalHealthSchema,
            externalApprovalListSchema,
            workTasksSchema,
            prepaymentApprovalSchema,
            equipmentSettlementWithdrawSchema,
            unpaidDifferenceSchema,
            approvalCausesSchema,
            approvalResendSchema,
            approvalRedriveSchema,
            reservationTermUrlSchema,
            grantApprovalUrlSchema,
            contractLimitContextSchema,
        ]),
        resolvers: [
            ApprovalHealthResolver,
            ExternalApprovalListResolver,
            WorkTasksResolver,
            TransferApprovalUrlResolver,
            PrepaymentApprovalResolver,
            EquipmentSettlementWithdrawResolver,
            UnpaidDifferenceResolver,
            ApprovalCausesResolver,
            ApprovalResendResolver,
            ApprovalRedriveResolver,
            ReservationTermUrlResolver,
            RegistryEntryApprovalUrlResolver,
            ActivityApprovalUrlResolver,
            ContractLimitContextResolver,
        ],
    },
    configuration: (config: RuntimeVendureConfig) => {
        config.schedulerOptions.tasks = [
            ...(config.schedulerOptions.tasks ?? []),
            ...externalApprovalTasks(ExternalApprovalsPlugin.options),
        ];
        config.customFields.Order = [
            ...(config.customFields.Order ?? []),
            ...APPROVAL_ORDER_FIELDS,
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
