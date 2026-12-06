import type { Meta, StoryObj } from '@storybook/vue3';
import MvFlagNotes from '../../../ui-kit/src/components/MvDocumentLines/MvFlagNotes.vue';
import { setLocale } from '../i18n';
import { tr } from './lazyLabels';

const meta: Meta<typeof MvFlagNotes> = {
    title: 'Orders/FlagNotesConsequence',
    component: MvFlagNotes,
};

export default meta;
type Story = StoryObj<typeof MvFlagNotes>;

const notes = () => [
    {
        text: tr('orderLines.checkTitles.multiplicityViolated'),
        badge: {
            label: tr('orderLines.consequence.hold'),
            variant: 'danger' as const,
            caption: tr('orderLines.consequence.caption'),
        },
    },
];

const inLocale = (locale: string) => [
    async () => {
        await setLocale(locale);
    },
];

export const English: Story = {
    loaders: inLocale('en'),
    render: () => ({
        components: { MvFlagNotes },
        setup: () => ({ notes: notes() }),
        template: '<MvFlagNotes :notes="notes" />',
    }),
};
export const Russian: Story = {
    loaders: inLocale('ru'),
    render: () => ({
        components: { MvFlagNotes },
        setup: () => ({ notes: notes() }),
        template: '<MvFlagNotes :notes="notes" />',
    }),
};
