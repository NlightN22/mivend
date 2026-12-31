// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';

const sliceApi = vi.hoisted(() => ({ addSliceMembers: vi.fn(), searchSliceSubjects: vi.fn() }));
vi.mock('../../api/salesSlices', async importOriginal => ({
    ...(await importOriginal<typeof import('../../api/salesSlices')>()),
    ...sliceApi,
}));

import { useAddSliceMembers } from '../../composables/useAddSliceMembers';

describe('product group picker hierarchy', () => {
    it('keeps the same group name at two levels as two members with their paths', async () => {
        const options = [
            { subjectId: '10', name: 'Filters', path: '', depth: 0 },
            { subjectId: '11', name: 'Filters', path: 'Parts / Trucks', depth: 2 },
        ];
        sliceApi.searchSliceSubjects.mockResolvedValue(options);
        sliceApi.addSliceMembers.mockResolvedValue(undefined);
        let form!: ReturnType<typeof useAddSliceMembers>;
        createApp(
            defineComponent({
                setup() {
                    form = useAddSliceMembers(
                        () => 's1',
                        () => 'productGroup',
                    );
                    return () => h('div');
                },
            }),
        ).mount(document.createElement('div'));
        form.pick(options[0]);
        form.pick(options[1]);
        await nextTick();
        expect(form.picked.value.map(p => [p.subjectId, p.path])).toEqual([
            ['10', ''],
            ['11', 'Parts / Trucks'],
        ]);
        expect(await form.submit()).toBe(true);
        expect(
            sliceApi.addSliceMembers.mock.calls[0][1].map(
                (m: { subjectId: string }) => m.subjectId,
            ),
        ).toEqual(['10', '11']);
    });
});
