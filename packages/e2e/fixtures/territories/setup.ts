import { adminGql } from '../../helpers/api';
import { adminTokenFor } from '../../helpers/api-tokens';
import { MANAGER_ACCOUNTS, SUPERADMIN } from '../accounts';

const DEPARTMENT = 'dept-sales';

export const directorToken = (): Promise<string> =>
    adminTokenFor(
        MANAGER_ACCOUNTS.generalDirector.username,
        MANAGER_ACCOUNTS.generalDirector.password,
    );

async function director<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
    return (await adminGql<T>(query, variables, await directorToken())).data;
}

export async function createChannel(name: string): Promise<string> {
    const data = await director<{ createSalesChannel: { id: string } }>(
        'mutation($name: String!) { createSalesChannel(name: $name) { id } }',
        { name },
    );
    return data.createSalesChannel.id;
}

// A deactivated channel leaves the pages of later specs as they were (no active channel).
export async function deactivateChannel(id: string): Promise<void> {
    await director('mutation($id: ID!) { setSalesChannelActive(id: $id, active: false) { id } }', {
        id,
    });
}

// The director may not be responsible himself (no BeTerritoryAssignee), so the manager is.
async function managerId(): Promise<string> {
    const token = await adminTokenFor(
        MANAGER_ACCOUNTS.manager.username,
        MANAGER_ACCOUNTS.manager.password,
    );
    const { data } = await adminGql<{ activeAdministrator: { id: string } }>(
        'query { activeAdministrator { id } }',
        undefined,
        token,
    );
    return data.activeAdministrator.id;
}

export async function createTerritory(
    name: string,
    channelId: string,
    type: 'primary' | 'product',
): Promise<string> {
    const data = await director<{ createTerritory: { id: string } }>(
        'mutation($input: CreateTerritoryInput!) { createTerritory(input: $input) { id } }',
        {
            input: {
                name,
                channelId,
                type,
                departmentErpId: DEPARTMENT,
                assigneeAdministratorId: await managerId(),
            },
        },
    );
    return data.createTerritory.id;
}

export async function addMember(territoryId: string, counterpartyErpId: string): Promise<string> {
    const found = await director<{
        counterparties: {
            items: {
                id: string;
                shortName: string;
                currentPartner: { id: string | null } | null;
            }[];
        };
    }>(
        'query($ids: [String!]) { counterparties(options: { take: 1, erpIds: $ids }) { items { id shortName currentPartner { id } } } }',
        { ids: [counterpartyErpId] },
    );
    const counterparty = found.counterparties.items[0];
    if (!counterparty) throw new Error(`Seeded counterparty ${counterpartyErpId} not found`);
    const partnerId = counterparty.currentPartner?.id;
    if (!partnerId) throw new Error(`Seeded counterparty ${counterpartyErpId} has no partner`);
    await director(
        `mutation($t: ID!, $p: [ID!]!) {
            addTerritoryPartners(territoryId: $t, partnerIds: $p) { id }
        }`,
        { t: territoryId, p: [partnerId] },
    );
    return counterparty.shortName;
}

// Plan tabs list partners, not counterparties.
export async function partnerNameOf(counterpartyErpId: string): Promise<string> {
    const found = await director<{
        counterparties: { items: { currentPartner: { name: string | null } | null }[] };
    }>(
        'query($ids: [String!]) { counterparties(options: { take: 1, erpIds: $ids }) { items { currentPartner { name } } } }',
        { ids: [counterpartyErpId] },
    );
    const name = found.counterparties.items[0]?.currentPartner?.name;
    if (!name) throw new Error(`Seeded counterparty ${counterpartyErpId} has no partner`);
    return name;
}

export async function recheckProductCoverage(territoryId: string): Promise<void> {
    await director(
        'mutation($id: ID!) { recheckTerritoryProductCoverage(territoryId: $id) { id } }',
        { id: territoryId },
    );
}

export async function createTurnoverKpi(name: string): Promise<string> {
    const data = await director<{ createSalesPlanKpi: { code: string } }>(
        'mutation($input: SalesPlanKpiInput!) { createSalesPlanKpi(input: $input) { code } }',
        { input: { name, additive: true, factSource: 'turnover' } },
    );
    return data.createSalesPlanKpi.code;
}

export async function deactivateKpi(code: string): Promise<void> {
    await director(
        'mutation($code: String!) { setSalesPlanKpiActive(code: $code, active: false) { code } }',
        { code },
    );
}

const nextMonth = (): { from: string; to: string } => {
    const now = new Date();
    const day = (month: number, date: number): string =>
        new Date(Date.UTC(now.getUTCFullYear(), month, date)).toISOString().slice(0, 10);
    return { from: day(now.getUTCMonth() + 1, 1), to: day(now.getUTCMonth() + 2, 0) };
};

export async function createNextMonthPlan(
    territoryId: string,
    kpiCode: string,
): Promise<{ planId: string; versionId: string }> {
    const period = nextMonth();
    const data = await director<{
        createSalesPlan: { id: string; latestVersion: { id: string } };
    }>(
        `mutation($input: CreateSalesPlanInput!) {
            createSalesPlan(input: $input) { id latestVersion { id } }
        }`,
        {
            input: {
                territoryId,
                periodStart: `${period.from}T00:00:00.000Z`,
                periodEnd: `${period.to}T00:00:00.000Z`,
                basis: 'orders',
                kpiCodes: [kpiCode],
            },
        },
    );
    return { planId: data.createSalesPlan.id, versionId: data.createSalesPlan.latestVersion.id };
}

export async function withdrawPlanDraft(versionId: string): Promise<void> {
    await director('mutation($id: ID!) { cancelSalesPlanDraft(versionId: $id) { id } }', {
        id: versionId,
    });
}

// Products a range rule matches by name; created and deleted through the catalogue API within the spec.
export async function createRangeProduct(name: string): Promise<string> {
    const token = await adminTokenFor(SUPERADMIN.identifier, SUPERADMIN.password);
    const { data } = await adminGql<{ createProduct: { id: string } }>(
        'mutation($input: CreateProductInput!) { createProduct(input: $input) { id } }',
        {
            input: {
                translations: [
                    {
                        languageCode: 'en',
                        name,
                        slug: name.toLowerCase().replace(/\s+/g, '-'),
                        description: '',
                    },
                ],
            },
        },
        token,
    );
    return data.createProduct.id;
}

export async function deleteRangeProduct(id: string): Promise<void> {
    const token = await adminTokenFor(SUPERADMIN.identifier, SUPERADMIN.password);
    await adminGql('mutation($id: ID!) { deleteProduct(id: $id) { result } }', { id }, token);
}
