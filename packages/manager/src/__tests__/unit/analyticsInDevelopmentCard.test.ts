// @vitest-environment jsdom
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils';
import { ref } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { localizeReport } from '../../api/analytics';
import { i18n, setLocale } from '../../i18n';
import AnalyticsPage from '../../pages/analytics/AnalyticsPage.vue';

const entry = {
    key: 'overdue-receivables-month-end',
    title: 'Server title',
    description: 'Server description',
    area: 'receivables',
    status: 'in_development',
    note: 'Server note',
};

vi.mock('../../composables/useAnalyticsReports', () => ({
    useAnalyticsReports: () => ({
        reports: ref([localizeReport(entry)]),
        loading: ref(false),
        failed: ref(false),
        load: vi.fn(),
    }),
}));

afterEach(() => setLocale('en'));

describe('month-end overdue receivables card', () => {
    it.each([
        ['en', 'Overdue receivables at month end', 'In development'],
        ['ru', 'ПДЗ на конец месяца', 'В разработке'],
    ] as const)('is marked as in development (%s)', async (locale, title, badge) => {
        await setLocale(locale);
        const wrapper = mount(AnalyticsPage, {
            global: {
                plugins: [i18n],
                stubs: { RouterLink: RouterLinkStub, GlossaryHint: true },
            },
        });
        await flushPromises();
        expect(wrapper.text()).toContain(title);
        expect(wrapper.text()).toContain(badge);
    });
});
