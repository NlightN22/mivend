import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import * as protobuf from 'protobufjs';

import { ORDER_METRICS_PROTO, TIMESTAMP_PROTO } from '../order-analytics/order-metrics.proto';
import { ORDER_SLICES_PROTO } from '../order-slices/order-slices.proto';
import { CUSTOMER_BASE_PROTO } from '../customer-base/customer-base.proto';
import { GROSS_PROFIT_PROTO } from '../gross-profit/gross-profit.proto';
import { SALES_DYNAMICS_PROTO } from '../sales-analytics/sales-dynamics.proto';
import { SALES_METRICS_PROTO } from '../sales-analytics/sales-metrics.proto';
import { ORDER_FREQUENCY_PROTO } from '../order-frequency/order-frequency.proto';
import { sliceRows } from './sales-slices-ledger';

export interface EchoOrderMetricsServer {
    address: string;
    // Every ListUnitActivity request the double received, times left out.
    unitListRequests: Array<Record<string, unknown>>;
    // Every GetActiveUnitCount request, times left out.
    activeCountRequests: Array<Record<string, unknown>>;
    // Every sales read that carried counterparty sets, times left out.
    setReadRequests: Array<Record<string, unknown>>;
    stop: () => Promise<void>;
}

// Test double of the analytics service (sale lines of ledgerFile are counted for basis SALES slices): one row whose dimension id is the JSON of what the server asked for (orders, sales; slices: one row per slice, the asked slice in `currency`).
export async function startEchoOrderMetricsServer(
    key: string,
    ledgerFile?: string,
): Promise<EchoOrderMetricsServer> {
    const root = new protobuf.Root();
    protobuf.parse(TIMESTAMP_PROTO, root);
    protobuf.parse(ORDER_METRICS_PROTO, root);
    protobuf.parse(ORDER_SLICES_PROTO, root);
    protobuf.parse(SALES_METRICS_PROTO, root);
    protobuf.parse(SALES_DYNAMICS_PROTO, root);
    protobuf.parse(GROSS_PROFIT_PROTO, root);
    protobuf.parse(CUSTOMER_BASE_PROTO, root);
    protobuf.parse(ORDER_FREQUENCY_PROTO, root);
    const loaded = grpc.loadPackageDefinition(
        protoLoader.fromJSON(root.toJSON(), { longs: String, enums: String, defaults: true }),
    ) as unknown as {
        analytics: {
            v1: {
                OrderMetricsService: grpc.ServiceClientConstructor;
                SalesMetricsService: grpc.ServiceClientConstructor;
                SalesDynamicsService: grpc.ServiceClientConstructor;
                OrderSliceMetricsService: grpc.ServiceClientConstructor;
                GrossProfitService: grpc.ServiceClientConstructor;
                CustomerBaseService: grpc.ServiceClientConstructor;
                OrderFrequencyService: grpc.ServiceClientConstructor;
            };
        };
    };
    const server = new grpc.Server();
    server.addService(loaded.analytics.v1.OrderMetricsService.service, {
        GetOrderTurnover: (
            call: grpc.ServerUnaryCall<Record<string, unknown>, unknown>,
            cb: grpc.sendUnaryData<object>,
        ) => {
            if (call.metadata.get('authorization')[0] !== `Bearer ${key}`) {
                cb({ code: grpc.status.UNAUTHENTICATED, name: 'Unauthenticated', message: '' });
                return;
            }
            const asked = { ...call.request };
            delete asked.from;
            delete asked.to;
            cb(null, {
                rows: [
                    {
                        dimensionId: JSON.stringify(asked),
                        currency: 'RUB',
                        turnover: '0.00',
                        turnoverExcludingVat: '0.00',
                        vatTotal: '0.00',
                        orderCount: '0',
                        ordersWithoutAmount: '0',
                        productQuantity: '',
                        productAmount: '',
                        productLinesWithoutAmount: '0',
                    },
                ],
            });
        },
        ListOrderTurnoverFilterValues: (
            call: grpc.ServerUnaryCall<Record<string, unknown>, unknown>,
            cb: grpc.sendUnaryData<object>,
        ) => {
            if (call.metadata.get('authorization')[0] !== `Bearer ${key}`) {
                cb({ code: grpc.status.UNAUTHENTICATED, name: 'Unauthenticated', message: '' });
                return;
            }
            cb(null, {
                values: [
                    { value: '', orderCount: '2' },
                    { value: JSON.stringify(call.request), orderCount: '5' },
                ],
            });
        },
    });
    const zero = {
        amount: '0.00',
        amountExcludingVatBasis: '0.00',
        documentCount: '0',
        documentsWithoutAmount: '0',
    };
    server.addService(loaded.analytics.v1.SalesMetricsService.service, {
        GetSalesTurnover: (
            call: grpc.ServerUnaryCall<Record<string, unknown>, unknown>,
            cb: grpc.sendUnaryData<object>,
        ) => {
            if (call.metadata.get('authorization')[0] !== `Bearer ${key}`) {
                cb({ code: grpc.status.UNAUTHENTICATED, name: 'Unauthenticated', message: '' });
                return;
            }
            const asked = { ...call.request };
            delete asked.from;
            delete asked.to;
            const sets = (call.request.counterpartySets ?? []) as Array<{
                setId: string;
                counterpartyIds: string[];
            }>;
            // A set read answers one row per set whose net sales is the number of its counterparties.
            if (sets.length > 0) {
                setReadRequests.push(asked);
                const counted = (n: number): object => ({ ...zero, amount: `${n}.00` });
                cb(null, {
                    rows: sets.map(set => ({
                        periodStart:
                            call.request.granularity === 'GRANULARITY_MONTH'
                                ? call.request.from
                                : null,
                        dimensionId: set.setId,
                        currency: 'RUB',
                        sales: counted(set.counterpartyIds.length),
                        returns: zero,
                        corrections: zero,
                        netSales: counted(set.counterpartyIds.length),
                    })),
                    correctionsWithoutEffect: '0',
                    unresolvedCurrencies: [],
                });
                return;
            }
            cb(null, {
                rows: [
                    {
                        periodStart:
                            call.request.granularity === 'GRANULARITY_MONTH'
                                ? call.request.from
                                : null,
                        dimensionId: JSON.stringify(asked),
                        currency: 'RUB',
                        sales: zero,
                        returns: zero,
                        corrections: zero,
                        netSales: zero,
                    },
                ],
                correctionsWithoutEffect: '0',
                unresolvedCurrencies: [],
            });
        },
    });
    server.addService(loaded.analytics.v1.SalesDynamicsService.service, {
        GetSalesDynamics: (
            call: grpc.ServerUnaryCall<{ query: Record<string, unknown> }, unknown>,
            cb: grpc.sendUnaryData<object>,
        ) => {
            if (call.metadata.get('authorization')[0] !== `Bearer ${key}`) {
                cb({ code: grpc.status.UNAUTHENTICATED, name: 'Unauthenticated', message: '' });
                return;
            }
            const asked = { ...call.request.query };
            delete asked.from;
            delete asked.to;
            cb(null, {
                rows: [
                    {
                        dimensionId: JSON.stringify(asked),
                        currency: 'RUB',
                        amount: '120.00',
                        documentCount: '3',
                        previous: { amount: '100.00', delta: '20.00', percent: '20.00' },
                        yearAgo: { amount: '0.00', delta: '120.00', percent: '' },
                    },
                ],
                correctionsWithoutEffect: '0',
                unresolvedCurrencies: [],
            });
        },
    });
    server.addService(loaded.analytics.v1.OrderSliceMetricsService.service, {
        GetOrderTurnoverBySlices: (
            call: grpc.ServerUnaryCall<Parameters<typeof sliceRows>[0], unknown>,
            cb: grpc.sendUnaryData<object>,
        ) => {
            if (call.metadata.get('authorization')[0] !== `Bearer ${key}`) {
                cb({ code: grpc.status.UNAUTHENTICATED, name: 'Unauthenticated', message: '' });
                return;
            }
            try {
                cb(null, { rows: sliceRows(call.request, ledgerFile) });
            } catch (error) {
                cb({
                    code: grpc.status.INVALID_ARGUMENT,
                    name: 'InvalidArgument',
                    message: String(error),
                });
            }
        },
    });
    const unitListRequests: Array<Record<string, unknown>> = [];
    const UNIT_STATES = [
        'UNIT_STATE_ACTIVE',
        'UNIT_STATE_FADING',
        'UNIT_STATE_LOST',
        'UNIT_STATE_NEW',
    ];
    const activeCountRequests: Array<Record<string, unknown>> = [];
    const setReadRequests: Array<Record<string, unknown>> = [];
    server.addService(loaded.analytics.v1.CustomerBaseService.service, {
        // One row per set (its units being the ids of the set); with a split, three values per set: dim-a 2, dim-b 5 and none 1.
        GetActiveUnitCount: (
            call: grpc.ServerUnaryCall<
                {
                    criteria: { from: object };
                    splitDimension: string;
                    unitSets: Array<{ setId: string; unitIds: string[] }>;
                },
                unknown
            >,
            cb: grpc.sendUnaryData<object>,
        ) => {
            if (call.metadata.get('authorization')[0] !== `Bearer ${key}`) {
                cb({ code: grpc.status.UNAUTHENTICATED, name: 'Unauthenticated', message: '' });
                return;
            }
            activeCountRequests.push({
                ...call.request,
                criteria: { ...call.request.criteria, from: 0, to: 0 },
            });
            if (call.request.splitDimension !== 'ACTIVITY_SPLIT_NONE') {
                const { from } = call.request.criteria;
                cb(null, {
                    rows: call.request.unitSets.flatMap(set => [
                        {
                            setId: set.setId,
                            periodStart: from,
                            dimensionId: 'dim-a',
                            activeUnits: '2',
                        },
                        {
                            setId: set.setId,
                            periodStart: from,
                            dimensionId: 'dim-b',
                            activeUnits: '5',
                        },
                        { setId: set.setId, periodStart: from, dimensionId: '', activeUnits: '1' },
                    ]),
                });
                return;
            }
            cb(null, {
                rows: call.request.unitSets.map(set => ({
                    setId: set.setId,
                    activeUnits: String(set.unitIds.length),
                })),
            });
        },
        // One unit per asked counterparty id, the state by position; pages by an offset token.
        ListUnitActivity: (
            call: grpc.ServerUnaryCall<
                {
                    criteria: { counterpartyIds: string[]; from: object; to: object };
                    states: string[];
                    pageSize: number;
                    pageToken: string;
                },
                unknown
            >,
            cb: grpc.sendUnaryData<object>,
        ) => {
            if (call.metadata.get('authorization')[0] !== `Bearer ${key}`) {
                cb({ code: grpc.status.UNAUTHENTICATED, name: 'Unauthenticated', message: '' });
                return;
            }
            const { criteria, states, pageSize, pageToken } = call.request;
            unitListRequests.push({ ...call.request, criteria: { ...criteria, from: 0, to: 0 } });
            const units = criteria.counterpartyIds.map((unitId, index) => ({
                unitId,
                state: UNIT_STATES[index % 4],
            }));
            const listed = units.filter(u => states.length === 0 || states.includes(u.state));
            const start = Number(pageToken || 0);
            const size = pageSize || 200;
            const next = start + size < listed.length ? String(start + size) : '';
            cb(null, {
                rows: listed.slice(start, start + size).map(u => ({
                    ...u,
                    shipmentDays: 4,
                    medianGapDays: '10.0',
                    amount: '100.50',
                    daysSinceLast: 20,
                    gapsSinceLast: '2.00',
                    cycleDays: 10,
                    cycleBasis: 'CYCLE_BASIS_OWN',
                })),
                nextPageToken: next,
                stateCounts: UNIT_STATES.map(state => ({
                    state,
                    units: String(units.filter(u => u.state === state).length),
                })).filter(entry => entry.units !== '0'),
            });
        },
    });
    server.addService(loaded.analytics.v1.OrderFrequencyService.service, {
        // One row per asked customer (or set), "all" when unrestricted; a time zone "foreign:<id>" adds that id as an extra row.
        GetOrderFrequency: (
            call: grpc.ServerUnaryCall<
                {
                    query: { customerIds: string[]; timeZone: string };
                    counterpartySets: Array<{ setId: string }>;
                },
                unknown
            >,
            cb: grpc.sendUnaryData<object>,
        ) => {
            if (call.metadata.get('authorization')[0] !== `Bearer ${key}`) {
                cb({ code: grpc.status.UNAUTHENTICATED, name: 'Unauthenticated', message: '' });
                return;
            }
            const { query, counterpartySets } = call.request;
            const asked = [...query.customerIds, ...counterpartySets.map(s => s.setId)];
            const foreign = query.timeZone.startsWith('foreign:') ? [query.timeZone.slice(8)] : [];
            const ids = [...(asked.length ? asked : ['all']), ...foreign];
            cb(null, {
                rows: ids.map(id => ({
                    dimensionId: id,
                    currency: 'RUB',
                    orderCount: '3',
                    ordersWithoutAmount: '0',
                    amount: '300.00',
                    averageCheck: '100.00',
                    medianIntervalDays: '',
                    intervalCount: '0',
                })),
            });
        },
    });
    server.addService(loaded.analytics.v1.GrossProfitService.service, {
        GetGrossProfit: (
            call: grpc.ServerUnaryCall<Record<string, unknown>, unknown>,
            cb: grpc.sendUnaryData<object>,
        ) => {
            if (call.metadata.get('authorization')[0] !== `Bearer ${key}`) {
                cb({ code: grpc.status.UNAUTHENTICATED, name: 'Unauthenticated', message: '' });
                return;
            }
            const asked = { ...call.request };
            delete asked.from;
            delete asked.to;
            cb(null, {
                rows: [
                    {
                        dimensionId: JSON.stringify(asked),
                        currency: '643',
                        revenueNet: '0.00',
                        coveredRevenueNet: '',
                        cost: '',
                        grossProfit: '',
                        retroBonus: '12.50',
                        coveredRetroBonus: '',
                        grossProfitBeforeRetroBonus: '',
                        coverage: { linesTotal: '3', linesWithCost: '2', linesEstimated: '1' },
                    },
                ],
            });
        },
    });
    const address = await new Promise<string>((resolve, reject) =>
        server.bindAsync('127.0.0.1:0', grpc.ServerCredentials.createInsecure(), (err, port) =>
            err ? reject(err) : resolve(`127.0.0.1:${port}`),
        ),
    );
    return {
        address,
        unitListRequests,
        activeCountRequests,
        setReadRequests,
        stop: () => {
            server.forceShutdown();
            return Promise.resolve();
        },
    };
}
