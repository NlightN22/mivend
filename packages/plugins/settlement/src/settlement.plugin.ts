import {
    LanguageCode,
    PluginCommonModule,
    RuntimeVendureConfig,
    VendurePlugin,
} from '@vendure/core';
import { AccessControlPlugin } from '@mivend/plugin-access-control';
import { StaffSearchPlugin } from '@mivend/plugin-staff-search';
import { SettlementSearchProvider } from './settlement-search.provider';
import { CounterpartyPlugin } from '@mivend/plugin-counterparty';
import { RebatePlugin } from '@mivend/plugin-rebate';
import { RebatePaymentsAdapter } from './rebate-payments.adapter';

import { SettlementBalance } from './entities/settlement-balance.entity';
import { SettlementDocumentType } from './entities/settlement-document-type.entity';
import { SettlementDocumentEntry } from './entities/settlement-document-entry.entity';
import { SettlementDocument } from './entities/settlement-document.entity';
import { SettlementTurnoverDaily } from './entities/settlement-turnover-daily.entity';
import { SettlementTurnoverRollupService } from './settlement-turnover-rollup.service';
import { ManagerCardService } from './manager-card.service';
import { SettlementOrderLink } from './entities/settlement-order-link.entity';
import { CounterpartyFinanceService } from './counterparty-finance.service';
import { CounterpartyMetricsService } from './counterparty-metrics.service';
import { SettlementBalanceService } from './settlement-balance.service';
import { SettlementCounterpartyListener } from './settlement-counterparty.listener';
import { SettlementDocumentService } from './settlement-document.service';
import { SettlementDocumentTypeService } from './settlement-document-type.service';
import { SettlementPendingService } from './settlement-pending.service';
import { SettlementReferenceResolver } from './settlement-reference-resolver';
import { adminApiExtensions } from './api/admin.schema';
import { shopApiExtensions } from './api/shop.schema';
import { SettlementAdminListService } from './settlement-admin-list.service';
import { SettlementSuggestService } from './settlement-suggest.service';
import { SettlementAdminResolver } from './settlement-admin.resolver';
import { createSettlementReconcileTask } from './settlement-reconcile.scheduled-task';
import { SettlementReconcileService } from './settlement-reconcile.service';
import { createSettlementRetentionTask } from './settlement-retention.scheduled-task';
import { SettlementRetentionService } from './settlement-retention.service';
import { SettlementShopResolver } from './settlement-shop.resolver';
import { OverdueBreakdownService } from './overdue-breakdown.service';
import { SettlementShopService } from './settlement-shop.service';
import { DEFAULT_RETENTION_MONTHS } from './types';

@VendurePlugin({
    imports: [
        StaffSearchPlugin,
        PluginCommonModule,
        CounterpartyPlugin,
        AccessControlPlugin,
        RebatePlugin,
    ],
    entities: [
        SettlementDocument,
        SettlementDocumentEntry,
        SettlementOrderLink,
        SettlementBalance,
        SettlementDocumentType,
        SettlementTurnoverDaily,
    ],
    adminApiExtensions: { schema: adminApiExtensions, resolvers: [SettlementAdminResolver] },
    shopApiExtensions: { schema: shopApiExtensions, resolvers: [SettlementShopResolver] },
    providers: [
        SettlementSearchProvider,
        SettlementReferenceResolver,
        SettlementDocumentService,
        SettlementBalanceService,
        SettlementDocumentTypeService,
        SettlementPendingService,
        SettlementRetentionService,
        SettlementReconcileService,
        SettlementCounterpartyListener,
        SettlementShopService,
        SettlementAdminListService,
        SettlementSuggestService,
        CounterpartyMetricsService,
        CounterpartyFinanceService,
        OverdueBreakdownService,
        ManagerCardService,
        SettlementTurnoverRollupService,
        RebatePaymentsAdapter,
    ],
    exports: [
        SettlementDocumentService,
        SettlementBalanceService,
        SettlementDocumentTypeService,
        SettlementPendingService,
        SettlementShopService,
        CounterpartyMetricsService,
        CounterpartyFinanceService,
    ],
    configuration: (config: RuntimeVendureConfig) => {
        config.customFields.GlobalSettings = [
            ...(config.customFields.GlobalSettings ?? []),
            {
                name: 'settlementRetentionMonths',
                type: 'int' as const,
                nullable: true,
                public: false,
                defaultValue: DEFAULT_RETENTION_MONTHS,
                label: [
                    {
                        languageCode: LanguageCode.en,
                        value: 'Settlement documents: keep history before the debt window for (months)',
                    },
                ],
            },
        ];
        config.schedulerOptions.tasks = [
            ...(config.schedulerOptions.tasks ?? []),
            createSettlementRetentionTask(),
            createSettlementReconcileTask(),
        ];
        return config;
    },
    compatibility: '>0.0.0',
})
export class SettlementPlugin {}
