import { adminApi } from './client';
import {
    PartnerPortalUsersPageDocument,
    type PartnerPortalUsersPageQuery,
} from './generated/graphql';

export type PartnerPortalCounterparty =
    PartnerPortalUsersPageQuery['partnerPortalUsers']['items'][number];
export type PartnerPortalUser = PartnerPortalCounterparty['users'][number];

const KNOWN_ROLES = new Set(['client_admin', 'buyer', 'accountant', 'observer']);

export async function fetchPartnerPortalUsers(
    partnerId: string,
    take: number,
    skip: number,
): Promise<PartnerPortalUsersPageQuery['partnerPortalUsers']> {
    return (await adminApi(PartnerPortalUsersPageDocument, { partnerId, take, skip }))
        .partnerPortalUsers;
}

export function portalUserName(user: Pick<PartnerPortalUser, 'firstName' | 'lastName'>): string {
    return `${user.firstName} ${user.lastName}`.trim();
}

export function portalRoleKey(role: string | null): string | null {
    return role && KNOWN_ROLES.has(role) ? `customers.portalUsers.roles.${role}` : null;
}

export function unlistedUserCount(
    item: Pick<PartnerPortalCounterparty, 'userCount' | 'users'>,
): number {
    return Math.max(0, item.userCount - item.users.length);
}

export interface PortalUserRow {
    counterpartyId: string;
    counterpartyName: string;
    user: PartnerPortalUser;
}

export function portalUserRows(items: readonly PartnerPortalCounterparty[]): PortalUserRow[] {
    return items.flatMap(c =>
        c.users.map(user => ({ counterpartyId: c.counterpartyId, counterpartyName: c.name, user })),
    );
}

export interface PortalSummary {
    users: number;
    counterpartiesWithAccess: number;
    hasActiveAccess: boolean;
    partial: boolean;
}

// partial: more counterparties exist than were loaded, so the figures are a lower bound.
export function portalSummary(
    items: readonly PartnerPortalCounterparty[],
    totalCounterparties: number,
): PortalSummary {
    return {
        users: items.reduce((sum, c) => sum + c.userCount, 0),
        counterpartiesWithAccess: items.filter(c => c.userCount > 0).length,
        hasActiveAccess: items.some(c => c.users.some(u => u.active) || unlistedUserCount(c) > 0),
        partial: totalCounterparties > items.length,
    };
}
