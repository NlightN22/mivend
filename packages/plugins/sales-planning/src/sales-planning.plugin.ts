import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { AnalyticsPlugin } from '@mivend/plugin-analytics';
import { AccessControlPlugin } from '@mivend/plugin-access-control';
import { CounterpartyPlugin } from '@mivend/plugin-counterparty';
import { NumberingPlugin } from '@mivend/plugin-numbering';

import { adminApiExtensions } from './api/admin.schema';
import { SalesPlan } from './entities/sales-plan.entity';
import { SalesPlanLine } from './entities/sales-plan-line.entity';
import { SalesPlanMetric } from './entities/sales-plan-metric.entity';
import { SalesPlanPart } from './entities/sales-plan-part.entity';
import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { PlanPartRequestPort } from './plan-part-request.port';
import { SalesPlanPartDecisionService } from './sales-plan-part-decision.service';
import { SalesPlanPartService } from './sales-plan-part.service';
import { SalesPlanCustomerGuardService } from './sales-plan-customer-guard.service';
import { SalesPlanSubjectsService } from './sales-plan-subjects.service';
import { SalesPlanDepartmentsService } from './sales-plan-departments.service';
import { SalesPlanLineWriterService } from './sales-plan-line-writer.service';
import { SalesPlanFactService } from './sales-plan-fact.service';
import { SalesPlanLifecycleService } from './sales-plan-lifecycle.service';
import { SalesPlanLinesService } from './sales-plan-lines.service';
import { SalesPlanNamesService } from './sales-plan-names.service';
import { SalesPlanReadService } from './sales-plan-read.service';
import { SalesPlanScopeService } from './sales-plan-scope.service';
import { SalesPlanWriteService } from './sales-plan-write.service';
import { SalesPlanService } from './sales-plan.service';
import { SalesPlanningResolver } from './sales-planning.resolver';

@VendurePlugin({
    imports: [
        PluginCommonModule,
        NumberingPlugin,
        AccessControlPlugin,
        AnalyticsPlugin,
        CounterpartyPlugin,
    ],
    entities: [SalesPlan, SalesPlanVersion, SalesPlanLine, SalesPlanMetric, SalesPlanPart],
    providers: [
        SalesPlanService,
        SalesPlanLifecycleService,
        SalesPlanScopeService,
        SalesPlanNamesService,
        SalesPlanReadService,
        SalesPlanLinesService,
        SalesPlanWriteService,
        SalesPlanFactService,
        SalesPlanLineWriterService,
        SalesPlanDepartmentsService,
        SalesPlanSubjectsService,
        SalesPlanPartService,
        SalesPlanPartDecisionService,
        PlanPartRequestPort,
        SalesPlanCustomerGuardService,
    ],
    exports: [
        SalesPlanService,
        SalesPlanLifecycleService,
        SalesPlanReadService,
        SalesPlanPartService,
        SalesPlanPartDecisionService,
        PlanPartRequestPort,
    ],
    adminApiExtensions: { schema: adminApiExtensions, resolvers: [SalesPlanningResolver] },
    compatibility: '>0.0.0',
})
export class SalesPlanningPlugin {}
