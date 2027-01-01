import { ProformaDocumentLoaders } from './proforma-document-loaders.service';
import { ID } from '@vendure/common/lib/shared-types';
import { OnApplicationBootstrap } from '@nestjs/common';
import {
    EventBus,
    Order,
    OrderStateTransitionEvent,
    PluginCommonModule,
    RuntimeVendureConfig,
    RequestContext,
    TransactionalConnection,
    VendurePlugin,
} from '@vendure/core';
import { CounterpartyPlugin } from '@mivend/plugin-counterparty';
import { RebateDocumentRenderPort, RebatePlugin } from '@mivend/plugin-rebate';
import { AccessControlPlugin } from '@mivend/plugin-access-control';
import { NumberingPlugin } from '@mivend/plugin-numbering';
import { SiteLanguagePlugin } from '@mivend/plugin-site-language';
import {
    AcquiringPlugin,
    ProformaInvoice,
    ProformaInvoiceIssuedEvent,
    ProformaInvoiceService,
} from '@mivend/plugin-acquiring';
import gql from 'graphql-tag';
import { createObjectStore, OBJECT_STORE, subscribeAndLog } from 'shared';

import { loggerCtx } from './constants';
import type { DocumentsPluginOptions } from './types';
import { DocumentPdfController } from './document-pdf.controller';
import { DocumentPdfAccessService } from './document-pdf-access.service';
import { DocumentPdfStorageService } from './pdf/document-pdf-storage.service';
import { Document } from './entities/document.entity';
import { OrganizationRequisites } from './entities/organization-requisites.entity';
import { LegalNameAbbreviation } from './entities/legal-name-abbreviation.entity';
import { DocumentTemplate } from './entities/document-template.entity';
import { DocumentTemplateAdminResolver } from './templates/document-template.resolver';
import { documentTemplateSchema } from './templates/document-template.schema';
import { DocumentTemplatePdfService } from './templates/document-template-pdf.service';
import { DocumentTemplateService } from './templates/document-template.service';
import { DocumentTemplateStorageService } from './templates/document-template-storage.service';
import { ContractDocument } from './contract-forms/contract-document.entity';
import { ContractDocumentController } from './contract-forms/contract-document.controller';
import { ContractDocumentResolver } from './contract-forms/contract-document.resolver';
import { contractDocumentSchema } from './contract-forms/contract-document.schema';
import { EquipmentAnnexResolver } from './contract-forms/equipment-annex.resolver';
import { equipmentAnnexSchema } from './contract-forms/equipment-annex.schema';
import { EquipmentSettlementApplyService } from './contract-forms/equipment-settlement-apply.service';
import { EquipmentSettlementService } from './contract-forms/equipment-settlement.service';
import { EquipmentAnnexService } from './contract-forms/equipment-annex.service';
import { ContractDocumentService } from './contract-forms/contract-document.service';
import { LegalNameAbbreviationService } from './legal-name-abbreviation.service';
import { LegalNameAbbreviationAdminResolver } from './legal-name-abbreviation.resolver';
import { DocumentsService } from './documents.service';
import { ProformaInvoiceHtmlBuilder } from './pdf/proforma-invoice-html.builder';
import { SiteLanguageRenderer } from './templates/site-language-renderer.service';
import { SupersededProformaRerenderService } from './superseded-proforma-rerender.service';
import { OrganizationEventService } from './organization-event.service';
import { ProformaPrintFormsService } from './proforma-print-forms.service';
import { ProformaRequeueService } from './proforma-requeue.service';
import {
    DocumentsResolver,
    DocumentFieldResolver,
    DocumentsAdminResolver,
    OrganizationFieldResolver,
    ProformaInvoiceDocumentFieldResolver,
    ProformaInvoicePrintFormsResolver,
} from './documents.resolver';
import { shopApiExtensions } from './api/shop.schema';
import { adminApiExtensions } from './api/admin.schema';
import { PdfBrowserService } from './pdf/pdf-browser.service';
import { PdfGeneratorService } from './pdf/pdf-generator.service';
import { ContractScanVerifyService } from './scan-verification/contract-scan-verify.service';
import {
    ContractProformaCleanupService,
    CONTRACT_PROFORMA_RETENTION_MONTHS_DEFAULT,
} from './contract-proforma-cleanup.service';
import { createContractProformaCleanupTask } from './contract-proforma-cleanup.scheduled-task';

export type { DocumentsPluginOptions } from './types';

// Offline-terms payments settle to Authorized, which Vendure maps to PaymentAuthorized;
// online-stub payments settle to PaymentSettled and must be excluded from proforma generation.
const OFFLINE_TERMS_METHOD = 'offline-terms';
const PROFORMA_INVOICE_TRIGGER_STATE = 'PaymentAuthorized';

@VendurePlugin({
    imports: [
        PluginCommonModule,
        CounterpartyPlugin,
        AccessControlPlugin,
        AcquiringPlugin,
        RebatePlugin,
        NumberingPlugin,
        SiteLanguagePlugin,
    ],
    entities: [
        Document,
        OrganizationRequisites,
        LegalNameAbbreviation,
        DocumentTemplate,
        ContractDocument,
    ],
    shopApiExtensions: {
        schema: shopApiExtensions,
        resolvers: [DocumentsResolver, DocumentFieldResolver, ProformaInvoiceDocumentFieldResolver],
    },
    adminApiExtensions: {
        schema: gql`
            ${adminApiExtensions}
            ${documentTemplateSchema}
            ${contractDocumentSchema}
            ${equipmentAnnexSchema}
        `,
        resolvers: [
            DocumentsAdminResolver,
            DocumentTemplateAdminResolver,
            ContractDocumentResolver,
            EquipmentAnnexResolver,
            LegalNameAbbreviationAdminResolver,
            DocumentFieldResolver,
            OrganizationFieldResolver,
            ProformaInvoiceDocumentFieldResolver,
            ProformaInvoicePrintFormsResolver,
        ],
    },
    controllers: [DocumentPdfController, ContractDocumentController],
    providers: [
        { provide: OBJECT_STORE, useFactory: () => createObjectStore() },
        ContractDocumentService,
        EquipmentAnnexService,
        EquipmentSettlementService,
        EquipmentSettlementApplyService,
        ContractProformaCleanupService,
        ProformaDocumentLoaders,
        DocumentPdfAccessService,
        DocumentPdfStorageService,
        DocumentsService,
        DocumentTemplateService,
        DocumentTemplateStorageService,
        DocumentTemplatePdfService,
        LegalNameAbbreviationService,
        SupersededProformaRerenderService,
        SiteLanguageRenderer,
        PdfBrowserService,
        PdfGeneratorService,
        ProformaInvoiceHtmlBuilder,
        ProformaRequeueService,
        ProformaPrintFormsService,
        OrganizationEventService,
        ContractScanVerifyService,
    ],
    exports: [
        DocumentsService,
        DocumentTemplatePdfService,
        PdfGeneratorService,
        ProformaRequeueService,
        OrganizationEventService,
        EquipmentSettlementApplyService,
    ],
    configuration: (config: RuntimeVendureConfig): RuntimeVendureConfig => {
        config.schedulerOptions.tasks = [
            ...(config.schedulerOptions.tasks ?? []),
            createContractProformaCleanupTask(
                DocumentsPlugin.options.contractProformaRetentionMonths ??
                    CONTRACT_PROFORMA_RETENTION_MONTHS_DEFAULT,
            ),
        ];
        return config;
    },
    compatibility: '>0.0.0',
})
export class DocumentsPlugin implements OnApplicationBootstrap {
    static options: DocumentsPluginOptions = {};

    static init(options: DocumentsPluginOptions): typeof DocumentsPlugin {
        this.options = options;
        return DocumentsPlugin;
    }

    constructor(
        private eventBus: EventBus,
        private connection: TransactionalConnection,
        private documentsService: DocumentsService,
        private pdfGeneratorService: PdfGeneratorService,
        private proformaInvoiceService: ProformaInvoiceService,
        private supersededRerender: SupersededProformaRerenderService,
        private rebateRenderPort: RebateDocumentRenderPort,
        private siteLanguageRenderer: SiteLanguageRenderer,
    ) {}

    onApplicationBootstrap(): void {
        this.rebateRenderPort.register(this.siteLanguageRenderer);
        subscribeAndLog(
            this.eventBus,
            OrderStateTransitionEvent,
            async event => {
                if (event.toState !== PROFORMA_INVOICE_TRIGGER_STATE) return;
                await this.onOfflineTermsPaymentAuthorized(event);
            },
            loggerCtx,
        );
        subscribeAndLog(
            this.eventBus,
            ProformaInvoiceIssuedEvent,
            async event => {
                await this.ensureDocument(event.ctx, event.proformaInvoice);
                const { supersedesId } = event.proformaInvoice;
                if (supersedesId != null) await this.rerenderSuperseded(event.ctx, supersedesId);
            },
            loggerCtx,
        );
    }

    private async onOfflineTermsPaymentAuthorized(event: OrderStateTransitionEvent): Promise<void> {
        const order = await this.connection
            .getRepository(event.ctx, Order)
            .createQueryBuilder('order')
            .leftJoinAndSelect('order.payments', 'payments')
            .where('order.id = :id', { id: event.order.id })
            .getOne();
        if (!order) return;

        const isOfflineTerms = order.payments?.some(p => p.method === OFFLINE_TERMS_METHOD);
        if (!isOfflineTerms) return;

        // The split was materialized by the payment handler before this transition; read it back.
        const proformaInvoices = await this.proformaInvoiceService.findByOrderId(
            event.ctx,
            Number(order.id),
        );
        for (const proformaInvoice of proformaInvoices) {
            if (proformaInvoice.status === 'superseded') {
                await this.rerenderSuperseded(event.ctx, proformaInvoice.id);
            } else {
                await this.ensureDocument(event.ctx, proformaInvoice);
            }
        }
    }

    private async ensureDocument(
        ctx: RequestContext,
        proformaInvoice: ProformaInvoice,
    ): Promise<void> {
        const { document, created } = await this.documentsService.createProformaInvoicePlaceholder(
            ctx,
            proformaInvoice,
        );
        if (created) await this.pdfGeneratorService.enqueue(document.id);
    }

    private async rerenderSuperseded(ctx: RequestContext, proformaInvoiceId: ID): Promise<void> {
        const document = await this.supersededRerender.claim(ctx, proformaInvoiceId);
        if (document) await this.pdfGeneratorService.enqueue(document.id);
    }
}
