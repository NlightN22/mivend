import { PluginCommonModule, VendurePlugin } from '@vendure/core';

import { RebateAccrualSlice } from './entities/rebate-accrual-slice.entity';
import { RebateAgreement } from './entities/rebate-agreement.entity';
import { RebateSettlement } from './entities/rebate-settlement.entity';
import { RebateAccrualService } from './rebate-accrual.service';
import { RebateFactSource, UnavailableRebateFactSource } from './rebate-fact-source';
import { RebateTemplate } from './entities/rebate-template.entity';

@VendurePlugin({
    imports: [PluginCommonModule],
    entities: [RebateTemplate, RebateAgreement, RebateAccrualSlice, RebateSettlement],
    providers: [
        RebateAccrualService,
        { provide: RebateFactSource, useClass: UnavailableRebateFactSource },
    ],
    exports: [RebateAccrualService, RebateFactSource],
    compatibility: '>0.0.0',
})
export class RebatePlugin {}
