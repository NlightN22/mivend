// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';

const api = vi.hoisted(() => ({ fetchModelKinds: vi.fn(), createPlanningModel: vi.fn() }));
vi.mock('../../api/planningModels', () => api);

import {
    useCreatePlanningModel,
    type CreatePlanningModelForm,
} from '../../composables/useCreatePlanningModel';

const KINDS = [
    {
        code: 'distribution',
        name: 'Distribution plan',
        dimensions: [
            { dimension: 'brand', name: 'Brand', required: true, isPeriod: false },
            { dimension: 'month', name: 'Month', required: true, isPeriod: true },
            { dimension: 'territory', name: 'Territory', required: true, isPeriod: false },
            { dimension: 'channel', name: 'Sales channel', required: false, isPeriod: false },
        ],
    },
];

function mountForm(): CreatePlanningModelForm {
    let form!: CreatePlanningModelForm;
    createApp(
        defineComponent({
            setup() {
                form = useCreatePlanningModel();
                return () => h('div');
            },
        }),
    ).mount(document.createElement('div'));
    return form;
}
const settle = async (): Promise<void> => {
    for (let i = 0; i < 5; i += 1) await nextTick();
    await new Promise(resolve => setTimeout(resolve, 0));
};

describe('create planning model form', () => {
    beforeEach(() => {
        api.fetchModelKinds.mockReset().mockResolvedValue(KINDS);
        api.createPlanningModel.mockReset().mockResolvedValue({ id: '9' });
    });

    it('puts the month first and locks it with every dimension the kind requires', async () => {
        const form = mountForm();
        await settle();
        form.kindCode.value = 'distribution';
        expect(form.allowed.value.map(d => d.dimension)).toEqual([
            'month',
            'brand',
            'territory',
            'channel',
        ]);
        const [month, brand, , channel] = form.allowed.value;
        expect([month, brand, channel].map(form.isLocked)).toEqual([true, true, false]);
        form.toggle(brand, false);
        expect(form.isChosen(brand)).toBe(true);
        expect(form.isChosen(channel)).toBe(false);
    });

    it('sends the chosen dimensions in key order with the required flag, never a code', async () => {
        const form = mountForm();
        await settle();
        form.kindCode.value = 'distribution';
        form.name.value = '  Growth ';
        form.toggle(form.allowed.value[3], true);
        expect((await form.submit())?.id).toBe('9');
        expect(api.createPlanningModel).toHaveBeenCalledWith('Growth', 'distribution', [
            { dimension: 'month', required: true },
            { dimension: 'brand', required: true },
            { dimension: 'territory', required: true },
            { dimension: 'channel', required: false },
        ]);
    });

    it('asks for the kind and the name and keeps the form when the server refuses', async () => {
        const form = mountForm();
        await settle();
        expect(await form.submit()).toBeNull();
        expect(form.errors.value).toEqual({ name: true, kind: true });
        expect(api.createPlanningModel).not.toHaveBeenCalled();
        form.kindCode.value = 'distribution';
        form.name.value = 'X';
        api.createPlanningModel.mockRejectedValue(new Error('no'));
        expect(await form.submit()).toBeNull();
        expect(form.failed.value).toBe(true);
    });
});
