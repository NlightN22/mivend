import { gqlOk } from '../harness/graphql';
import {
    BRANCH_NAMES,
    DEFAULT_BRANCH_ERP_ID,
    GAP_CLIENTS,
    COUNTERPARTIES,
    CUSTOMERS,
    STAFF,
    counterpartyErpId,
    customerEmail,
    staffEmail,
    type ActorKey,
    type CounterpartyKey,
    type CustomerKey,
} from './fixture-plan';
import type { ApprovalSeedIds } from './approval-seed';
import type { OrderSeedIds } from './orders-seed';

export interface SeedIds {
    branches: { a: string; b: string; default: string };
    admins: Record<ActorKey, string>;
    counterparties: Record<CounterpartyKey, string>;
    points: Record<CounterpartyKey, string>;
    customers: Record<CustomerKey, string>;
    gapClients: Record<string, string>;
    ordering: OrderSeedIds;
    approvals: ApprovalSeedIds;
}

export type BaseSeedIds = Omit<SeedIds, 'ordering' | 'approvals' | 'points'>;
export type PointedSeedIds = BaseSeedIds & Pick<SeedIds, 'points'>;

interface Lists {
    branches: { id: string; erpId: string; name: string }[];
    administrators: { items: { id: string; emailAddress: string }[] };
    counterparties: { items: { id: string; erpId: string; tradingPoints: { id: string }[] }[] };
    customers: { items: { id: string; emailAddress: string }[] };
}

const LISTS = `{
    branches { id erpId name }
    administrators(options: { take: 100 }) { items { id emailAddress } }
    counterparties(options: { take: 100 }) { items { id erpId tradingPoints { id } } }
    customers(options: { take: 100 }) { items { id emailAddress } }
}`;

function pick<K extends string, T>(keys: K[], find: (key: K) => T | undefined): Record<K, T> {
    const out = {} as Record<K, T>;
    for (const key of keys) {
        const value = find(key);
        if (value === undefined) throw new Error(`Seed row ${key} is missing`);
        out[key] = value;
    }
    return out;
}

export async function readSeedIds(baseUrl: string, superadmin: string): Promise<BaseSeedIds> {
    const lists = await gqlOk<Lists>(baseUrl, 'admin-api', LISTS, undefined, superadmin);
    const branch = (match: (b: Lists['branches'][number]) => boolean): string => {
        const found = lists.branches.find(match);
        if (!found) throw new Error('A seeded branch is missing');
        return found.id;
    };
    const cp = (key: CounterpartyKey): Lists['counterparties']['items'][number] | undefined =>
        lists.counterparties.items.find(c => c.erpId === counterpartyErpId(key));
    const cpKeys = COUNTERPARTIES.map(c => c.key);
    return {
        branches: {
            a: branch(b => b.name === BRANCH_NAMES.a),
            b: branch(b => b.name === BRANCH_NAMES.b),
            default: branch(b => b.erpId === DEFAULT_BRANCH_ERP_ID),
        },
        admins: pick(
            STAFF.map(s => s.key),
            key => lists.administrators.items.find(a => a.emailAddress === staffEmail(key))?.id,
        ),
        counterparties: pick(cpKeys, key => cp(key)?.id),
        gapClients: pick(
            GAP_CLIENTS.map(c => c.erpId),
            erpId => lists.counterparties.items.find(c => c.erpId === erpId)?.id,
        ),
        customers: pick(
            CUSTOMERS.map(c => c.key),
            key => lists.customers.items.find(c => c.emailAddress === customerEmail(key))?.id,
        ),
    };
}

export async function readPoints(baseUrl: string, superadmin: string): Promise<SeedIds['points']> {
    const lists = await gqlOk<Lists>(baseUrl, 'admin-api', LISTS, undefined, superadmin);
    return pick(
        COUNTERPARTIES.map(c => c.key),
        key =>
            lists.counterparties.items.find(c => c.erpId === counterpartyErpId(key))
                ?.tradingPoints[0]?.id,
    );
}
