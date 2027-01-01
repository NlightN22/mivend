import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';
import { Contract } from '@mivend/plugin-counterparty';
import type { AccessScopeService } from '@mivend/plugin-access-control';

import { ContractDefectListService } from '../../contract-defect-list.service';
import { localDay } from './contract-defect-kit';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

let f: PartnerFixture;
let service: ContractDefectListService;
let seq = 0;
const scope = { kind: 'all', manager: '1', branch: 'branch-a' };

const accessScope = {
    resolveCounterpartyScope: async () => ({ ...scope }),
    applyOwnCounterpartyFilter: (qb: { andWhere: (s: string, p: object) => void }) =>
        qb.andWhere(`c."assignedManagerId" = :ownAdmin`, { ownAdmin: scope.manager }),
    managerClause: () => ({
        sql: `c."assignedManagerId" IN (:...visibleManagerIds)`,
        params: { visibleManagerIds: [scope.manager] },
    }),
} as unknown as AccessScopeService;

beforeAll(async () => {
    f = await createPartnerFixture('partners_contract_defects');
    await f.dataSource.query(
        `CREATE TABLE "contract_file" ("id" serial PRIMARY KEY, "contractId" integer NOT NULL, "kind" varchar NOT NULL, "confirmedAt" timestamp);
         CREATE TABLE "organization_requisites" ("id" serial PRIMARY KEY, "erpId" varchar NOT NULL, "legalName" varchar NOT NULL);
         INSERT INTO "organization_requisites" ("erpId", "legalName") VALUES ('org-known', 'Known Org'), ('org-other', 'Other Org')`,
    );
    service = new ContractDefectListService(f.connection, accessScope);
});
beforeEach(async () => {
    await f.reset();
    await f.dataSource.query('TRUNCATE "contract_file" RESTART IDENTITY');
    Object.assign(scope, { kind: 'all', manager: '1', branch: 'branch-a' });
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const cleanTerm = { validFrom: '2020-01-01', validTo: localDay(400) };
const makeContract = async (
    counterpartyId: number,
    over: Partial<Contract> = {},
    files: Array<{ kind: string; confirmed?: boolean }> = [{ kind: 'scan', confirmed: true }],
): Promise<Contract> => {
    seq += 1;
    const saved = await f.dataSource.getRepository(Contract).save(
        new Contract({
            erpId: `defect-${seq}`,
            number: `D-${seq}`,
            counterpartyId: String(counterpartyId),
            organizationId: 'org-known',
            priceTypeId: 'price',
            contractKind: 'main',
            contractType: 'supply',
            currency: 'RUB',
            isActive: true,
            isCustomerContract: true,
            controlledIndividually: false,
            ...cleanTerm,
            ...over,
        } as never),
    );
    for (const file of files)
        await f.dataSource.query(
            `INSERT INTO "contract_file" ("contractId", "kind", "confirmedAt") VALUES ($1, $2, $3)`,
            [saved.id, file.kind, file.confirmed ? new Date() : null],
        );
    return saved;
};
const counterparty = async (name: string, manager = '1', branch = 'branch-a'): Promise<number> => {
    const id = await f.counterparty(name);
    await f.dataSource.query(
        `UPDATE counterparty SET "assignedManagerId" = $2, "branchId" = $3 WHERE id = $1`,
        [id, manager, branch],
    );
    return id;
};
type Options = NonNullable<Parameters<ContractDefectListService['list']>[1]['options']>;
const run = (options: Options = {}): ReturnType<ContractDefectListService['list']> =>
    service.list(f.ctx, { options });
const numbers = async (options: Options = {}): Promise<string[]> =>
    (await run(options)).items.map(i => i.number).sort();

describe('contract defects', () => {
    it('gives each rule its fixture contract with exact codes and leaves a clean contract out', async () => {
        const cp = await counterparty('Alpha');
        const fixtures: Array<
            [string, Partial<Contract>, Array<{ kind: string; confirmed?: boolean }>?]
        > = [
            ['no-term', { validTo: null }],
            ['expired-still-live', { validTo: localDay(-1) }],
            ['close-blocked', { closeBlockers: ['open-debt'] as never }],
            ['no-scan', {}, []],
            ['scan-unconfirmed', {}, [{ kind: 'scan' }]],
            ['no-organization', { organizationId: '' }],
            ['unknown-organization', { organizationId: 'org-missing' }],
            ['brand-without-manufacturer', { contractType: 'ВыделенныйДоговорПоБренду' }],
        ];
        const made = new Map<string, string>();
        for (const [code, over, files] of fixtures)
            made.set((await makeContract(cp, over, files)).number, code);
        const clean = await makeContract(cp);
        const result = await run({ take: 50 });
        expect(result.totalItems).toBe(8);
        for (const item of result.items) expect(item.ruleCodes).toContain(made.get(item.number));
        expect(result.items.map(i => i.number)).not.toContain(clean.number);
        const byCode = Object.fromEntries(result.items.map(i => [made.get(i.number), i.ruleCodes]));
        expect(byCode['no-term']).toEqual(['no-term']);
        expect(byCode['no-scan']).toEqual(['no-scan']);
        expect(byCode['scan-unconfirmed']).toEqual(['scan-unconfirmed']);
        expect(byCode['unknown-organization']).toEqual(['unknown-organization']);
        expect(byCode['no-organization']).toEqual(['no-organization']);
    });

    it('returns one row with all codes for a contract breaking several rules and ignores closed or inactive ones', async () => {
        const cp = await counterparty('Beta');
        const multi = await makeContract(cp, {
            validTo: localDay(-3),
            closeBlockers: ['open-debt'] as never,
        });
        await makeContract(cp, { validTo: localDay(-3), isActive: false });
        await makeContract(cp, { validTo: localDay(-3), finishedOn: localDay(-3) });
        const result = await run();
        expect(result.totalItems).toBe(1);
        expect(result.items[0]).toMatchObject({
            contractId: String(multi.id),
            counterpartyName: 'Beta',
            organizationName: 'Known Org',
            managerId: '1',
            managerName: 'Admin 1',
        });
        expect(result.items[0].ruleCodes.sort()).toEqual(['close-blocked', 'expired-still-live']);
    });

    it('filters by rule, organization, manager and term range and refuses an unknown rule', async () => {
        const cp = await counterparty('Gamma');
        const cp2 = await counterparty('Delta', '2');
        const a = await makeContract(cp, {
            closeBlockers: ['open-debt'] as never,
            validTo: localDay(10),
        });
        const b = await makeContract(cp, {
            validFrom: null,
            validTo: null,
            organizationId: 'org-other',
        });
        const c = await makeContract(cp2, {
            closeBlockers: ['open-debt'] as never,
            validTo: localDay(90),
        });
        expect(await numbers({ filter: { rule: { in: ['close-blocked'] } } })).toEqual(
            [a.number, c.number].sort(),
        );
        expect(await numbers({ filter: { rule: { notIn: ['close-blocked'] } } })).toEqual([
            b.number,
        ]);
        expect(await numbers({ filter: { organizationId: { eq: 'org-other' } } })).toEqual([
            b.number,
        ]);
        expect(await numbers({ filter: { managerId: { eq: '2' } } })).toEqual([c.number]);
        const range = { validTo: { gte: localDay(0), lte: localDay(30) } };
        expect(await numbers({ filter: range })).toEqual([a.number]);
        expect(await numbers({ filter: { validTo: { gte: localDay(30) } } })).toEqual([c.number]);
        expect(await numbers({ filter: { validTo: { lte: localDay(365) } } })).toEqual(
            [a.number, c.number].sort(),
        );
        await expect(run({ filter: { rule: { in: ['bogus'] } } })).rejects.toThrow(
            /Unknown contract defect rule/,
        );
    });

    it('sorts by term end and number, pages and keeps the total over the filtered set', async () => {
        const cp = await counterparty('Epsilon');
        for (let i = 0; i < 5; i++)
            await makeContract(cp, {
                closeBlockers: ['open-debt'] as never,
                validTo: localDay(10 + i),
            });
        const first = await run({ take: 2, skip: 0, sort: { termEnd: 'ASC' } });
        const second = await run({ take: 2, skip: 2, sort: { termEnd: 'ASC' } });
        expect(first.totalItems).toBe(5);
        expect(second.totalItems).toBe(5);
        expect(first.items.map(i => i.validTo)).toEqual([localDay(10), localDay(11)]);
        expect(second.items.map(i => i.validTo)).toEqual([localDay(12), localDay(13)]);
        const desc = await run({ take: 1, sort: { number: 'DESC' } });
        expect(desc.items[0].number).toBe((await numbers({ take: 50 })).sort().reverse()[0]);
        expect((await run({ take: 0 })).items).toEqual([]);
        expect((await run({ take: 5000 })).items).toHaveLength(5);
    });

    it('limits rows to the caller scope with the total, for head, subordinate and outsider', async () => {
        const mine = await counterparty('Mine', '1', 'branch-a');
        const sub = await counterparty('Sub', '2', 'branch-b');
        const foreign = await counterparty('Foreign', '9', 'branch-z');
        const a = await makeContract(mine, { closeBlockers: ['open-debt'] as never });
        const b = await makeContract(sub, { closeBlockers: ['open-debt'] as never });
        const c = await makeContract(foreign, { closeBlockers: ['open-debt'] as never });
        Object.assign(scope, { kind: 'all' });
        expect(await numbers()).toEqual([a.number, b.number, c.number].sort());
        Object.assign(scope, { kind: 'own', manager: '2' });
        const own = await run();
        expect(own.items.map(i => i.number)).toEqual([b.number]);
        expect(own.totalItems).toBe(1);
        Object.assign(scope, { kind: 'department', manager: '1', branch: 'branch-a' });
        expect(await numbers()).toEqual([a.number]);
        Object.assign(scope, { kind: 'own', manager: '77' });
        const none = await run({ filter: { rule: { in: ['close-blocked'] } } });
        expect(none).toEqual({ items: [], totalItems: 0 });
    });

    it('reads its page in a bounded number of queries', async () => {
        const cp = await counterparty('Zeta');
        for (let i = 0; i < 20; i++)
            await makeContract(cp, { closeBlockers: ['open-debt'] as never });
        let queries = 0;
        const logger = f.dataSource.logger;
        const original = logger.logQuery.bind(logger);
        logger.logQuery = (...args: Parameters<typeof original>): void => {
            queries += 1;
            original(...args);
        };
        await run({ take: 20 });
        logger.logQuery = original;
        expect(queries).toBeLessThanOrEqual(2);
    });
});
