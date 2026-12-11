import type { ImportTarget } from './erp-import-seed';
import { deliverToInbox } from './inbox-seed';
import { counterpartyErpId, type ActorKey, type CounterpartyKey } from './fixture-plan';

export type SetupKey =
    | 'own-a'
    | 'own-b'
    | 'own-none'
    | 'wide'
    | 'everyone-no-rows'
    | 'everyone-empty'
    | 'inactive-a';

// A recipient of '' is an empty counterparty row (applies to everyone); [] is a document without recipients, which the exchange stores as inactive.
export const SETUPS: Record<
    SetupKey,
    { recipients: (CounterpartyKey | '')[]; percent: number; inactive?: boolean }
> = {
    'own-a': { recipients: ['a-own'], percent: 10 },
    'own-b': { recipients: ['b-own'], percent: 5 },
    'own-none': { recipients: ['none'], percent: 6 },
    wide: { recipients: ['a-own', 'b-own'], percent: 7 },
    'everyone-no-rows': { recipients: [], percent: 3 },
    'everyone-empty': { recipients: [''], percent: -4 },
    // The ERP service stores no recipients for an inactive document, so only scope 'all' sees it.
    'inactive-a': { recipients: [], percent: 1, inactive: true },
};

export const setupErpId = (key: SetupKey): string => `access-setup-${key}`;
export const setupNumber = (key: SetupKey): string =>
    String(9100 + Object.keys(SETUPS).indexOf(key));

// Spelled out, not recomputed: a setup is visible when it applies to everyone or names a visible client; a document without recipients is stored inactive and only scope 'all' sees it.
export const VISIBLE_SETUPS: Record<ActorKey, SetupKey[]> = {
    'manager-a': ['own-a', 'wide', 'everyone-empty'],
    'manager-b': ['own-b', 'wide', 'everyone-empty'],
    'head-a': ['own-a', 'wide', 'everyone-empty'],
    'operator-a': ['own-a', 'own-b', 'wide', 'everyone-empty'],
    'head-b': ['own-b', 'wide', 'everyone-empty'],
    'head-default': ['everyone-empty'],
    director: [
        'own-a',
        'own-b',
        'own-none',
        'wide',
        'everyone-no-rows',
        'everyone-empty',
        'inactive-a',
    ],
};

// The product names nothing in the catalog, so these setups never change a price in another test.
export async function seedDiscountSetups(target: ImportTarget): Promise<void> {
    const effectiveFrom = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
    await deliverToInbox(
        target.database,
        (Object.keys(SETUPS) as SetupKey[]).map(key => ({
            stream: 'discount-setup' as const,
            entityId: setupErpId(key),
            fields: {
                documentNumber: setupNumber(key),
                percent: SETUPS[key].percent,
                effectiveFrom,
                isActive: true,
                productMode: 'list',
                productIds: ['access-setup-no-such-product'],
                recipients: SETUPS[key].recipients.map(r => ({
                    counterpartyId: r ? counterpartyErpId(r) : '',
                })),
                ...(SETUPS[key].inactive ? { pseudo: true } : {}),
            },
        })),
        true,
    );
}
