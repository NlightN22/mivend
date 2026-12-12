import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { admin, seed, staffToken } from '../harness/actors';
import type { CounterpartyKey } from '../seed/fixture-plan';
import {
    GROUP_A,
    GROUP_B,
    MANAGER,
    applyHiddenFacts,
    restoreHiddenFacts,
} from './hidden-group-fixture';

const TAX_IDS = `query($f: CounterpartyFilterParameter) { counterpartiesWithoutTaxId(filter: $f, take: 50) { totalItems items { erpId groupName managerName } } }`;
const SITES = `query($f: SiteFilterParameter) { siteDefects(filter: $f, take: 200) { totalItems items { siteId groupName } } }`;

type Key = 'manager-a' | 'manager-b' | 'director';
type Row = { id: string; group: string; manager?: string };

const KEYS: CounterpartyKey[] = ['a-own', 'b-own', 'none'];
const erpKey = (erpId: string): string => erpId.replace('access-cp-', '');

beforeAll(async () => {
    await applyHiddenFacts({ taxId: true, sites: true });
}, 120_000);

afterAll(async () => {
    await restoreHiddenFacts();
});

async function taxIds(key: Key, filter?: object): Promise<Map<string, Row>> {
    const result = await admin<{
        counterpartiesWithoutTaxId: {
            items: { erpId: string; groupName: string; managerName: string }[];
        };
    }>(await staffToken(key), TAX_IDS, { f: filter });
    expect(result.errors, key).toEqual([]);
    return new Map(
        result
            .data!.counterpartiesWithoutTaxId.items.filter(i =>
                KEYS.includes(erpKey(i.erpId) as CounterpartyKey),
            )
            .map(i => [
                erpKey(i.erpId),
                { id: i.erpId, group: i.groupName, manager: i.managerName },
            ]),
    );
}

async function sites(key: Key, filter?: object): Promise<Map<string, Row>> {
    const result = await admin<{
        siteDefects: { items: { siteId: string; groupName: string }[] };
    }>(await staffToken(key), SITES, { f: filter });
    expect(result.errors, key).toEqual([]);
    const mine = new Map(KEYS.map(k => [seed().points[k], k]));
    return new Map(
        result
            .data!.siteDefects.items.filter(i => mine.has(i.siteId))
            .map(i => [mine.get(i.siteId)!, { id: i.siteId, group: i.groupName }]),
    );
}

const summary = (found: Map<string, Row>): [string, string][] =>
    [...found].map(([k, r]): [string, string] => [k, r.group]).sort();
const inGroup = (field: string, id: string): object => ({ [field]: { inGroup: [id] } });

describe.each([
    ['counterparties without a valid tax id', taxIds, 'shortName'],
    ['site defects', sites, 'counterpartyName'],
] as const)('%s, counterparties of other groups the caller cannot see', (_name, load, field) => {
    it('a visible row shows only its own group, a hidden counterparty is absent', async () => {
        expect(summary(await load('manager-a'))).toEqual([['a-own', GROUP_A.name]]);
        expect(summary(await load('manager-b'))).toEqual([['b-own', GROUP_B.name]]);
    });

    it('the director sees every row with its group', async () => {
        expect(summary(await load('director'))).toEqual([
            ['a-own', GROUP_A.name],
            ['b-own', GROUP_B.name],
            ['none', GROUP_B.name],
        ]);
    });

    it('filtering by the group of a hidden counterparty returns nothing the caller cannot see', async () => {
        expect((await load('manager-a', inGroup(field, GROUP_B.erpId))).size).toBe(0);
        expect([...(await load('manager-a', inGroup(field, GROUP_A.erpId))).keys()]).toEqual([
            'a-own',
        ]);
        expect([...(await load('manager-b', inGroup(field, GROUP_B.erpId))).keys()]).toEqual([
            'b-own',
        ]);
        expect([...(await load('director', inGroup(field, GROUP_B.erpId))).keys()].sort()).toEqual([
            'b-own',
            'none',
        ]);
    });
});

describe('counterparties without a valid tax id, ERP managers', () => {
    it('a visible row names its own ERP manager, never one of a hidden counterparty', async () => {
        expect((await taxIds('manager-a')).get('a-own')!.manager).toBe(MANAGER.a);
        expect((await taxIds('manager-b')).get('b-own')!.manager).toBe(MANAGER.b);
        const all = await taxIds('director');
        expect([...all.values()].map(r => r.manager).sort()).toEqual(
            [MANAGER.a, MANAGER.b, MANAGER.none].sort(),
        );
    });
});
