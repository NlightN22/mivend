import type { PartnerScope } from './types';

export interface UnmanagedCandidate {
    status: string;
    retiredIntoPartnerId: number | null;
    responsibleAdministratorId: string | null;
}

export interface CounterpartyPartnerLink {
    validTo: string | null;
    partnerRetired: boolean;
}

// The SQL twin is PARTNER_WITHOUT_MANAGER_SQL in partner-defect-sql.ts.
export function isUnmanaged(partner: UnmanagedCandidate): boolean {
    return (
        partner.status === 'active' &&
        partner.retiredIntoPartnerId === null &&
        (partner.responsibleAdministratorId ?? '').trim() === ''
    );
}

// An unmanaged partner has no owner to match, so a limited scope reaches it through a counterparty it sees.
export function unmanagedInScope(scope: PartnerScope, visibleOpenLinks: number): boolean {
    if (scope.all) return true;
    return scope.administratorIds.length > 0 && visibleOpenLinks > 0;
}

// The SQL twin is COUNTERPARTY_WITHOUT_PARTNER_SQL; the same rule as PortalPartnerSourceService.
export function lacksCurrentPartner(links: CounterpartyPartnerLink[]): boolean {
    return !links.some(link => link.validTo === null && !link.partnerRetired);
}
