import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import type { RuntimeVendureConfig } from '@vendure/core';

import { RebateAccrualSlice } from './entities/rebate-accrual-slice.entity';
import { RebateAgreement } from './entities/rebate-agreement.entity';
import { RebateSettlement } from './entities/rebate-settlement.entity';
import { NumberingPlugin } from '@mivend/plugin-numbering';
import { RebateSettlementService } from './rebate-settlement.service';
import gql from 'graphql-tag';
import { AccessControlPlugin } from '@mivend/plugin-access-control';
import { RebateAgreementService } from './rebate-agreement.service';
import { RebateTemplateCatalog } from './rebate-template-catalog';
import { RebateSettlementOutboundService } from './rebate-settlement-outbound.service';
import { RebateTransferStatusService } from './rebate-transfer-status.service';
import { RebateApprovalPort } from './rebate-approval.port';
import { RebateApprovalService } from './rebate-approval.service';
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
import { createRebateAccrualTask, type RebateOptions } from './rebate-accrual.scheduled-task';
import { RebateAccrualService } from './rebate-accrual.service';
import { RebateFactPort } from './rebate-fact-source';
import { RebateTemplate } from './entities/rebate-template.entity';

@VendurePlugin({
    imports: [PluginCommonModule, NumberingPlugin, AccessControlPlugin],
    entities: [RebateTemplate, RebateAgreement, RebateAccrualSlice, RebateSettlement],
    providers: [
        RebateAccrualService,
        RebateAccrualRunService,
        RebateSettlementService,
        RebateTransferStatusService,
        RebateSettlementOutboundService,
        RebateAgreementService,
        RebateApprovalService,
        RebateApprovalPort,
        RebateReadService,
        RebateClientReadService,
        RebateRegisterService,
        RebateTemplateCatalog,
        RebateFactPort,
    ],
    exports: [
        RebateAccrualService,
        RebateSettlementService,
        RebateSettlementOutboundService,
        RebateFactPort,
        RebateApprovalService,
        RebateApprovalPort,
    ],
    adminApiExtensions: {
        schema: gql`
            ${rebateSchema}
            ${rebateRegisterSchema}
        `,
        resolvers: [RebateResolver, RebateRegisterResolver],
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
