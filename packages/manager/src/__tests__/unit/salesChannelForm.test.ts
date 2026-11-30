import { beforeEach, describe, expect, it, vi } from 'vitest';

const create = vi.fn();
const rename = vi.fn();
vi.mock('../../api/salesChannels', () => ({
    createSalesChannel: (...args: unknown[]) => create(...args),
    renameSalesChannel: (...args: unknown[]) => rename(...args),
}));

import { useSalesChannelForm } from '../../composables/useSalesChannelForm';

const channel = { id: '7', uuid: 'u', name: 'Retail', active: true, territoryCount: 0 };

describe('useSalesChannelForm', () => {
    beforeEach(() => {
        create.mockReset();
        rename.mockReset();
    });

    it('refuses an empty name without calling the server', async () => {
        const form = useSalesChannelForm(null);
        form.name.value = '   ';
        expect(await form.submit()).toBe(false);
        expect(form.error.value).toBe('nameRequired');
        expect(create).not.toHaveBeenCalled();
    });

    it('creates with the trimmed name when no channel is given', async () => {
        create.mockResolvedValue(channel);
        const form = useSalesChannelForm(null);
        form.name.value = ' Online ';
        expect(await form.submit()).toBe(true);
        expect(create).toHaveBeenCalledWith('Online');
    });

    it('renames an existing channel and reports a server refusal', async () => {
        rename.mockRejectedValue(new Error('taken'));
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const form = useSalesChannelForm(channel);
        expect(form.name.value).toBe('Retail');
        form.name.value = 'Wholesale';
        expect(await form.submit()).toBe(false);
        expect(rename).toHaveBeenCalledWith('7', 'Wholesale');
        expect(form.failed.value).toBe(true);
        warn.mockRestore();
    });
});
