// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';
import RebateProgramParticipantAcceptance from '../../components/commercial-terms/RebateProgramParticipantAcceptance.vue';
import RebateProgramAcceptances from '../../components/commercial-terms/RebateProgramAcceptances.vue';
import type { RebateProgramParticipation } from '../../api/rebateProgram';
import { emptyProgramForm, programFormToInput } from '../../utils/rebateProgramDraft';

const participation = (over: Partial<RebateProgramParticipation>): RebateProgramParticipation =>
    ({
        uuid: 'p1',
        partnerUuid: 'pu1',
        status: 'joined',
        needsAcceptance: true,
        acceptedTermsVersion: null,
        ...over,
    }) as RebateProgramParticipation;

const mountRow = (p: RebateProgramParticipation, canRecord: boolean) =>
    mount(RebateProgramParticipantAcceptance, {
        props: { participation: p, termsVersion: 3, canRecord },
        global: { plugins: [i18n] },
    });

describe('program acceptance in the manager portal', () => {
    beforeEach(() => setLocale('en'));

    it('says a partner waits for acceptance and offers the record only with the right', () => {
        const withRight = mountRow(participation({}), true);
        expect(withRight.text()).toContain('Waiting for acceptance');
        expect(withRight.text()).toContain('Never accepted');
        expect(withRight.find('[data-testid=acceptance-record-open]').exists()).toBe(true);
        const without = mountRow(participation({}), false);
        expect(without.find('[data-testid=acceptance-record-open]').exists()).toBe(false);
    });

    it('shows the accepted version and no record button once accepted', () => {
        const row = mountRow(
            participation({ needsAcceptance: false, acceptedTermsVersion: 3 }),
            true,
        );
        expect(row.text()).toContain('Terms accepted');
        expect(row.text()).toContain('accepted version 3');
        expect(row.find('[data-testid=acceptance-record-open]').exists()).toBe(false);
    });

    it('records only after confirmation and passes the note', async () => {
        const row = mountRow(participation({}), true);
        await row.get('[data-testid=acceptance-record-open]').trigger('click');
        expect(row.text()).toContain('terms version 3');
        expect(row.emitted('accept')).toBeUndefined();
        await row.get('[data-testid=acceptance-record-form] input').setValue('by phone');
        await row.get('[data-testid=acceptance-record-confirm]').trigger('click');
        expect(row.emitted('accept')).toEqual([['by phone']]);
    });

    it('lists acceptances with the channel and the person who recorded one', () => {
        const wrapper = mount(RebateProgramAcceptances, {
            props: {
                currentVersion: 3,
                partners: { pu1: { id: '7', name: 'Partner A' } },
                acceptances: [
                    {
                        uuid: 'a1',
                        number: '9001',
                        programUuid: 'x',
                        partnerUuid: 'pu1',
                        termsVersion: 3,
                        channel: 'manager-on-behalf',
                        acceptedByName: 'Staff One',
                        acceptedAt: '2027-01-05T10:00:00.000Z',
                        note: 'by phone',
                    },
                ],
            },
            global: { plugins: [i18n], stubs: { RouterLink: { template: '<a><slot /></a>' } } },
        });
        expect(wrapper.text()).toContain('Partner A');
        expect(wrapper.text()).toContain('Recorded by Staff One on behalf of the client');
        expect(wrapper.text()).toContain('by phone');
    });

    it('sends the acceptance requirement with the draft', () => {
        const form = {
            ...emptyProgramForm(),
            templateUuid: 'tpl',
            periodFrom: '2027-01-01',
            periodTo: '2027-03-31',
            settlementInterval: 'quarter',
            metric: 'turnover',
            goalKind: 'threshold',
            budgetPolicy: 'stop',
            steps: [{ threshold: '0', rate: '2' }],
            requiresAcceptance: true,
        };
        const result = programFormToInput(form, 'RUB');
        if (!('input' in result)) throw new Error('expected input');
        expect(result.input.requiresAcceptance).toBe(true);
    });
});
