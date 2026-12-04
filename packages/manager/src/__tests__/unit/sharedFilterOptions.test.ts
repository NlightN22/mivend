import { describe, expect, it } from 'vitest';
import {
    resetSharedFilterOptions,
    sharedFilterOptions,
} from '../../composables/sharedFilterOptions';

const flush = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));

describe('shared filter options', () => {
    it('forgets every list on reset and drops an answer that was asked for before it', async () => {
        const answers: Array<(list: Array<{ value: string; label: string }>) => void> = [];
        const use = sharedFilterOptions(
            'things',
            () => new Promise(resolve => answers.push(resolve)),
        );
        const options = use();
        resetSharedFilterOptions();
        use();
        answers[0]([{ value: '1', label: 'previous user' }]);
        await flush();
        expect(options.value).toEqual([]);
        answers[1]([{ value: '2', label: 'current user' }]);
        await flush();
        expect(options.value).toEqual([{ value: '2', label: 'current user' }]);
    });
});
