import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type {
    OrderLine,
    RequestContext,
    StockLocation,
    TransactionalConnection,
} from '@vendure/core';
import { DataSource } from 'typeorm';
import type { EntityManager } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    ctxQuery,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
    withAggregateLock,
} from 'shared';

import { BranchStockLocationStrategy } from '../../branch-stock-location.strategy';

// Core modifyOrder writes stock before the order; reserve and the staff edits write the order first.
// Without the strategy's lock the two cross (Postgres 40P01); see docs/concurrency.md "Lock ordering".
const { schema, extra } = testSchemaOptions('erp_integration_modify_order_lock_order');
const GATE_MS = 1500;

let dataSource: DataSource;
let connection: TransactionalConnection;
let strategy: BranchStockLocationStrategy;

const txCtx = (em: EntityManager): RequestContext => ({ em }) as unknown as RequestContext;
const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

function gate(): { open: () => void; wait: () => Promise<void> } {
    let open!: () => void;
    const opened = new Promise<void>(resolve => (open = resolve));
    return { open, wait: () => Promise.race([opened, sleep(GATE_MS)]) };
}

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [],
        synchronize: false,
    });
    await dataSource.initialize();
    await dataSource.query(`CREATE TABLE "order" (id serial PRIMARY KEY, state varchar NOT NULL,
        "customFieldsBranchid" varchar, note varchar, flag boolean NOT NULL DEFAULT false)`);
    await dataSource.query(`CREATE TABLE order_line (id serial PRIMARY KEY, "orderId" int NOT NULL,
        "productVariantId" int NOT NULL)`);
    await dataSource.query(`CREATE TABLE stock_level (id serial PRIMARY KEY,
        "productVariantId" int NOT NULL, "stockLocationId" int NOT NULL, "stockAllocated" int NOT NULL DEFAULT 0)`);
    const base = createTestConnection(dataSource);
    connection = {
        withTransaction: base.withTransaction.bind(base),
        getRepository: (ctx: RequestContext, entity: unknown) =>
            typeof entity === 'function'
                ? { findOne: async () => ({ stockOnHand: 100, stockAllocated: 0 }) }
                : base.getRepository(ctx, entity as never),
    } as unknown as TransactionalConnection;
    strategy = new BranchStockLocationStrategy();
    Object.assign(strategy, {
        connection,
        availabilityService: { findBranchStockLocationIds: async () => ['1'] },
    });
});

beforeEach(async () => {
    await dataSource.query('TRUNCATE "order", order_line, stock_level RESTART IDENTITY');
    await dataSource.query(
        `INSERT INTO stock_level ("productVariantId", "stockLocationId") VALUES (1, 1), (2, 1)`,
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

async function seedOrder(
    state: string,
    variantIds: number[],
): Promise<{ orderId: number; lineIds: number[] }> {
    const [{ id }] = await dataSource.query(
        `INSERT INTO "order" (state, "customFieldsBranchid") VALUES ($1, 'branch-1') RETURNING id`,
        [state],
    );
    const lineIds: number[] = [];
    for (const variantId of variantIds) {
        const [{ id: lineId }] = await dataSource.query(
            `INSERT INTO order_line ("orderId", "productVariantId") VALUES ($1, $2) RETURNING id`,
            [id, variantId],
        );
        lineIds.push(lineId);
    }
    return { orderId: id, lineIds };
}

// What core does for one adjusted line: the stock location strategy, then the stock row write.
async function coreStockWrite(
    ctx: RequestContext,
    lineId: number,
    variantId: number,
): Promise<void> {
    const line = { id: lineId, productVariantId: variantId } as unknown as OrderLine;
    const location = { id: 1 } as unknown as StockLocation;
    await strategy.forAllocation(ctx, [location], line, 2);
    await ctxQuery(
        connection,
        ctx,
        `UPDATE stock_level SET "stockAllocated" = "stockAllocated" + 2 WHERE "productVariantId" = $1`,
        [variantId],
    );
}

describe('core modifyOrder against order-first writers (integration, real Postgres)', () => {
    it('a modify of an order that reserve touched first does not deadlock with it', async () => {
        const { orderId, lineIds } = await seedOrder('Modifying', [1]);
        const reserveHoldsOrder = gate();
        const modifyWroteStock = gate();

        const reserve = withAggregateLock(
            connection,
            testRequestContext,
            `reserve-order:${orderId}`,
            async tx => {
                await ctxQuery(connection, tx, 'UPDATE "order" SET flag = true WHERE id = $1', [
                    orderId,
                ]);
                reserveHoldsOrder.open();
                await modifyWroteStock.wait();
                await ctxQuery(
                    connection,
                    tx,
                    `SELECT id FROM stock_level WHERE "productVariantId" = 1 ORDER BY id FOR UPDATE`,
                );
            },
        );
        const modify = (async () => {
            await reserveHoldsOrder.wait();
            await dataSource.transaction(async em => {
                const tx = txCtx(em);
                await coreStockWrite(tx, lineIds[0], 1);
                modifyWroteStock.open();
                await ctxQuery(
                    connection,
                    tx,
                    `UPDATE "order" SET note = 'modified' WHERE id = $1`,
                    [orderId],
                );
            });
        })();

        const results = await Promise.allSettled([reserve, modify]);
        expect(results.map(r => r.status)).toEqual(['fulfilled', 'fulfilled']);
        const [{ note, flag }] = await dataSource.query(
            `SELECT note, flag FROM "order" WHERE id = $1`,
            [orderId],
        );
        expect({ note, flag }).toEqual({ note: 'modified', flag: true });
    });

    it('two modifies of orders sharing two variants in opposite line order do not deadlock', async () => {
        const a = await seedOrder('Modifying', [1, 2]);
        const b = await seedOrder('Modifying', [2, 1]);
        const aWrote = gate();
        const bWrote = gate();

        const modify = (
            order: typeof a,
            variants: number[],
            mine: ReturnType<typeof gate>,
            other: ReturnType<typeof gate>,
        ): Promise<void> =>
            dataSource.transaction(async em => {
                const tx = txCtx(em);
                await coreStockWrite(tx, order.lineIds[0], variants[0]);
                mine.open();
                await other.wait();
                await coreStockWrite(tx, order.lineIds[1], variants[1]);
            });

        const results = await Promise.allSettled([
            modify(a, [1, 2], aWrote, bWrote),
            modify(b, [2, 1], bWrote, aWrote),
        ]);
        expect(results.map(r => r.status)).toEqual(['fulfilled', 'fulfilled']);
        const rows = await dataSource.query('SELECT "stockAllocated" FROM stock_level ORDER BY id');
        expect(rows.map((r: { stockAllocated: number }) => r.stockAllocated)).toEqual([4, 4]);
    });

    it('leaves an order outside Modifying untouched by the lock (placement allocates under its own locks)', async () => {
        const { orderId, lineIds } = await seedOrder('PaymentAuthorized', [1]);
        await withAggregateLock(
            connection,
            testRequestContext,
            `reserve-order:${orderId}`,
            async () => {
                const finished = await Promise.race([
                    dataSource
                        .transaction(async em => coreStockWrite(txCtx(em), lineIds[0], 1))
                        .then(() => true),
                    sleep(GATE_MS).then(() => false),
                ]);
                expect(finished).toBe(true);
            },
        );
    });
});
