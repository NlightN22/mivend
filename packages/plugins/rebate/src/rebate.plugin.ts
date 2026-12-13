import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import type { RuntimeVendureConfig } from '@vendure/core';

import { RebateAccrualSlice } from './entities/rebate-accrual-slice.entity';
import { RebateAgreement } from './entities/rebate-agreement.entity';
import { RebateSettlement } from './entities/rebate-settlement.entity';
import { NumberingPlugin } from '@mivend/plugin-numbering';
import { RebateSettlementService } from './rebate-settlement.service';
import { RebateAccrualRunService } from './rebate-accrual-run.service';
import { createRebateAccrualTask, type RebateOptions } from './rebate-accrual.scheduled-task';
import { RebateAccrualService } from './rebate-accrual.service';
import { RebateFactPort } from './rebate-fact-source';
import { RebateTemplate } from './entities/rebate-template.entity';

@VendurePlugin({
    imports: [PluginCommonModule, NumberingPlugin],
    entities: [RebateTemplate, RebateAgreement, RebateAccrualSlice, RebateSettlement],
    providers: [
        RebateAccrualService,
        RebateAccrualRunService,
        RebateSettlementService,
        RebateFactPort,
    ],
    exports: [RebateAccrualService, RebateSettlementService, RebateFactPort],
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
