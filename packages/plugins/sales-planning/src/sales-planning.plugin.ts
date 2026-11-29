import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { AccessControlPlugin } from '@mivend/plugin-access-control';
import { CounterpartyPlugin } from '@mivend/plugin-counterparty';
import { NumberingPlugin } from '@mivend/plugin-numbering';

import { adminApiExtensions } from './api/admin.schema';
import { SalesPlan } from './entities/sales-plan.entity';
import { SalesPlanLine } from './entities/sales-plan-line.entity';
import { SalesPlanMetric } from './entities/sales-plan-metric.entity';
import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { SalesPlanLifecycleService } from './sales-plan-lifecycle.service';
import { SalesPlanNamesService } from './sales-plan-names.service';
import { SalesPlanReadService } from './sales-plan-read.service';
import { SalesPlanScopeService } from './sales-plan-scope.service';
import { SalesPlanWriteService } from './sales-plan-write.service';
import { SalesPlanService } from './sales-plan.service';
import { SalesPlanningResolver } from './sales-planning.resolver';

@VendurePlugin({
    imports: [PluginCommonModule, NumberingPlugin, AccessControlPlugin, CounterpartyPlugin],
    entities: [SalesPlan, SalesPlanVersion, SalesPlanLine, SalesPlanMetric],
    providers: [
        SalesPlanService,
        SalesPlanLifecycleService,
        SalesPlanScopeService,
        SalesPlanNamesService,
        SalesPlanReadService,
        SalesPlanWriteService,
    ],
    exports: [SalesPlanService, SalesPlanLifecycleService, SalesPlanReadService],
    adminApiExtensions: { schema: adminApiExtensions, resolvers: [SalesPlanningResolver] },
    compatibility: '>0.0.0',
})
export class SalesPlanningPlugin {}
