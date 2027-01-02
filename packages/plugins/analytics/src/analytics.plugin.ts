import { concatAST } from 'graphql';
import { discountBonusReportSchema } from './discount-bonus-report/discount-bonus-report.schema';
import { OrganizationSplitService } from './order-slices/organization-split.service';
import { PluginCommonModule, Type, VendurePlugin } from '@vendure/core';
import { AccessControlPlugin } from '@mivend/plugin-access-control';
import { CounterpartyPlugin } from '@mivend/plugin-counterparty';

import { AnalyticsResolver } from './analytics.resolver';
import { adminApiSchema } from './analytics.schema';
import { DiscountBonusReportResolver } from './discount-bonus-report/discount-bonus-report.resolver';
import { DiscountBonusReportService } from './discount-bonus-report/discount-bonus-report.service';
import { ReportPartnerPort } from './discount-bonus-report/report-ports';
import { OrderAnalyticsGroupsResolver } from './order-analytics/order-analytics-groups.resolver';
import { OrderAnalyticsGroupsService } from './order-analytics/order-analytics-groups.service';
import { OrderAnalyticsEntityNamesService } from './order-analytics/order-analytics-entity-names.service';
import { SalesCurrencyResolverService } from './sales-analytics/sales-currency-resolver.service';
import { OrderAnalyticsFilterValuesService } from './order-analytics/order-analytics-filter-values.service';
import { OrderAnalyticsLabelsService } from './order-analytics/order-analytics-labels.service';
import { OrderAnalyticsResolver } from './order-analytics/order-analytics.resolver';
import { OrderAnalyticsScopeService } from './order-analytics/order-analytics-scope.service';
import { OrderAnalyticsService } from './order-analytics/order-analytics.service';
import { GrossProfitAnalyticsService } from './gross-profit/gross-profit-analytics.service';
import { GrossProfitClient } from './gross-profit/gross-profit.client';
import { OrderMetricsClient } from './order-analytics/order-metrics.client';
import { CustomerBaseAnalyticsService } from './customer-base/customer-base-analytics.service';
import { CustomerBaseClient } from './customer-base/customer-base.client';
import { RebateTurnoverAdapter } from './order-slices/rebate-turnover.adapter';
import { SalesLinesAdapter } from './sales-lines/sales-lines.adapter';
import { SalesLinesClient } from './sales-lines/sales-lines.client';
import { WeightFactReader } from './sales-lines/weight-fact.reader';
import { PartnerCommitmentFactAdapter } from './order-slices/partner-commitment-fact.adapter';
import { ContractConsumptionAdapter } from './order-slices/contract-consumption.adapter';
import { CounterpartyMarginAdapter } from './gross-profit/counterparty-margin.adapter';
import { CounterpartyTurnoverAdapter } from './order-slices/counterparty-turnover.adapter';
import { OrderSliceAnalyticsService } from './order-slices/order-slice-analytics.service';
import { OrderSlicesClient } from './order-slices/order-slices.client';
import { PaymentCycleClient } from './payment-cycle/payment-cycle.client';
import { SalesAnalyticsResolver } from './sales-analytics/sales-analytics.resolver';
import { SalesAnalyticsService } from './sales-analytics/sales-analytics.service';
import { SalesClientTotalsService } from './sales-analytics/sales-client-totals.service';
import { SalesMetricsClient } from './sales-analytics/sales-metrics.client';
import { ANALYTICS_PLUGIN_OPTIONS } from './types';
import { RebatePlugin } from '@mivend/plugin-rebate';
import { SalesConcentrationClient } from './sales-concentration/sales-concentration.client';
import { SalesConcentrationResolver } from './sales-concentration/sales-concentration.resolver';
import { salesConcentrationSchema } from './sales-concentration/sales-concentration.schema';
import { addConcentrationSettings } from './sales-concentration/sales-concentration-settings';
import { SalesTopSetsService } from './sales-top-sets/sales-top-sets.service';
import { SalesConcentrationService } from './sales-concentration/sales-concentration.service';
import { OrderFrequencyClient } from './order-frequency/order-frequency.client';
import { OrderFrequencyResolver } from './order-frequency/order-frequency.resolver';
import { orderFrequencySchema } from './order-frequency/order-frequency.schema';
import { OrderFrequencyService } from './order-frequency/order-frequency.service';
import { SalesDynamicsCardResolver } from './sales-dynamics-card/sales-dynamics-card.resolver';
import { salesDynamicsCardSchema } from './sales-dynamics-card/sales-dynamics-card.schema';
import { SalesDynamicsCardService } from './sales-dynamics-card/sales-dynamics-card.service';
import { ClientTurnoverSeriesService } from './client-turnover/client-turnover-series.service';
import type { AnalyticsPluginOptions } from './types';

@VendurePlugin({
    imports: [PluginCommonModule, CounterpartyPlugin, AccessControlPlugin, RebatePlugin],
    providers: [
        { provide: ANALYTICS_PLUGIN_OPTIONS, useFactory: () => AnalyticsPlugin.options },
        OrderMetricsClient,
        OrderAnalyticsScopeService,
        OrderAnalyticsLabelsService,
        SalesCurrencyResolverService,
        OrderAnalyticsEntityNamesService,
        OrderAnalyticsGroupsService,
        OrderAnalyticsService,
        OrderSlicesClient,
        PaymentCycleClient,
        OrganizationSplitService,
        ContractConsumptionAdapter,
        CounterpartyTurnoverAdapter,
        CounterpartyMarginAdapter,
        RebateTurnoverAdapter,
        SalesLinesClient,
        WeightFactReader,
        SalesLinesAdapter,
        PartnerCommitmentFactAdapter,
        OrderSliceAnalyticsService,
        CustomerBaseClient,
        CustomerBaseAnalyticsService,
        OrderAnalyticsFilterValuesService,
        GrossProfitClient,
        GrossProfitAnalyticsService,
        DiscountBonusReportService,
        ReportPartnerPort,
        SalesMetricsClient,
        SalesAnalyticsService,
        SalesClientTotalsService,
        ClientTurnoverSeriesService,
        SalesDynamicsCardService,
        SalesConcentrationClient,
        SalesConcentrationService,
        SalesTopSetsService,
        OrderFrequencyClient,
        OrderFrequencyService,
    ],
    exports: [
        WeightFactReader,
        GrossProfitAnalyticsService,
        ReportPartnerPort,
        OrderAnalyticsService,
        OrderSliceAnalyticsService,
        CustomerBaseAnalyticsService,
        SalesAnalyticsService,
        SalesClientTotalsService,
        ClientTurnoverSeriesService,
        SalesDynamicsCardService,
        SalesTopSetsService,
    ],
    adminApiExtensions: {
        schema: concatAST([
            adminApiSchema,
            discountBonusReportSchema,
            salesDynamicsCardSchema,
            salesConcentrationSchema,
            orderFrequencySchema,
        ]),
        resolvers: [
            AnalyticsResolver,
            OrderAnalyticsResolver,
            OrderAnalyticsGroupsResolver,
            SalesAnalyticsResolver,
            DiscountBonusReportResolver,
            SalesDynamicsCardResolver,
            SalesConcentrationResolver,
            OrderFrequencyResolver,
        ],
    },
    configuration: addConcentrationSettings,
    compatibility: '>0.0.0',
})
export class AnalyticsPlugin {
    static options: AnalyticsPluginOptions = {};

    static init(options: AnalyticsPluginOptions): Type<AnalyticsPlugin> {
        this.options = options;
        return AnalyticsPlugin;
    }
}
