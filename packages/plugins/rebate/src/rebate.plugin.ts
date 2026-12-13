import { PluginCommonModule, VendurePlugin } from '@vendure/core';

import { RebateAccrualSlice } from './entities/rebate-accrual-slice.entity';
import { RebateAgreement } from './entities/rebate-agreement.entity';
import { RebateSettlement } from './entities/rebate-settlement.entity';
import { RebateTemplate } from './entities/rebate-template.entity';

@VendurePlugin({
    imports: [PluginCommonModule],
    entities: [RebateTemplate, RebateAgreement, RebateAccrualSlice, RebateSettlement],
    compatibility: '>0.0.0',
})
export class RebatePlugin {}
