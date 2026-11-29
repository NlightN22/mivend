import { concatAST } from 'graphql';
import { LanguageCode, PluginCommonModule, VendurePlugin } from '@vendure/core';
import type { RuntimeVendureConfig, Type } from '@vendure/core';
import { CounterpartyPlugin } from '@mivend/plugin-counterparty';
import { DeferredPaymentPlugin } from '@mivend/plugin-deferred-payment';
import { ErpOrderPlugin } from '@mivend/plugin-erp-order';
import { NumberingPlugin } from '@mivend/plugin-numbering';
import { ReservationPlugin } from '@mivend/plugin-reservation';
import { SalesPlanningPlugin } from '@mivend/plugin-sales-planning';
import { SettlementPlugin } from '@mivend/plugin-settlement';

import { ExternalApprovalListResolver } from './list/external-approval-list.resolver';
import { externalApprovalListSchema } from './list/external-approval-list.schema';
import { ExternalApprovalListService } from './list/external-approval-list.service';
import { ApprovalHealthResolver } from './health/approval-health.resolver';
import { approvalHealthSchema } from './health/approval-health.schema';
import { ApprovalHealthService } from './health/approval-health.service';
import { DEFAULT_APPROVAL_STATE } from './approval-state';
import { ExternalApprovalRequest } from './entities/external-approval-request.entity';
import { ExternalApprovalResult } from './entities/external-approval-result.entity';
import { ExternalPlanApprovalRequest } from './entities/external-plan-approval-request.entity';
import { PlanApprovalRequestService } from './plan/plan-approval-request.service';
import { PlanFactsService } from './plan/plan-facts.service';
import { PlanRequestSenderService } from './plan/plan-request-sender.service';
import { PlanResultHandler } from './plan/plan-result.handler';
import { ApprovalsClient } from './approvals.client';
import { CreditFactsService } from './credit-facts.service';
import { ExternalApprovalRequestService } from './external-approval-request.service';
import { OrderApprovalFlowListener } from './order-approval-flow.listener';
import { OrderApprovalFlowService, SqlReserveForApproval } from './order-approval-flow.service';
import { OrderEditReevaluationService, SqlEditAssessment } from './order-edit-reevaluation.service';
import { SqlOrderFlowStore } from './order-flow.store';
import { OrderPlacedApprovalListener } from './order-placed.listener';
import { OverdueDaysAdapter } from './overdue-days.adapter';
import { ApprovalResultService } from './approval-result.service';
import { ResultConsumerBootstrapService } from './result-consumer.bootstrap';
import { ResultRetentionService } from './result-retention';
import { SqlResultStore } from './sql-result-store';
import { SqlRequestOutbox } from './request-outbox.store';
import { RequestSenderService } from './request-sender.service';
import { RequestSweepService } from './request-sweep.service';
import {
    createApprovalSenderTask,
    createApprovedReleaseSweepTask,
    createApprovalSweepTask,
    createPlanApprovalSenderTask,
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
        CounterpartyPlugin,
        DeferredPaymentPlugin,
        ErpOrderPlugin,
        NumberingPlugin,
        ReservationPlugin,
        SalesPlanningPlugin,
        SettlementPlugin,
    ],
    entities: [ExternalApprovalRequest, ExternalApprovalResult, ExternalPlanApprovalRequest],
    providers: [
        { provide: EXTERNAL_APPROVALS_OPTIONS, useFactory: () => ExternalApprovalsPlugin.options },
        ApprovalsClient,
        OverdueDaysAdapter,
        CreditFactsService,
        ExternalApprovalRequestService,
        OrderPlacedApprovalListener,
        SqlOrderFlowStore,
        SqlReserveForApproval,
        OrderApprovalFlowService,
        OrderApprovalFlowListener,
        SqlEditAssessment,
        OrderEditReevaluationService,
        RequestSweepService,
        SqlRequestOutbox,
        RequestSenderService,
        SqlResultStore,
        ApprovalResultService,
        ResultConsumerBootstrapService,
        ResultRetentionService,
        ApprovalHealthService,
        ExternalApprovalListService,
        PlanFactsService,
        PlanApprovalRequestService,
        PlanRequestSenderService,
        PlanResultHandler,
    ],
    adminApiExtensions: {
        schema: concatAST([approvalHealthSchema, externalApprovalListSchema]),
        resolvers: [ApprovalHealthResolver, ExternalApprovalListResolver],
    },
    configuration: (config: RuntimeVendureConfig) => {
        config.schedulerOptions.tasks = [
            ...(config.schedulerOptions.tasks ?? []),
            createApprovalSenderTask(ExternalApprovalsPlugin.options),
            createApprovalSweepTask(ExternalApprovalsPlugin.options),
            createResultRetentionTask(ExternalApprovalsPlugin.options),
            createPlanApprovalSenderTask(ExternalApprovalsPlugin.options),
            createApprovedReleaseSweepTask(ExternalApprovalsPlugin.options),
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
