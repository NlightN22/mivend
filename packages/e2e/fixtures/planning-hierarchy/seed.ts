import { adminTokenFor } from '../../helpers/api-tokens';
import { adminGql } from '../../helpers/api';
import { MANAGER_ACCOUNTS } from '../accounts';
import { HIERARCHY_PARTNERS } from '../seed-partners';
import { linkPlanPeople } from '../territories/split-sales';
import { addMember, createChannel, deactivateChannel, deactivateKpi } from '../territories/setup';
import { gql, registry } from './api';
import type { KpiDef } from './kpi-cases';

const DEPARTMENT = 'dept-sales';

export interface Territory {
    id: string;
    name: string;
    partnerErpIds: string[];
}

export interface Hierarchy {
    channelId: string;
    createdKpis: string[];
    kpis: KpiDef[];
    // t1 has a manager and three partners, t2 a manager and two partners, t3 a manager and no partners.
    territories: [Territory, Territory, Territory];
    month: { key: string; start: string; end: string };
}

const pad = (n: number): string => String(n).padStart(2, '0');

export function currentMonth(): Hierarchy['month'] {
    const now = new Date();
    const y = now.getUTCFullYear();
    const m = now.getUTCMonth();
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return {
        key: `${y}-${pad(m + 1)}`,
        start: `${y}-${pad(m + 1)}-01`,
        end: `${y}-${pad(m + 1)}-${pad(last)}`,
    };
}

async function managerAdministratorId(): Promise<string> {
    const token = await adminTokenFor(
        MANAGER_ACCOUNTS.manager.username,
        MANAGER_ACCOUNTS.manager.password,
    );
    const { data } = await adminGql<{ activeAdministrator: { id: string } }>(
        '{ activeAdministrator { id } }',
        undefined,
        token,
    );
    return data.activeAdministrator.id;
}

async function createTerritory(
    name: string,
    channelId: string,
    assigneeId: string,
): Promise<string> {
    const data = await gql<{ createTerritory: { id: string } }>(
        'director',
        'mutation($i: CreateTerritoryInput!) { createTerritory(input: $i) { id } }',
        {
            i: {
                name,
                channelId,
                type: 'primary',
                departmentErpId: DEPARTMENT,
                assigneeAdministratorId: assigneeId,
            },
        },
    );
    return data.createTerritory.id;
}

// A kind of the registry the seed set lacks is created through the product API, so every supported kind is in the group.
async function ensureKinds(run: string): Promise<string[]> {
    const created: string[] = [];
    const have = await registry();
    const wanted = [
        { unit: 'weight_kg', factSource: 'sold-weight', additive: true, label: 'weight' },
        { unit: 'count', factSource: 'activeUnits', additive: false, label: 'active partners' },
        { unit: 'money', factSource: 'gross-profit', additive: true, label: 'gross profit' },
    ];
    for (const kind of wanted) {
        if (have.some(k => k.unit === kind.unit && k.factSource === kind.factSource)) continue;
        const data = await gql<{ createSalesPlanKpi: { code: string } }>(
            'director',
            'mutation($i: SalesPlanKpiInput!) { createSalesPlanKpi(input: $i) { code } }',
            {
                i: {
                    name: `E2E hierarchy ${kind.label} ${run}`,
                    unit: kind.unit,
                    additive: kind.additive,
                    factSource: kind.factSource,
                },
            },
        );
        created.push(data.createSalesPlanKpi.code);
    }
    return created;
}

// The one seed of the group: KPIs of every kind, a channel, three territories of the director with the partners of the seed set.
export async function seedHierarchy(run: string): Promise<Hierarchy> {
    await linkPlanPeople();
    const createdKpis = await ensureKinds(run);
    const channelId = await createChannel(`e2e-hierarchy-channel-${run}`);
    const manager = await managerAdministratorId();
    const erpIds = HIERARCHY_PARTNERS.map(p => p.counterparties[0].erpId);
    const layout: Array<[string, string[]]> = [
        ['one', erpIds.slice(0, 3)],
        ['two', erpIds.slice(3, 5)],
        ['three', []],
    ];
    const territories: Territory[] = [];
    try {
        for (const [label, members] of layout) {
            const name = `e2e-hierarchy-${label}-${run}`;
            const id = await createTerritory(name, channelId, manager);
            for (const erpId of members) await addMember(id, erpId);
            territories.push({ id, name, partnerErpIds: members });
        }
    } catch (error) {
        // A failed seed leaves no active segment behind for the specs that expect none.
        await removeSeed({ channelId, createdKpis });
        throw error;
    }
    return {
        channelId,
        createdKpis,
        kpis: await registry(),
        territories: territories as Hierarchy['territories'],
        month: currentMonth(),
    };
}

export async function removeSeed(
    seed?: Pick<Hierarchy, 'channelId' | 'createdKpis'>,
): Promise<void> {
    if (!seed) return;
    for (const code of seed.createdKpis) await deactivateKpi(code);
    await deactivateChannel(seed.channelId);
}
