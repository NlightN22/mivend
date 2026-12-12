// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';
import { operationKey, type StructureLogEntry } from '../../api/partnerStructure';
import PartnerEventTimeline from '../../components/partners/PartnerEventTimeline.vue';

const entry = (id: string, operation: string): StructureLogEntry =>
    ({
        id,
        uuid: `u${id}`,
        operation,
        reason: 'Reason text',
        actorAdministratorId: '5',
        effectiveDate: '2026-01-02',
        partnerIds: ['1'],
        partners: [{ id: '1', number: '100', name: 'Partner A' }],
        counterpartyIds: ['10', '11'],
        createdAt: '2026-01-02T10:00:00.000Z',
    }) as StructureLogEntry;
const global = { plugins: [i18n], stubs: { RouterLink: { template: '<a><slot /></a>' } } };

describe('partner history timeline', () => {
    beforeEach(() => setLocale('en'));

    it('labels the credit initialisation entry instead of the unknown fallback', () => {
        expect(operationKey('credit-init')).toBe('partners.structure.operations.credit-init');
        expect(operationKey('mystery')).toBe('partners.structure.operations.unknown');
    });

    it('shows operation, reason and actor, and the partners only in the detailed mode', () => {
        const props = {
            entries: [entry('1', 'credit-init')],
            actors: new Map([['5', 'Manager One']]),
        };
        const short = mount(PartnerEventTimeline, { props, global });
        expect(short.text()).toContain('Credit figures initialised');
        expect(short.text()).toContain('Reason text');
        expect(short.text()).toContain('Manager One');
        expect(short.find('[data-testid=timeline-detail]').exists()).toBe(false);
        const full = mount(PartnerEventTimeline, { props: { ...props, detailed: true }, global });
        expect(full.get('[data-testid=timeline-detail]').text()).toContain('Partner A');
    });
});
