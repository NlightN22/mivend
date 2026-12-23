import { describe, expect, it } from 'vitest';

import { expectLinkKinds } from '../fixtures/link-kinds';
import { approvalBodyViolations } from '../../request-contract/request-contract';

import {
    buildPartnerCreditBody,
    MAX_COUNTERPARTIES,
    type PartnerCreditFacts,
    type PartnerCreditLineFact,
} from '../../partner-credit/partner-credit-body';

const GOOD = 'The partner buys more every month and pays on time without delays';
const facts: PartnerCreditFacts = {
    requestUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    number: '1000000013',
    version: 1,
    partnerUuid: '0a1b2c3d-1d2a-4c3b-9e8f-6f1c2b9e4e5f',
    partnerNumber: '7',
    partnerName: 'Partner 7',
    currency: 'RUB',
    currentAmount: '5000.00',
    requestedAmount: '6000.00',
    currentTermDays: 60,
    requestedTermDays: 90,
    counterparties: [
        {
            id: 'cp-1',
            name: 'Customer 1',
            poolAmount: 1000,
            mainContractTermDays: 30,
            counterpartyId: 41,
            mainContractId: 7,
        },
    ],
    counterpartiesTotal: 1,
    justification: `  ${GOOD}  `,
    initiatorErpId: 'staff-1',
};
const base = 'https://manager.example.com';
const options = { sourceId: 'mivend', managerPublicUrl: base };

describe('buildPartnerCreditBody', () => {
    it('keys the document by the request uuid and names the initiator only', () => {
        const body = buildPartnerCreditBody(facts, options);
        expect(body).toMatchObject({
            source: 'mivend',
            approvalType: 'partner.credit-change',
            documentId: facts.requestUuid,
            documentNumber: '1000000013',
            documentVersion: 1,
            initiator: { system: 'erp', id: 'staff-1' },
            currency: 'RUB',
        });
        expect(body).not.toHaveProperty('participants');
        expect(body.partnerCreditChange).toMatchObject({
            partner: { id: facts.partnerUuid, number: '7', name: 'Partner 7' },
            creditLimit: { current: '5000.00', requested: '6000.00' },
            termDays: { current: 60, requested: 90 },
            counterparties: [
                { id: 'cp-1', name: 'Customer 1', poolAmount: '1000.00', mainContractTermDays: 30 },
            ],
            justification: GOOD,
        });
    });

    it('sends the current figure of a first request as 0', () => {
        const body = buildPartnerCreditBody(
            { ...facts, currentAmount: null, currentTermDays: null },
            options,
        );
        expect(body.partnerCreditChange).toMatchObject({
            creditLimit: { current: '0.00', requested: '6000.00' },
            termDays: { current: 0, requested: 90 },
        });
    });

    it('bounds the counterparty list and the figures', () => {
        const many = Array.from({ length: MAX_COUNTERPARTIES + 5 }, (_, i) => ({
            id: `cp-${i}`,
            name: '',
            poolAmount: -1,
            mainContractTermDays: 99_999,
        }));
        const body = buildPartnerCreditBody(
            { ...facts, counterparties: many, counterpartiesTotal: many.length },
            options,
        );
        expect(body.partnerCreditChange.counterparties).toHaveLength(MAX_COUNTERPARTIES);
        expect(body.partnerCreditChange.counterparties[0]).toMatchObject({
            name: 'cp-0',
            poolAmount: '0.00',
            mainContractTermDays: 36_500,
        });
        expect(body.partnerCreditChange.counterpartiesTotal).toBe(MAX_COUNTERPARTIES + 5);
    });

    it('passes the schema and the cross rules of the published contract, also in its limit cases', () => {
        expect(approvalBodyViolations(buildPartnerCreditBody(facts, options))).toEqual([]);
        const first = buildPartnerCreditBody(
            { ...facts, currentAmount: null, currentTermDays: null },
            options,
        );
        expect(approvalBodyViolations(first)).toEqual([]);
        const many = Array.from({ length: MAX_COUNTERPARTIES + 5 }, (_, i) => ({
            id: `cp-${i}`,
            name: `Customer ${i}`,
            poolAmount: 1.5,
            mainContractTermDays: 14,
            counterpartyId: 100 + i,
        }));
        const wide = buildPartnerCreditBody(
            { ...facts, counterparties: many, counterpartiesTotal: 3 },
            options,
        );
        expect(wide.partnerCreditChange.counterpartiesTotal).toBe(MAX_COUNTERPARTIES);
        expect(approvalBodyViolations(wide)).toEqual([]);
    });

    it('links the partner, each counterparty and its main contract to their pages', () => {
        const linked = {
            ...facts,
            partnerId: 3,
            counterparties: [
                facts.counterparties[0]!,
                {
                    id: 'cp-2',
                    name: 'Customer 2',
                    poolAmount: 0,
                    mainContractTermDays: 0,
                    counterpartyId: 42,
                },
            ],
        };
        const body = buildPartnerCreditBody(linked, options);
        expect(body.partnerCreditChange.partner.url).toBe(`${base}/partners/3`);
        expect(body.partnerCreditChange.counterparties[0]).toMatchObject({
            url: `${base}/customers/41`,
            mainContractUrl: `${base}/contracts/7`,
        });
        expect(body.partnerCreditChange.counterparties[1]).toMatchObject({
            url: `${base}/customers/42`,
            mainContractUrl: `${base}/customers/42`,
        });
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it('refuses a counterparty without its page links', () => {
        const body = buildPartnerCreditBody(facts, options);
        const [counterparty] = body.partnerCreditChange.counterparties;
        const { url, mainContractUrl, ...bare } = counterparty!;
        expect([url, mainContractUrl]).toEqual([`${base}/customers/41`, `${base}/contracts/7`]);
        const stripped = {
            ...body,
            partnerCreditChange: { ...body.partnerCreditChange, counterparties: [bare] },
        };
        expect(approvalBodyViolations(stripped).join(' ')).toMatch(/url/);
    });

    it('refuses what the published contract refuses', () => {
        const body = buildPartnerCreditBody(facts, options);
        const change = body.partnerCreditChange;
        const broken = (over: object): string[] =>
            approvalBodyViolations({ ...body, partnerCreditChange: { ...change, ...over } });
        expect(broken({ justification: 'too short' })).not.toEqual([]);
        expect(
            broken({
                creditLimit: { current: '5000.00', requested: '5000.00' },
                termDays: { current: 60, requested: 60 },
            }).join(),
        ).toMatch(/changes nothing/);
        expect(broken({ counterpartiesTotal: 0 }).join()).toMatch(/counterpartiesTotal/);
        expect(broken({ creditLimit: { current: '5000.001', requested: '6000.00' } })).not.toEqual(
            [],
        );
        expect(approvalBodyViolations({ ...body, currency: undefined })).not.toEqual([]);
        expect(
            approvalBodyViolations({
                ...body,
                participants: { manager: { system: 'erp', id: 'm' } },
            }),
        ).not.toEqual([]);
    });
});

describe('buildPartnerCreditBody with levels', () => {
    const line = (kind: 'counterparty' | 'contract', id: string): PartnerCreditLineFact => ({
        kind,
        externalId: id,
        counterpartyExternalId: 'cp-1',
        number: `N-${id}`,
        name: `Name ${id}`,
        currentAmount: '1000.00',
        requestedAmount: '1500.5',
        currentTermDays: 30,
        requestedTermDays: 45,
    });

    it('appends counterparty and contract lines last, the contract line naming its counterparty', () => {
        const { partnerCreditChange } = buildPartnerCreditBody(
            { ...facts, lines: [line('counterparty', 'cp-1'), line('contract', 'k-1')] },
            options,
        );
        expect(Object.keys(partnerCreditChange).slice(-3)).toEqual([
            'justification',
            'counterpartyLines',
            'contractLines',
        ]);
        expect(partnerCreditChange.counterpartyLines).toEqual([
            {
                id: 'cp-1',
                number: 'N-cp-1',
                name: 'Name cp-1',
                creditLimit: { current: '1000.00', requested: '1500.50' },
                termDays: { current: 30, requested: 45 },
            },
        ]);
        expect(partnerCreditChange.contractLines?.[0]).toMatchObject({
            id: 'k-1',
            counterpartyId: 'cp-1',
        });
    });

    it('passes the pinned schema and cross rules, which refuse an orphan contract line or a repeated id', () => {
        const withLines = (lines: PartnerCreditLineFact[]): unknown =>
            buildPartnerCreditBody({ ...facts, lines }, options);
        const cp = line('counterparty', 'cp-1');
        expect(approvalBodyViolations(withLines([cp, line('contract', 'k-1')]))).toEqual([]);
        expect(approvalBodyViolations(withLines([line('contract', 'k-1')]))).not.toEqual([]);
        expect(approvalBodyViolations(withLines([cp, cp]))).not.toEqual([]);
        expect(
            approvalBodyViolations(
                withLines([cp, { ...line('contract', 'k-1'), counterpartyExternalId: 'other' }]),
            ),
        ).not.toEqual([]);
    });

    it('leaves the arrays out for a partner-only request', () => {
        const { partnerCreditChange } = buildPartnerCreditBody(facts, options);
        expect(partnerCreditChange).not.toHaveProperty('counterpartyLines');
        expect(partnerCreditChange).not.toHaveProperty('contractLines');
    });
});

describe('Work 7.0.0 links (partner.credit-change)', () => {
    it('names the partner and the document', () => {
        const body = buildPartnerCreditBody(
            { ...facts, partnerId: 4 },
            { sourceId: 'mivend', managerPublicUrl: 'https://manager.example.com' },
        );
        expectLinkKinds(body, ['partner', 'document']);
    });
});
