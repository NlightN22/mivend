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
vi.mock('vue-router', () => ({
    useRoute: () => ({ params: {}, query: api.query }),
    useRouter: () => ({ push: api.push, replace: api.replace }),
}));

import { useSpecialTermsForm } from '../../composables/useSpecialTermsForm';

const filled = () => ({
    ...blankSpecialTermsForm(),
    priceTypeCode: 'WHOLESALE',
    percent: '5',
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

    it('applies to everyone only when that is said', () => {
        const form = { ...filled(), counterpartyIds: [] };

        expect(validateSpecialTerms(form, 'submit').counterpartyIds).toBe('customersRequired');
        expect(validateSpecialTerms({ ...form, allCustomers: true }, 'submit')).toEqual({});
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
        expect(validateSpecialTerms({ ...form, allCustomers: true }, 'submit').percent).toBe(
            'markupNamedOnly',
        );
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
