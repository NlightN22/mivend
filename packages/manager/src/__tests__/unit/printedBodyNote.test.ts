// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import PrintedBodyNote from '../../components/print-templates/PrintedBodyNote.vue';
import { i18n } from '../../i18n';

const note = (source: string | null) =>
    mount(PrintedBodyNote, { props: { source }, global: { plugins: [i18n] } }).find(
        '[data-testid="default-body-note"]',
    );

describe('printed body note', () => {
    it('warns only for a print made from the default body', () => {
        expect(note('default').exists()).toBe(true);
        expect(note('uploaded').exists()).toBe(false);
        expect(note(null).exists()).toBe(false);
    });
});
