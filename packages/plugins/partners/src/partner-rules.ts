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

const REASON_MAX = 1000;
export const STRUCTURE_BATCH_MAX = 1000;

export function cleanReason(reason: string | null | undefined): string {
    const value = (reason ?? '').trim().slice(0, REASON_MAX);
    if (!value) throw new PartnerRefusalError('reasonRequired');
    return value;
}

// The source keeps at least one open counterparty; a retired partner takes part in nothing.
export function assertMoveAllowed(input: {
    sourceId: number;
    targetId: number;
    sourceOpenCount: number;
    retired: boolean;
}): void {
    if (input.retired) throw new PartnerRefusalError('partnerRetired');
    if (input.sourceId === input.targetId) throw new PartnerRefusalError('samePartner');
    if (input.sourceOpenCount <= 1) throw new PartnerRefusalError('lastCounterparty');
}

export function uniqueChosen(chosen: number[]): number[] {
    const unique = [...new Set(chosen)];
    if (unique.length === 0) throw new PartnerRefusalError('counterpartiesRequired');
    if (unique.length > STRUCTURE_BATCH_MAX) throw new PartnerRefusalError('tooLarge');
    return unique;
}

export function planSplit(
    chosen: number[],
    linkedAmongChosen: number,
    openTotal: number,
): number[] {
    const unique = uniqueChosen(chosen);
    if (linkedAmongChosen !== unique.length) throw new PartnerRefusalError('counterpartyNotLinked');
    if (openTotal - unique.length < 1) throw new PartnerRefusalError('lastCounterparty');
    return unique;
}

export function assertMergeAllowed(input: {
    sourceId: number;
    targetId: number;
    retiredIds: number[];
}): void {
    if (input.sourceId === input.targetId) throw new PartnerRefusalError('samePartner');
    if (input.retiredIds.length) throw new PartnerRefusalError('partnerRetired');
}

export const CREATE_SITES_MAX = 100;

export function assertManualCreate(input: {
    responsibleAdministratorId?: string | null;
    siteIds?: string[] | null;
}): void {
    if (!input.responsibleAdministratorId) throw new PartnerRefusalError('responsibleRequired');
    if ((input.siteIds?.length ?? 0) > CREATE_SITES_MAX)
        throw new PartnerRefusalError('tooManySites');
}
