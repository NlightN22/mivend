import type { SyntheticMessage } from '@mivend/plugin-erp-integration';

import { gqlOk } from '../harness/graphql';
import type { ImportTarget } from './erp-import-seed';
import { deliverToInbox } from './inbox-seed';

export interface ClientSpec {
    erpId: string;
    name: string;
    inn: string;
    mainContractId: string | null;
    contract: { priceTypeId: string; isActive: boolean; creditLimit: string | null } | null;
    branchId: string | null;
}

export const contractErpId = (erpId: string): string => `${erpId}-contract`;
export const pointErpId = (erpId: string): string => `${erpId}-point`;

// Counterparties arrive before the contracts and points that name them.
export async function seedClients(
    target: ImportTarget,
    token: string,
    clients: ClientSpec[],
): Promise<void> {
    await deliverToInbox(
        target.database,
        clients.map(c => ({
            stream: 'counterparty' as const,
            entityId: c.erpId,
            fields: {
                name: c.name,
                inn: c.inn,
                isActive: true,
                ...(c.mainContractId ? { mainContractId: c.mainContractId } : {}),
            },
        })),
    );
    const messages: SyntheticMessage[] = clients.flatMap((c): SyntheticMessage[] => [
        ...(c.contract
            ? [
                  {
                      stream: 'contract' as const,
                      entityId: contractErpId(c.erpId),
                      fields: {
                          name: `Main contract ${c.erpId}`,
                          counterpartyId: c.erpId,
                          organizationId: 'access-org',
                          priceTypeId: c.contract.priceTypeId,
                          isActive: c.contract.isActive,
                          ...(c.contract.creditLimit
                              ? { creditLimit: c.contract.creditLimit }
                              : {}),
                      },
                  },
              ]
            : []),
    ]);
    await deliverToInbox(target.database, messages);
    const placed = clients.filter(c => c.branchId);
    if (placed.length === 0) return;
    const found = await gqlOk<{ counterparties: { items: { id: string; erpId: string }[] } }>(
        target.baseUrl,
        'admin-api',
        'query($ids: [String!]) { counterparties(options: { take: 100, erpIds: $ids }) { items { id erpId } } }',
        { ids: placed.map(c => c.erpId) },
        token,
    );
    for (const c of placed) {
        const id = found.counterparties.items.find(i => i.erpId === c.erpId)?.id;
        if (!id) throw new Error(`Counterparty ${c.erpId} was not applied`);
        await gqlOk(
            target.baseUrl,
            'admin-api',
            'mutation($c: ID!, $b: String) { setCounterpartyBranchOverride(counterpartyId: $c, branchId: $b) }',
            { c: id, b: c.branchId },
            token,
        );
    }
}

// A point is created serviced by its counterparty's branch, so it arrives once the counterparty has one.
export async function seedClientPoints(
    target: ImportTarget,
    counterpartyErpIds: string[],
): Promise<void> {
    await deliverToInbox(
        target.database,
        counterpartyErpIds.map(erpId => ({
            stream: 'point-of-sale' as const,
            entityId: pointErpId(erpId),
            fields: {
                name: `Point of ${erpId}`,
                code: pointErpId(erpId),
                counterpartyId: erpId,
                isActive: true,
                latitude: 10,
                longitude: 10,
            },
        })),
    );
    await deliverToInbox(
        target.database,
        counterpartyErpIds.map(erpId => ({
            stream: 'contact-info' as const,
            entityId: pointErpId(erpId),
            fields: { rows: [{ type: { name: 'Адрес' }, presentation: 'Test street 1' }] },
        })),
    );
}
