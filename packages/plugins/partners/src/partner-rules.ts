import { PartnerRefusalError } from './partner-errors';
import type { PartnerInput, PartnerScope } from './types';

const NAME_MAX = 200;
export const PARTNER_STATUSES = ['active', 'inactive'] as const;

export interface DatedLink {
    validFrom: string;
    validTo: string | null;
}

export function cleanName(name: string | null | undefined): string {
    const value = (name ?? '').trim().slice(0, NAME_MAX);
    if (!value) throw new PartnerRefusalError('nameRequired');
    return value;
}

export function cleanStatus(value: string | null | undefined): string {
    const status = value ?? 'active';
    if (!(PARTNER_STATUSES as readonly string[]).includes(status)) {
        throw new PartnerRefusalError('invalidStatus');
    }
    return status;
}

export function cleanInput(input: PartnerInput): Required<PartnerInput> & { status: string } {
    return {
        name: cleanName(input.name),
        responsibleAdministratorId: input.responsibleAdministratorId ?? null,
        status: cleanStatus(input.status),
    };
}

// A partial update keeps what the caller omitted; only an explicit null clears the owner.
export function mergeInput(
    current: { status: string; responsibleAdministratorId: string | null },
    input: PartnerInput,
): { name: string; status: string; responsibleAdministratorId: string | null } {
    return {
        name: cleanName(input.name),
        status: cleanStatus(input.status ?? current.status),
        responsibleAdministratorId:
            input.responsibleAdministratorId === undefined
                ? current.responsibleAdministratorId
                : input.responsibleAdministratorId,
    };
}

// A manager sees the partners they own and, with a team, those of their reporting subtree.
export function canSeePartner(scope: PartnerScope, responsible: string | null): boolean {
    return scope.all || (responsible !== null && scope.administratorIds.includes(responsible));
}

// Half-open periods [from, to); an open period has no end. ISO dates compare as text.
export function periodsOverlap(a: DatedLink, b: DatedLink): boolean {
    const aEndsAfterBStarts = a.validTo === null || a.validTo > b.validFrom;
    const bEndsAfterAStarts = b.validTo === null || b.validTo > a.validFrom;
    return aEndsAfterBStarts && bEndsAfterAStarts;
}
