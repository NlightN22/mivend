// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { i18n, setLocale } from '../../i18n';
import {
    blankSpecialTermsForm,
    firstErrorField,
    toDraftInput,
    toGrantInput,
    validateSpecialTerms,
} from '../../components/special-terms/specialTermsForm';
import type { SpecialTermsFormState } from '../../components/special-terms/specialTermsForm';
import type { LadderForm } from '../../utils/ladderForm';
import { serverMessage } from '../../utils/documentTemplateMessage';

const api = vi.hoisted(() => ({
    request: vi.fn(),
    save: vi.fn(),
    submit: vi.fn(),
    partner: vi.fn(),
    party: vi.fn(),
    query: {} as Record<string, string>,
    push: vi.fn(),
    replace: vi.fn(),
}));
vi.mock('../../api/discounts', () => ({
    requestDiscountGrant: api.request,
    saveDiscountGrantDraft: api.save,
    submitDiscountGrantDraft: api.submit,
    fetchPriceTypeCodes: async () => ['WHOLESALE'],
    fetchFacets: async () => [],
    searchDiscountCounterparties: async () => [],
}));
vi.mock('../../api/customers', () => ({ fetchCounterpartyNames: async () => new Map() }));
vi.mock('../../api/partners', () => ({
    fetchPartnerCounterparties: api.partner,
    fetchPartner: async (id: string) => ({ id, name: `partner-${id}` }),
}));
vi.mock('../../api/specialTermsParties', () => ({
    fetchCounterpartyParty: api.party,
    searchPartnerOptions: async () => [],
}));
vi.mock('../../api/specialTerms', () => ({ fetchSpecialTerms: vi.fn() }));
vi.mock('../../api/specialTermsLimits', () => ({
    fetchSpecialTermsLimits: async () => [],
    saveSpecialTermsLimit: vi.fn(),
}));
vi.mock('vue-router', () => ({
    useRoute: () => ({ params: {}, query: api.query }),
    useRouter: () => ({ push: api.push, replace: api.replace }),
}));

import { useSpecialTermsForm } from '../../composables/useSpecialTermsForm';

const filled = () => ({
    ...blankSpecialTermsForm(),
    priceTypeCode: 'WHOLESALE',
    percent: '5',
    commitmentLevel: 'own',
    validFrom: '2099-01-01',
    validTo: '2099-02-01',
    justification: 'Volume held steady',
    partnerId: '4',
    counterpartyIds: ['11'],
});

describe('special terms validation', () => {
    it('lets an incomplete draft through and names every missing field on submit', () => {
        const empty = blankSpecialTermsForm();

        expect(validateSpecialTerms(empty, 'draft')).toEqual({});
        const errors = validateSpecialTerms(empty, 'submit');
        expect(Object.keys(errors).sort()).toEqual([
            'commitmentLevel',
            'justification',
            'partnerId',
            'percent',
            'priceTypeCode',
            'validFrom',
            'validTo',
        ]);
        expect(firstErrorField(errors)).toBe('priceTypeCode');
    });

    it('refuses a wrong value in a draft too', () => {
        const form = { ...filled(), percent: '150', validTo: '2098-01-01' };

        expect(validateSpecialTerms(form, 'draft')).toEqual({
            percent: 'percentRange',
            validTo: 'periodReversed',
        });
    });

    it('names counterparties of a partner on submit; a company-wide option does not exist', () => {
        const form = { ...filled(), counterpartyIds: [] };

        expect(validateSpecialTerms(form, 'submit').counterpartyIds).toBe('customersRequired');
        expect(validateSpecialTerms({ ...form, partnerId: '' }, 'submit').partnerId).toBe(
            'partnerRequired',
        );
        expect('allCustomers' in blankSpecialTermsForm()).toBe(false);
    });

    it('asks a fixed price for an amount and products or a group, and no percent', () => {
        const form = { ...filled(), benefitType: 'fixed-price', percent: '' };

        expect(validateSpecialTerms(form, 'submit')).toEqual({
            fixedPrice: 'required',
            productIds: 'productsRequired',
        });
        expect(validateSpecialTerms({ ...form, fixedPrice: '-5' }, 'draft')).toEqual({
            fixedPrice: 'priceRange',
        });
    });

    it('words the refusal of a fixed price that changes nothing', () => {
        const error = new Error('specialTerms.FIXED_PRICE_EQUALS_LIST');
        for (const locale of ['en', 'ru'] as const) {
            setLocale(locale);
            const text = serverMessage(i18n.global.t, error, 'fallback');
            expect(text).not.toContain('specialTerms.');
            expect(text).not.toBe('fallback');
        }
    });

    it('sends a markup as a negative percent, to named counterparties only', () => {
        const form = { ...filled(), benefitType: 'markup', percent: '10', allowsBelowFloor: true };
        expect(toGrantInput(form, null)).toMatchObject({ percent: -10, allowsBelowFloor: false });
        expect(toDraftInput(form, null).percent).toBe(-10);
    });

    it('sends a fixed price in minor units, with the products instead of the group', () => {
        const form = {
            ...filled(),
            benefitType: 'fixed-price',
            fixedPrice: '10,5',
            currencyCode: 'RUB',
            facetCode: 'brand',
            productIds: ['3'],
        };

        expect(toGrantInput(form, null)).toMatchObject({
            percent: null,
            fixedPrice: 1050,
            currencyCode: 'RUB',
            productIds: ['3'],
            facetCode: null,
        });
    });

    it('sends empty fields of a draft as null', () => {
        expect(toDraftInput(blankSpecialTermsForm(), null)).toMatchObject({
            priceTypeCode: null,
            percent: null,
            validFrom: null,
            counterpartyIds: [],
        });
    });
});

type Form = ReturnType<typeof useSpecialTermsForm>;

async function open(): Promise<Form> {
    let state: Form | null = null;
    mount(
        {
            setup() {
                state = useSpecialTermsForm();
                return () => null;
            },
        },
        { global: { plugins: [i18n] } },
    );
    await flushPromises();
    return state as unknown as Form;
}

describe('special terms caps and commitment level', () => {
    const caps = {
        percentByLevel: { none: 5, own: 7, 'customer-signed': null },
        maxMonths: 3,
    };

    it('refuses a benefit above the cap of the level and a period above the maximum', () => {
        const form = { ...filled(), commitmentLevel: 'none', percent: '6', validTo: '2099-06-01' };

        expect(validateSpecialTerms(form, 'submit', Date.now(), undefined, caps)).toMatchObject({
            percent: 'percentAboveCap',
            validTo: 'termAboveMaximum',
        });
        expect(
            validateSpecialTerms(
                { ...form, commitmentLevel: 'own' },
                'draft',
                Date.now(),
                undefined,
                caps,
            ),
        ).toMatchObject({ validTo: 'termAboveMaximum' });
    });

    it('has no size cap for a customer-signed level and asks its commitment link', () => {
        const form = {
            ...filled(),
            commitmentLevel: 'customer-signed',
            percent: '40',
            validTo: '2099-03-01',
        };

        expect(validateSpecialTerms(form, 'submit', Date.now(), undefined, caps)).toEqual({
            commitmentLevel: 'levelSignedNeedsLink',
        });
        expect(
            validateSpecialTerms(
                { ...form, contractCommitmentId: '9' },
                'submit',
                Date.now(),
                undefined,
                caps,
            ),
        ).toEqual({});
    });

    it('refuses level none with a commitment link and does not cap a markup', () => {
        const form = { ...filled(), commitmentLevel: 'none', contractCommitmentId: '9' };

        expect(validateSpecialTerms(form, 'draft').commitmentLevel).toBe('levelNoneWithLink');
        const markup = {
            ...filled(),
            benefitType: 'markup',
            percent: '30',
            counterpartyIds: ['1'],
        };
        expect(
            validateSpecialTerms(markup, 'submit', Date.now(), undefined, caps).percent,
        ).toBeUndefined();
    });

    it('asks nothing of the caps before they are loaded', () => {
        const form = { ...filled(), commitmentLevel: 'none', percent: '99' };

        expect(validateSpecialTerms(form, 'submit').percent).toBeUndefined();
    });

    it('words the server cap codes with the number', () => {
        setLocale('en');
        const t = i18n.global.t as unknown as (k: string, p?: Record<string, unknown>) => string;

        expect(serverMessage(t, new Error('specialTerms.PERCENT_ABOVE_CAP:5'), 'x')).toContain(
            '5%',
        );
        expect(serverMessage(t, new Error('specialTerms.TERM_ABOVE_MAXIMUM:3'), 'x')).toContain(
            '3 months',
        );
    });
});

describe('the special terms form', () => {
    beforeEach(() => {
        setLocale('en');
        setActivePinia(createPinia());
        vi.clearAllMocks();
        api.partner.mockResolvedValue({ items: [], totalItems: 0 });
        for (const key of Object.keys(api.query)) delete api.query[key];
    });

    it('prefills the counterparties of the partner from the link', async () => {
        api.query.partner = '4';
        api.partner.mockResolvedValue({
            items: [{ counterpartyId: '11', name: 'customer-11' }],
            totalItems: 1,
        });

        const { form } = await open();

        expect(api.partner).toHaveBeenCalledWith('4', 100, 0, undefined, true);
        expect(form.counterpartyIds).toEqual(['11']);
        expect(form.partnerId).toBe('4');
    });

    it('takes the partner of the counterparty named in the link', async () => {
        api.query.counterparty = '11';
        api.party.mockResolvedValue({
            partner: { value: '4', label: 'partner-4' },
            mainContractId: null,
        });

        const { form } = await open();

        expect(form).toMatchObject({ partnerId: '4', counterpartyIds: ['11'] });
    });

    it('picks every counterparty of a chosen partner, and none of a very large one', async () => {
        const { form, party } = await open();
        const rows = (n: number) =>
            Array.from({ length: n }, (_, i) => ({
                counterpartyId: `c${i}`,
                name: `customer-${i}`,
            }));
        const serve = (all: ReturnType<typeof rows>) =>
            api.partner.mockImplementation(async (_p: string, take: number, skip: number) => ({
                items: all.slice(skip, skip + take),
                totalItems: all.length,
            }));

        serve(rows(1));
        await party.choose({ value: '4', label: 'partner-4' });
        expect(form.counterpartyIds).toEqual(['c0']);
        expect(party.total.value).toBe(1);

        serve(rows(150));
        await party.choose({ value: '5', label: 'partner-5' });
        expect(form).toMatchObject({ partnerId: '5' });
        expect(form.counterpartyIds).toHaveLength(150);
        expect(party.total.value).toBe(150);

        serve(rows(250));
        await party.choose({ value: '6', label: 'partner-6' });
        expect(form.counterpartyIds).toEqual([]);
        expect(party.total.value).toBe(250);
    });

    it('saves a draft again into the same draft and submits that one', async () => {
        api.save.mockResolvedValue({ id: '9' });
        api.submit.mockResolvedValue({ id: '9' });
        const state = await open();
        state.form.title = 'Winter';

        await state.saveDraft();
        Object.assign(state.form, filled());
        await state.submit();

        expect(api.save.mock.calls[0]?.[1]).toBeNull();
        expect(api.save.mock.calls[1]?.[1]).toBe('9');
        expect(api.submit).toHaveBeenCalledWith('9');
        expect(api.request).not.toHaveBeenCalled();
    });

    it('does not send an incomplete form', async () => {
        const state = await open();

        await state.submit();

        expect(state.errors.value.percent).toBe('required');
        expect(api.request).not.toHaveBeenCalled();
    });
});

describe('special terms given as steps', () => {
    const steps = (rows: Array<[string, string]>): LadderForm => ({
        metric: 'weight',
        steps: rows.map(([threshold, rate]) => ({ threshold, rate })),
    });
    const stepped = (
        rows: Array<[string, string]> = [
            ['100', '3'],
            ['500', '6'],
        ],
    ): SpecialTermsFormState => ({
        ...filled(),
        percent: '',
        steps: true,
        ladder: steps(rows),
    });
    const caps = { percentByLevel: { none: 5, own: 7, 'customer-signed': null }, maxMonths: 3 };

    it('needs no flat percent and sends the steps without one', () => {
        expect(validateSpecialTerms(stepped(), 'submit')).toEqual({});
        expect(toGrantInput(stepped(), null)).toMatchObject({
            percent: null,
            ladder: {
                metric: 'weight',
                steps: [
                    { threshold: 100, percent: 3 },
                    { threshold: 500, percent: 6 },
                ],
            },
        });
    });

    it('sends the flat percent and no steps while the mode is flat, whatever the steps hold', () => {
        const flat = { ...filled(), ladder: steps([['100', '3']]) };
        expect(toGrantInput(flat, null)).toMatchObject({ percent: 5, ladder: null });
    });

    it('refuses steps that do not rise, and unfinished ones on submit only', () => {
        const flat = stepped([
            ['100', '5'],
            ['200', '5'],
        ]);
        expect(validateSpecialTerms(flat, 'submit').ladder).toBe('ladderInvalid');
        expect(validateSpecialTerms(flat, 'draft').ladder).toBe('ladderInvalid');
        const unfinished = stepped([
            ['100', '3'],
            ['', ''],
        ]);
        expect(validateSpecialTerms(unfinished, 'submit').ladder).toBe('ladderInvalid');
        expect(validateSpecialTerms(unfinished, 'draft')).toEqual({});
    });

    it('sends only the finished steps of a draft, and null when none is finished', () => {
        const draft = toDraftInput(
            stepped([
                ['100', '3'],
                ['', ''],
            ]),
            null,
        );
        expect(draft.ladder).toEqual({ metric: 'weight', steps: [{ threshold: 100, percent: 3 }] });
        expect(toDraftInput(stepped([['', '']]), null).ladder).toBeNull();
    });

    it('judges the cap by the highest step', () => {
        const form = { ...stepped(), commitmentLevel: 'none' };
        expect(validateSpecialTerms(form, 'submit', Date.now(), undefined, caps)).toMatchObject({
            percent: 'percentAboveCap',
        });
        expect(
            validateSpecialTerms(
                stepped([
                    ['100', '3'],
                    ['500', '5'],
                ]),
                'submit',
                Date.now(),
                undefined,
                caps,
            ),
        ).toEqual({});
    });

    it('does not take steps for another benefit than an additional discount', () => {
        const fixed = {
            ...stepped(),
            benefitType: 'fixed-price',
            fixedPrice: '10',
            productIds: ['1'],
        };
        expect(toGrantInput(fixed, null).ladder).toBeNull();
    });
});
