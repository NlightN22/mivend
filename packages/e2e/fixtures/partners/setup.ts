import { test } from '@playwright/test';

import { adminGql, postBatch, waitForRun } from '../../helpers/api';
import { adminTokenFor } from '../../helpers/api-tokens';
import { MANAGER_ACCOUNTS, SUPERADMIN } from '../accounts';
import { partnerCounterpartyRecord, type PartnerSeedCounterparty } from '../seed-partners';

// A worker restarted after a failure reloads the specs, so the run token must not change with it.
export const RUN = process.env.E2E_DB_NAME?.replace(/\D/g, '') || String(Date.now());

// A retry must not reuse the keys of the failed attempt: its counterparties already belong to its partners.
export const attemptKey = (): string => `${RUN}${test.info().retry}`;

export const directorToken = (): Promise<string> =>
    adminTokenFor(
        MANAGER_ACCOUNTS.generalDirector.username,
        MANAGER_ACCOUNTS.generalDirector.password,
    );

async function director<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
    return (await adminGql<T>(query, variables, await directorToken())).data;
}

export async function counterpartyId(erpId: string): Promise<string> {
    const found = await director<{ counterparties: { items: { id: string }[] } }>(
        'query($ids: [String!]) { counterparties(options: { take: 1, erpIds: $ids }) { items { id } } }',
        { ids: [erpId] },
    );
    const item = found.counterparties.items[0];
    if (!item) throw new Error(`Counterparty ${erpId} not found`);
    return item.id;
}

export async function managerId(firstName: string, lastName: string): Promise<string> {
    const token = await adminTokenFor(SUPERADMIN.identifier, SUPERADMIN.password);
    const team = await adminGql<{
        teamMembers: { id: string; firstName: string; lastName: string }[];
    }>('query { teamMembers { id firstName lastName } }', undefined, token);
    const found = team.data.teamMembers.find(
        m => m.firstName === firstName && m.lastName === lastName,
    );
    if (!found) throw new Error(`Administrator ${firstName} ${lastName} not found`);
    return found.id;
}

export async function createPartner(
    counterpartyErpId: string,
    name: string,
    responsibleAdministratorId?: string,
): Promise<string> {
    const me = responsibleAdministratorId
        ? null
        : await director<{ activeAdministrator: { id: string } }>('{ activeAdministrator { id } }');
    const data = await director<{ createPartner: { id: string } }>(
        'mutation($i: PartnerCreateInput!) { createPartner(input: $i) { id } }',
        {
            i: {
                counterpartyId: await counterpartyId(counterpartyErpId),
                name,
                responsibleAdministratorId:
                    responsibleAdministratorId ?? me?.activeAdministrator.id,
            },
        },
    );
    return data.createPartner.id;
}

export async function partnerIdByName(name: string): Promise<string> {
    const data = await director<{ partners: { items: { id: string }[] } }>(
        'query($o: PartnerListOptions) { partners(options: $o) { items { id } } }',
        { o: { take: 2, filter: { name: { eq: name } } } },
    );
    if (data.partners.items.length !== 1)
        throw new Error(`Expected exactly one partner named "${name}"`);
    return data.partners.items[0].id;
}

export interface PartnerState {
    name: string;
    status: string;
    responsibleAdministratorId: string | null;
}

export async function partnerState(id: string): Promise<PartnerState> {
    const data = await director<{ partner: PartnerState }>(
        'query($id: ID!) { partner(id: $id) { name status responsibleAdministratorId } }',
        { id },
    );
    return data.partner;
}

export async function setPartner(id: string, state: PartnerState): Promise<void> {
    await director(
        'mutation($id: ID!, $i: PartnerInput!) { updatePartner(id: $id, input: $i) { id } }',
        { id, i: { name: state.name, status: state.status } },
    );
    await setPartnerOwner(id, state.responsibleAdministratorId);
}

// The account owner is an individual assignment from today; null returns the partner to its territory owner.
export async function setPartnerOwner(id: string, administratorId: string | null): Promise<void> {
    if ((await partnerState(id)).responsibleAdministratorId === administratorId) return;
    if (administratorId === null) {
        await director('mutation($p: ID!) { clearPartnerOwner(partnerId: $p) { source } }', {
            p: id,
        });
        return;
    }
    await director(
        'mutation($p: ID!, $a: ID!) { setPartnerOwner(partnerId: $p, administratorId: $a) { source } }',
        { p: id, a: administratorId },
    );
}

export async function unlinkSite(partnerId: string, siteId: string): Promise<void> {
    await director(
        'mutation($p: ID!, $s: ID!) { unlinkPartnerSite(partnerId: $p, siteId: $s) { totalItems } }',
        { p: partnerId, s: siteId },
    );
}

export async function linkCounterparty(partnerId: string, erpId: string): Promise<void> {
    await director(
        'mutation($p: ID!, $c: ID!) { linkPartnerCounterparty(partnerId: $p, counterpartyId: $c) { id } }',
        { p: partnerId, c: await counterpartyId(erpId) },
    );
}

// A partner cannot be deleted, so a test's partners are made inactive when it is done.
export async function deactivatePartner(id: string): Promise<void> {
    const current = await partnerState(id);
    await setPartner(id, { ...current, status: 'inactive' });
}

// Counterparties are ERP masters: a test brings its own through the import, with a key unique to the run.
export async function importCounterparties(
    keyPrefix: string,
    count: number,
): Promise<PartnerSeedCounterparty[]> {
    const made = Array.from({ length: count }, (_, i) => ({
        erpId: `e2e-cnt-ptn-${keyPrefix}-${i + 1}`,
        shortName: `E2E Partner Fresh ${keyPrefix} ${i + 1}`,
        inn: `79${String((Date.now() + i) % 100_000_000).padStart(8, '0')}`,
    }));
    const exchangeId = `e2e-ptn-${keyPrefix}-${Date.now()}`;
    await postBatch(exchangeId, made.map(partnerCounterpartyRecord));
    await waitForRun(exchangeId, 90_000);
    return made;
}

export async function unlinkDirectSites(partnerId: string): Promise<void> {
    const data = await director<{
        partnerSites: { items: { siteId: string; directlyLinked: boolean }[] };
    }>(
        'query($p: ID!) { partnerSites(partnerId: $p, take: 100) { items { siteId directlyLinked } } }',
        { p: partnerId },
    );
    for (const site of data.partnerSites.items.filter(s => s.directlyLinked))
        await unlinkSite(partnerId, site.siteId);
}
