import { customerUrlFor, linksField, tradingPointUrlFor } from '../request-links';
import type { UserRef } from '../types';

export const TRADING_POINT_APPROVAL_TYPE = 'trading-point.change';

export interface PointValues {
    name: string;
    address: string;
    latitude: number | null;
    longitude: number | null;
    workingHours: string | null;
    contactName: string | null;
    contactPhone: string | null;
}

export type ProposedValues = Omit<PointValues, 'contactName' | 'contactPhone'> & {
    // undefined = the contact is left as is
    contactName?: string | null;
    contactPhone?: string | null;
};

export type ChangedField =
    | 'name'
    | 'address'
    | 'coordinates'
    | 'workingHours'
    | 'contactName'
    | 'contactPhone';

export interface FieldChange {
    field: ChangedField;
    old: string | null;
    new: string | null;
}

export interface TradingPointFacts {
    changeUuid: string;
    initiator: { id: string; name: string | null };
    managerErpId: string | null;
    point: { id: string; name: string };
    client: { id: number; erpId: string; name: string };
    changes: FieldChange[];
}

const text = (value: string | null | undefined): string | null =>
    value?.trim() ? value.slice(0, 1000) : null;

const coordinates = (p: Pick<PointValues, 'latitude' | 'longitude'>): string | null =>
    p.latitude === null || p.longitude === null ? null : `${p.latitude}, ${p.longitude}`;

export function changedFields(current: PointValues, proposed: ProposedValues): FieldChange[] {
    const pairs: Array<[ChangedField, string | null, string | null]> = [
        ['name', text(current.name), text(proposed.name)],
        ['address', text(current.address), text(proposed.address)],
        ['coordinates', coordinates(current), coordinates(proposed)],
        ['workingHours', text(current.workingHours), text(proposed.workingHours)],
    ];
    if (proposed.contactName !== undefined) {
        const phone = proposed.contactName ? text(proposed.contactPhone) : null;
        pairs.push(
            ['contactName', text(current.contactName), text(proposed.contactName)],
            ['contactPhone', text(current.contactPhone), phone],
        );
    }
    return pairs
        .filter(([, before, after]) => before !== after)
        .map(([field, before, after]) => ({ field, old: before, new: after }));
}

export function buildTradingPointBody(
    facts: TradingPointFacts,
    options: { sourceId: string; managerPublicUrl?: string },
): Record<string, unknown> {
    const documentUrl = customerUrlFor(options.managerPublicUrl, facts.client.id);
    const manager: UserRef | null = facts.managerErpId
        ? { system: 'erp', id: facts.managerErpId }
        : null;
    return {
        source: options.sourceId,
        approvalType: TRADING_POINT_APPROVAL_TYPE,
        documentId: facts.changeUuid,
        documentVersion: 1,
        initiator: {
            system: 'mivend',
            id: facts.initiator.id,
            name: (facts.initiator.name || facts.client.name).slice(0, 200),
        },
        ...(documentUrl && { documentUrl }),
        ...linksField([
            ['counterparty', documentUrl],
            [
                'trading-point',
                tradingPointUrlFor(
                    options.managerPublicUrl,
                    facts.client.id,
                    String(facts.point.id),
                ),
            ],
        ]),
        ...(manager && { participants: { manager } }),
        tradingPointChange: {
            tradingPoint: { id: facts.point.id, name: facts.point.name.slice(0, 200) },
            client: {
                id: facts.client.erpId.slice(0, 128),
                erpId: facts.client.erpId.slice(0, 128),
                name: facts.client.name.slice(0, 200),
            },
            changes: facts.changes,
        },
    };
}
