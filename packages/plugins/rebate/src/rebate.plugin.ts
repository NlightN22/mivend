import { RebateContractDependent } from './signed-documents/rebate-contract-dependent';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import type { RuntimeVendureConfig } from '@vendure/core';

import { RebateAccrualSlice } from './entities/rebate-accrual-slice.entity';
import { RebateAgreement } from './entities/rebate-agreement.entity';
import { RebateRecipientChange } from './entities/rebate-recipient-change.entity';
import { RebateProgramAutoJoinService } from './rebate-program-auto-join.service';
import { RebateRecipientChangeService } from './rebate-recipient-change.service';
import { RebateSettlement } from './entities/rebate-settlement.entity';
import { RebateSettlementAdjustment } from './entities/rebate-settlement-adjustment.entity';
import { RebateGrowthBase } from './entities/rebate-growth-base.entity';
import { RebateGrowthBaseService } from './rebate-growth-base.service';
import { RebateSettlementLine } from './entities/rebate-settlement-line.entity';
import { RebateSettlementPart } from './entities/rebate-settlement-part.entity';
import { RebateSettlementLinesReadService } from './rebate-settlement-lines-read.service';
import { RebateSettlementLinesResolver } from './rebate-settlement-lines.resolver';
import { rebateSettlementLinesSchema } from './rebate-settlement-lines.schema';
import { RebateRecoveryService } from './rebate-recovery.service';
import { RebatePaymentPort } from './rebate-payment-port';
import { RebateSalesLinesPort } from './rebate-sales-lines';
import { RebateSettlementLinesService } from './rebate-settlement-lines.service';
import { RebateReviewResolver } from './rebate-review.resolver';
import { rebateReviewSchema } from './rebate-review.schema';
import { RebateReviewService } from './rebate-review.service';
import { RebateSettlementApprovalPort } from './rebate-settlement-approval.port';
import { RebateSettlementApprovalService } from './rebate-settlement-approval.service';
import { RebateVisibilityService } from './rebate-visibility.service';
import { RebateSettlementResendPort } from './rebate-settlement-resend.port';
import { RebateSettlementResendService } from './rebate-settlement-resend.service';
import { NumberingPlugin } from '@mivend/plugin-numbering';
import { RebateSettlementService } from './rebate-settlement.service';
import gql from 'graphql-tag';
import { AccessControlPlugin } from '@mivend/plugin-access-control';
import { ChecksPlugin } from '@mivend/plugin-checks';
import { CounterpartyPlugin } from '@mivend/plugin-counterparty';
import { createObjectStore, OBJECT_STORE } from 'shared';
import { RebateAgreementDocument } from './entities/rebate-agreement-document.entity';
import { RebateAgreementDocumentController } from './documents/rebate-agreement-document.controller';
import { RebateAgreementDocumentResolver } from './documents/rebate-agreement-document.resolver';
import { rebateAgreementDocumentSchema } from './documents/rebate-agreement-document.schema';
import { RebateAgreementDocumentService } from './documents/rebate-agreement-document.service';
import { RebateDocumentRenderPort } from './documents/rebate-document-render.port';
import { RebateDocumentStorageService } from './documents/rebate-document-storage.service';
import { RebateAgreementService } from './rebate-agreement.service';
import { MechanismTemplateReadService } from './templates/mechanism-template-read.service';
import { MechanismTemplateResolver } from './templates/mechanism-template.resolver';
import { mechanismTemplateSchema } from './templates/mechanism-template.schema';
import { MechanismTemplateSeed } from './templates/mechanism-template-seed';
import { MechanismTemplateService } from './templates/mechanism-template.service';
import { RebateSettlementOutboundService } from './rebate-settlement-outbound.service';
import { RebateSettlementPartsService } from './rebate-settlement-parts.service';
import { RebateTransferStatusService } from './rebate-transfer-status.service';
import { RebateApprovalPort } from './rebate-approval.port';
import { RebateApprovalService } from './rebate-approval.service';
import { RebateClientProgramReadService } from './rebate-client-program-read.service';
import { RebateClientReadService } from './rebate-client-read.service';
import { RebateShopResolver } from './rebate-shop.resolver';
import { rebateShopSchema } from './rebate-shop.schema';
import { RebateReadService } from './rebate-read.service';
import { RebateResolver } from './rebate.resolver';
import { rebateSchema } from './rebate.schema';
import { rebateRegisterSchema } from './rebate-register.schema';
import { RebateRegisterResolver } from './rebate-register.resolver';
import { RebateRegisterService } from './rebate-register.service';
import { RebateAccrualRunService } from './rebate-accrual-run.service';
import {
    createRebateAccrualTask,
    createRebateAutoJoinTask,
    createRebateSettlementTask,
    type RebateOptions,
} from './rebate-accrual.scheduled-task';
import { NotificationPlugin, registerNotificationTypes } from '@mivend/plugin-notification';
import { RebateAccrualReportNotice } from './entities/rebate-accrual-report-notice.entity';
import {
    RebateAccrualReportNoticeService,
    REBATE_REPORT_NOTIFICATION_TYPE,
} from './rebate-accrual-report-notice.service';
import { createRebateReportNoticeTask } from './rebate-accrual-report-notice.scheduled-task';
import { RebateAccrualService } from './rebate-accrual.service';
import { RebateFactPort } from './rebate-fact-source';
import { MechanismTemplate } from './entities/mechanism-template.entity';
import { RebateProgram } from './entities/rebate-program.entity';
import { RebateProgramParticipation } from './entities/rebate-program-participation.entity';
import { RebateProgramService } from './rebate-program.service';
import { RebateProgramJoinService } from './rebate-program-join.service';
import { RebateProgramReadService } from './rebate-program-read.service';
import { RebateProgramResolver } from './rebate-program.resolver';
import { rebateProgramSchema } from './rebate-program.schema';
import { RebateProgramApprovalPort } from './rebate-program-approval.port';
import { RebateParticipationApprovalPort } from './rebate-participation-approval.port';
import { RebateParticipationApprovalService } from './rebate-participation-approval.service';
import { RebateProgramApprovalResolver } from './rebate-program-approval.resolver';
import { RebateProgramApprovalService } from './rebate-program-approval.service';
import { RebateScopePort } from './rebate-scope-port';
import { RebateVersionService } from './rebate-version.service';
import { RebateGoodsScopePort } from './rebate-goods-scope.port';
import { RebateReserveRateService } from './rebate-reserve-rate.service';
import { RebateBelowFloorService } from './rebate-below-floor.service';
import { RebatePartnerCardResolver } from './rebate-partner-card.resolver';
import { rebatePartnerCardSchema } from './rebate-partner-card.schema';
import { RebatePartnerCardService } from './rebate-partner-card.service';
import { rebatePartiesSchema } from './rebate-parties.schema';
import { RebatePartiesResolver } from './rebate-parties.resolver';
import { RebatePublicationService } from './rebate-publication.service';
import { RebateProgramAcceptance } from './entities/rebate-program-acceptance.entity';
import { RebateProgramAcceptanceResolver } from './rebate-program-acceptance.resolver';
import { rebateProgramAcceptanceSchema } from './rebate-program-acceptance.schema';
import { RebateProgramAcceptanceService } from './rebate-program-acceptance.service';
import { RebateOverlapApproval } from './entities/rebate-overlap-approval.entity';
import { RebateOverlapApprovalPort } from './overlap/rebate-overlap-approval.port';
import { RebateOverlapResolver } from './overlap/rebate-overlap.resolver';
import { rebateOverlapSchema } from './overlap/rebate-overlap.schema';
import { RebateOverlapService } from './overlap/rebate-overlap.service';
import { RebateOverlapShareService } from './overlap/rebate-overlap-share.service';
import { RebateAgreementContract } from './entities/rebate-agreement-contract.entity';
import { RebateCoveredContractsService } from './signed-documents/rebate-covered-contracts.service';
import { RebateDocumentSubjectService } from './signed-documents/rebate-document-subject.service';
import {
    RebateAgreementCoveredContractsResolver,
    RebateSignedDocumentsResolver,
} from './signed-documents/rebate-signed-documents.resolver';
import { rebateSignedDocumentsSchema } from './signed-documents/rebate-signed-documents.schema';
import { RebateSignedDocumentsService } from './signed-documents/rebate-signed-documents.service';
import { RebateRecipientService } from './rebate-recipient.service';
import { RebateRecipientReadService } from './rebate-recipient-read.service';
import {
    RebateAgreementRecipientResolver,
    RebateAgreementRowRecipientResolver,
    RebateParticipationRecipientResolver,
    RebateSettlementCardRecipientResolver,
    RebateSettlementRowRecipientResolver,
} from './rebate-recipient-fields.resolver';

@VendurePlugin({
    imports: [
        PluginCommonModule,
        NumberingPlugin,
        AccessControlPlugin,
        ChecksPlugin,
        CounterpartyPlugin,
        NotificationPlugin,
    ],
    controllers: [RebateAgreementDocumentController],
    entities: [
        MechanismTemplate,
        RebateAgreement,
        RebateRecipientChange,
        RebateAccrualSlice,
        RebateAccrualReportNotice,
        RebateSettlement,
        RebateSettlementAdjustment,
        RebateSettlementLine,
        RebateSettlementPart,
        RebateGrowthBase,
        RebateProgram,
        RebateProgramParticipation,
        RebateProgramAcceptance,
        RebateOverlapApproval,
        RebateAgreementContract,
        RebateAgreementDocument,
    ],
    providers: [
        RebateContractDependent,
        { provide: OBJECT_STORE, useFactory: () => createObjectStore() },
        RebateAgreementDocumentService,
        RebateDocumentStorageService,
        RebateDocumentRenderPort,
        RebateSignedDocumentsService,
        RebateCoveredContractsService,
        RebateDocumentSubjectService,
        RebateOverlapService,
        RebateOverlapShareService,
        RebateOverlapApprovalPort,
        RebateAccrualService,
        RebateAccrualRunService,
        RebateAccrualReportNoticeService,
        registerNotificationTypes([REBATE_REPORT_NOTIFICATION_TYPE]),
        RebateSettlementService,
        RebateSettlementLinesService,
        RebateGrowthBaseService,
        RebateRecoveryService,
        RebateSettlementLinesReadService,
        {
            provide: RebatePaymentPort,
            useFactory: (facts: RebateFactPort) => new RebatePaymentPort(facts),
            inject: [RebateFactPort],
        },
        {
            provide: RebateSalesLinesPort,
            useFactory: (facts: RebateFactPort) => new RebateSalesLinesPort(facts),
            inject: [RebateFactPort],
        },
        RebateReviewService,
        RebateSettlementApprovalService,
        RebateVisibilityService,
        RebateSettlementApprovalPort,
        RebateSettlementResendService,
        RebateSettlementResendPort,
        RebateTransferStatusService,
        RebateSettlementOutboundService,
        RebateSettlementPartsService,
        RebateAgreementService,
        RebateApprovalService,
        RebateRecipientChangeService,
        RebateProgramAutoJoinService,
        RebateVersionService,
        RebateApprovalPort,
        RebateReadService,
        RebateClientReadService,
        RebateClientProgramReadService,
        RebateRegisterService,
        MechanismTemplateSeed,
        MechanismTemplateService,
        MechanismTemplateReadService,
        RebateFactPort,
        RebateProgramService,
        RebateProgramApprovalService,
        RebateProgramApprovalPort,
        RebateParticipationApprovalService,
        RebateParticipationApprovalPort,
        RebateProgramJoinService,
        RebateProgramAcceptanceService,
        RebateProgramReadService,
        RebateScopePort,
        RebateGoodsScopePort,
        RebateReserveRateService,
        RebateBelowFloorService,
        RebatePartnerCardService,
        RebateRecipientService,
        RebateRecipientReadService,
        RebatePublicationService,
    ],
    exports: [
        RebateRecipientChangeService,
        RebateDocumentRenderPort,
        MechanismTemplateReadService,
        RebateAccrualService,
        RebateSettlementService,
        RebateSettlementOutboundService,
        RebateSettlementPartsService,
        RebateFactPort,
        RebateSalesLinesPort,
        RebatePaymentPort,
        RebateScopePort,
        RebateGoodsScopePort,
        RebateReserveRateService,
        RebateBelowFloorService,
        RebateApprovalService,
        RebateRecipientChangeService,
        RebateApprovalPort,
        RebateProgramApprovalService,
        RebateProgramApprovalPort,
        RebateParticipationApprovalService,
        RebateParticipationApprovalPort,
        RebateSettlementApprovalService,
        RebateSettlementApprovalPort,
        RebateSettlementResendPort,
        RebateOverlapService,
        RebateOverlapApprovalPort,
        RebateVisibilityService,
    ],
    adminApiExtensions: {
        schema: gql`
            ${rebateSchema}
            ${rebateRegisterSchema}
            ${rebateReviewSchema}
            ${rebateSettlementLinesSchema}
            ${rebateProgramSchema}
            ${rebateProgramAcceptanceSchema}
            ${rebatePartnerCardSchema}
            ${mechanismTemplateSchema}
            ${rebatePartiesSchema}
            ${rebateOverlapSchema}
            ${rebateSignedDocumentsSchema}
            ${rebateAgreementDocumentSchema}
        `,
        resolvers: [
            RebateResolver,
            RebateRegisterResolver,
            RebateReviewResolver,
            RebateSettlementLinesResolver,
            RebateProgramResolver,
            RebateProgramAcceptanceResolver,
            RebateProgramApprovalResolver,
            RebatePartnerCardResolver,
            MechanismTemplateResolver,
            RebatePartiesResolver,
            RebateOverlapResolver,
            RebateSignedDocumentsResolver,
            RebateAgreementDocumentResolver,
            RebateAgreementCoveredContractsResolver,
            RebateAgreementRecipientResolver,
            RebateAgreementRowRecipientResolver,
            RebateSettlementRowRecipientResolver,
            RebateSettlementCardRecipientResolver,
            RebateParticipationRecipientResolver,
        ],
    },
    shopApiExtensions: {
        schema: gql`
            ${rebateShopSchema}
        `,
        resolvers: [RebateShopResolver],
    },
    configuration: (config: RuntimeVendureConfig) => {
        config.schedulerOptions.tasks = [
            ...(config.schedulerOptions.tasks ?? []),
            createRebateAccrualTask(RebatePlugin.options),
            createRebateAutoJoinTask(RebatePlugin.options),
            createRebateSettlementTask(RebatePlugin.options),
            createRebateReportNoticeTask(RebatePlugin.options),
        ];
        return config;
    },
    compatibility: '>0.0.0',
})
export class RebatePlugin {
    static options: RebateOptions = { instanceType: 'branch' };

    static init(options: RebateOptions): typeof RebatePlugin {
        this.options = options;
        return RebatePlugin;
    }
}
