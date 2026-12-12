import { SUPERADMIN } from '../fixtures/accounts';
import { adminGql, postBatch, waitForRun } from './api';
import { adminTokenFor } from './api-tokens';

export interface ImportRecord {
    type: string;
    data: object;
}

const BINDING = 'customerCounterparty';

// A portal login needs its counterparty to have a partner; partners cannot be imported, so they go through the Admin API.
// One lookup for all ids, one manager lookup, creations in parallel chunks: 50 counterparties take seconds, not minutes.
const CHUNK = 10;
const LOOKUP = 50;

export async function ensurePortalPartners(counterpartyErpIds: string[]): Promise<void> {
    const erpIds = [...new Set(counterpartyErpIds)];
    if (erpIds.length === 0) return;
    const token = await adminTokenFor(SUPERADMIN.identifier, SUPERADMIN.password);
    const me = await adminGql<{ activeAdministrator: { id: string } }>(
        '{ activeAdministrator { id } }',
        {},
        token,
    );
    const idByErp = new Map<string, string>();
    for (let i = 0; i < erpIds.length; i += LOOKUP) {
        const slice = erpIds.slice(i, i + LOOKUP);
        const found = await adminGql<{
            counterparties: { items: { id: string; erpId: string }[] };
        }>(
            'query($ids: [String!], $n: Int) { counterparties(options: { take: $n, erpIds: $ids }) { items { id erpId } } }',
            { ids: slice, n: slice.length },
            token,
        );
        for (const item of found.data.counterparties.items) idByErp.set(item.erpId, item.id);
    }
    for (const erpId of erpIds)
        if (!idByErp.has(erpId)) throw new Error(`Counterparty ${erpId} not found`);
    for (let i = 0; i < erpIds.length; i += CHUNK) {
        await Promise.all(
            erpIds.slice(i, i + CHUNK).map(async erpId => {
                try {
                    await adminGql(
                        'mutation($i: PartnerCreateInput!) { createPartner(input: $i) { id } }',
                        {
                            i: {
                                counterpartyId: idByErp.get(erpId),
                                name: `E2E portal partner ${erpId}`,
                                responsibleAdministratorId: me.data.activeAdministrator.id,
                            },
                        },
                        token,
                    );
                } catch (error) {
                    if (!/already belongs to a partner/i.test(String(error))) throw error;
                }
            }),
        );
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
