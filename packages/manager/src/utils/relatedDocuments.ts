export type RelatedKind =
    | 'partner'
    | 'agreement'
    | 'settlement'
    | 'commitment'
    | 'program'
    | 'scope'
    | 'erp';

export interface RelatedDocument {
    kind: RelatedKind;
    text: string;
    to: string | null;
    code: string | null;
}

export interface RelatedDocumentsInput {
    partner?: { id: string | null; name: string | null } | null;
    agreement?: { uuid: string; number: string } | null;
    settlements?: Array<{ uuid: string; number: string }>;
    commitment?: { number: string; partnerId: string; id: string } | null;
    program?: { uuid: string; number: string } | null;
    scope?: { summary: string } | null;
    erp?: { status: string; id: string | null } | null;
}

export const rebateAgreementLink = (uuid: string): string =>
    `/commercial-terms/rebate-agreements/${uuid}`;
export const rebateSettlementLink = (uuid: string): string =>
    `/commercial-terms/rebate-settlements/${uuid}`;
export const rebateProgramLink = (uuid: string): string =>
    `/commercial-terms/rebate-programs/${uuid}`;
export const rebateSourceLink = (kind: string, uuid: string): string =>
    kind === 'program' ? rebateProgramLink(uuid) : rebateAgreementLink(uuid);
export const newRebateAgreementLink = (partner?: { uuid: string; id: string }): string =>
    partner
        ? `/commercial-terms/rebate-agreements/new?partner=${partner.uuid}&partnerId=${partner.id}`
        : '/commercial-terms/rebate-agreements/new';

// One entry per document the page really has; the order follows the chain agreement, accrual, settlement, ERP document.
export function buildRelatedDocuments(input: RelatedDocumentsInput): RelatedDocument[] {
    const out: RelatedDocument[] = [];
    const { partner, agreement, commitment, program, scope, erp } = input;
    if (partner?.name)
        out.push({
            kind: 'partner',
            text: partner.name,
            to: partner.id ? `/partners/${partner.id}?tab=finance` : null,
            code: null,
        });
    if (commitment)
        out.push({
            kind: 'commitment',
            text: `№ ${commitment.number}`,
            to: `/partners/${commitment.partnerId}/commitments/${commitment.id}`,
            code: null,
        });
    if (program)
        out.push({
            kind: 'program',
            text: `№ ${program.number}`,
            to: rebateProgramLink(program.uuid),
            code: null,
        });
    if (scope) out.push({ kind: 'scope', text: scope.summary, to: null, code: null });
    if (agreement)
        out.push({
            kind: 'agreement',
            text: `№ ${agreement.number}`,
            to: rebateAgreementLink(agreement.uuid),
            code: null,
        });
    for (const s of input.settlements ?? [])
        out.push({
            kind: 'settlement',
            text: `№ ${s.number}`,
            to: rebateSettlementLink(s.uuid),
            code: null,
        });
    if (erp) out.push({ kind: 'erp', text: erp.id ?? '', to: null, code: erp.status });
    return out;
}
