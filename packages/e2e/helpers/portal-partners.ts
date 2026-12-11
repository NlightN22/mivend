import { SUPERADMIN } from '../fixtures/accounts';
import { adminGql, postBatch, waitForRun } from './api';
import { adminTokenFor } from './api-tokens';

export interface ImportRecord {
    type: string;
    data: object;
}

const BINDING = 'customerCounterparty';

// A portal login needs its counterparty to have a partner; partners cannot be imported, so they go through the Admin API.
export async function ensurePortalPartners(counterpartyErpIds: string[]): Promise<void> {
    const token = await adminTokenFor(SUPERADMIN.identifier, SUPERADMIN.password);
    for (const erpId of new Set(counterpartyErpIds)) {
        const found = await adminGql<{ counterparties: { items: { id: string }[] } }>(
            'query($ids: [String!]) { counterparties(options: { take: 1, erpIds: $ids }) { items { id } } }',
            { ids: [erpId] },
            token,
        );
        const id = found.data.counterparties.items[0]?.id;
        if (!id) throw new Error(`Counterparty ${erpId} not found`);
        const me = await adminGql<{ activeAdministrator: { id: string } }>(
            '{ activeAdministrator { id } }',
            {},
            token,
        );
        try {
            await adminGql(
                'mutation($i: PartnerCreateInput!) { createPartner(input: $i) { id } }',
                {
                    i: {
                        counterpartyId: id,
                        name: `E2E portal partner ${erpId}`,
                        responsibleAdministratorId: me.data.activeAdministrator.id,
                    },
                },
                token,
            );
        } catch (error) {
            if (!/already belongs to a partner/i.test(String(error))) throw error;
        }
    }
}

// Imports everything except the portal bindings, makes the partners, then imports the bindings.
export async function postWithPortalPartners(
    exchangeId: string,
    records: ImportRecord[],
): Promise<void> {
    const bindings = records.filter(r => r.type === BINDING);
    const rest = records.filter(r => r.type !== BINDING);
    // An empty batch is reported as failed by the import run, so it is never posted.
    if (rest.length > 0) {
        await postBatch(exchangeId, rest);
        await waitForRun(exchangeId);
    }
    if (bindings.length === 0) return;
    await ensurePortalPartners(
        bindings.map(r => String((r.data as { counterpartyErpId?: unknown }).counterpartyErpId)),
    );
    await postBatch(`${exchangeId}-bind`, bindings);
    await waitForRun(`${exchangeId}-bind`);
}
