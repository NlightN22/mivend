// The read queries of the rebate module, each guarded by ReadRebate.
export const READS: Array<[string, string]> = [
    ['rebateTemplates', `query { rebateTemplates { uuid } }`],
    ['rebateAgreement', `query($u: String!) { rebateAgreement(uuid: $u) { uuid } }`],
    [
        'rebateAgreementsOfPartner',
        `query($u: String!) { rebateAgreementsOfPartner(partnerUuid: $u) { uuid } }`,
    ],
    [
        'rebateAgreementSignedDocuments',
        `query($u: String!) { rebateAgreementSignedDocuments(uuid: $u) { agreementUuid } }`,
    ],
    ['rebateProgress', `query($u: String!) { rebateProgress(agreementUuid: $u) { ratePercent } }`],
    ['rebateSettlements', `query($u: String!) { rebateSettlements(agreementUuid: $u) { uuid } }`],
    [
        'rebateAgreements',
        `query { rebateAgreements(options: { take: 1 }) { totalItems items { uuid } } }`,
    ],
    [
        'rebateSettlementsRegister',
        `query { rebateSettlementsRegister(options: { take: 1 }) { totalItems items { uuid } } }`,
    ],
    ['rebateErpSummary', `query { rebateErpSummary { unansweredDays } }`],
    ['rebateErpAnomalies', `query { rebateErpAnomalies(options: { take: 1 }) { totalItems } }`],
    ['rebateSettlement', `query($u: String!) { rebateSettlement(uuid: $u) { uuid } }`],
    [
        'rebateSettlementLines',
        `query($u: String!) { rebateSettlementLines(uuid: $u, take: 1) { totalItems items { documentId } } }`,
    ],
    ['rebateProgram', `query($u: String!) { rebateProgram(uuid: $u) { uuid } }`],
    ['rebatePrograms', `query { rebatePrograms(take: 1) { uuid } }`],
    [
        'rebateProgramParticipants',
        `query($u: String!) { rebateProgramParticipants(programUuid: $u) { uuid } }`,
    ],
    [
        'rebateProgramProgress',
        `query($u: String!) { rebateProgramProgress(programUuid: $u, partnerUuid: $u) { ratePercent } }`,
    ],
    [
        'rebateProgramAcceptances',
        `query($u: String!) { rebateProgramAcceptances(programUuid: $u) { uuid } }`,
    ],
    [
        'rebateOverlapPreview',
        `query($u: String!) { rebateOverlapPreview(partnerUuid: $u, kind: "agreement", uuid: $u) { currency } }`,
    ],
    [
        'rebateOverlapsOfPartner',
        `query($u: String!) { rebateOverlapsOfPartner(partnerUuid: $u) { uuid } }`,
    ],
];
