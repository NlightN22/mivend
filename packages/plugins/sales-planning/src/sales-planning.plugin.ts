import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { NumberingPlugin } from '@mivend/plugin-numbering';

import { SalesPlan } from './entities/sales-plan.entity';
import { SalesPlanLine } from './entities/sales-plan-line.entity';
import { SalesPlanMetric } from './entities/sales-plan-metric.entity';
import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { SalesPlanLifecycleService } from './sales-plan-lifecycle.service';
import { SalesPlanService } from './sales-plan.service';

// Plans, versions and lines with the lifecycle; the API, access rights and the approvals call come in later stages.
@VendurePlugin({
    imports: [PluginCommonModule, NumberingPlugin],
    entities: [SalesPlan, SalesPlanVersion, SalesPlanLine, SalesPlanMetric],
    providers: [SalesPlanService, SalesPlanLifecycleService],
    exports: [SalesPlanService, SalesPlanLifecycleService],
    compatibility: '>0.0.0',
})
export class SalesPlanningPlugin {}
