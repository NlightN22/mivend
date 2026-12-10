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
