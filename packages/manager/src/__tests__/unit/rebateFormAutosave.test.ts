import { beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, nextTick, ref } from 'vue';
import type { RebateAgreement, RebateTemplate } from '../../api/rebate';
import type { RebateProgram, RebateProgramTemplate } from '../../api/rebateProgram';
import { useRebateDraftForm } from '../../composables/useRebateDraftForm';
import { useRebateProgramForm } from '../../composables/useRebateProgramForm';
import { clearPersonalUiState } from '../../composables/clearPersonalUiState';

const api = vi.hoisted(() => ({
    saveRebateDraft: vi.fn(),
    transitionRebate: vi.fn(),
    saveProgramDraft: vi.fn(),
}));
vi.mock('../../api/rebate', () => ({
    saveRebateDraft: api.saveRebateDraft,
    transitionRebate: api.transitionRebate,
    rebateErrorParts: () => null,
}));
vi.mock('../../api/rebateProgram', () => ({ saveProgramDraft: api.saveProgramDraft }));

const memory = (): Storage => {
    const store = new Map<string, string>();
    return {
        getItem: k => store.get(k) ?? null,
        setItem: (k, v) => void store.set(k, v),
        removeItem: k => void store.delete(k),
        clear: () => store.clear(),
        key: i => [...store.keys()][i] ?? null,
        get length() {
            return store.size;
        },
    };
};

const template = {
    current: true,
    uuid: 't1',
    key: 'turnover',
    metrics: ['net'],
    intervals: ['month', 'quarter'],
    goalKinds: ['none'],
    budgetPolicies: ['stop'],
    fieldRules: [],
    usable: true,
};
const templates = ref([template] as unknown as RebateTemplate[]);
const programTemplates = ref([template] as unknown as RebateProgramTemplate[]);

const agreement = (over: Record<string, unknown> = {}): RebateAgreement =>
    ({
        uuid: 'a1',
        version: 1,
        templateUuid: 't1',
        periodFrom: '2027-01-01',
        periodTo: '2027-12-31',
        settlementInterval: 'month',
        metric: 'net',
        scale: [{ threshold: 0, ratePercent: 1 }],
        limitAmount: null,
        goalAmount: null,
        goalPartnerCommitmentUuid: null,
        belowFloorAllowed: false,
        fundingOwnPercent: null,
        fundingSupplierPercent: null,
        ...over,
    }) as unknown as RebateAgreement;

const program = (over: Record<string, unknown> = {}): RebateProgram =>
    ({
        ...agreement(),
        uuid: 'p1',
        limitPerParticipant: null,
        limitProgram: null,
        goalKind: 'none',
        budgetPolicy: 'stop',
        basePeriodFrom: null,
        basePeriodTo: null,
        zeroBaseAllowed: false,
        ...over,
    }) as unknown as RebateProgram;

let user: string | null = '7';
const open = (editing: RebateAgreement | null = null, partner = 'partner-1') =>
    effectScope().run(() =>
        useRebateDraftForm(ref(partner), ref('RUB'), templates, editing, () => user),
    )!;
const openProgram = (editing: RebateProgram | null = null) =>
    effectScope().run(() =>
        useRebateProgramForm(ref('RUB'), programTemplates, editing, () => user),
    )!;

beforeEach(() => {
    vi.stubGlobal('sessionStorage', memory());
    vi.stubGlobal('localStorage', memory());
    vi.resetAllMocks();
    user = '7';
});

describe('retro bonus agreement autosave', () => {
    it('stores nothing for an untouched form, automatic choices included', async () => {
        open();
        open(agreement());
        await nextTick();
        expect(sessionStorage.length).toBe(0);
    });

    it('restores the values of a new form for the same partner only', () => {
        open().form.value.periodFrom = '2027-02-01';

        expect(open(null, 'partner-2').restored.value).toBe(false);
        const again = open();
        expect(again.restored.value).toBe(true);
        expect(again.form.value.periodFrom).toBe('2027-02-01');
    });

    it('restores an existing document while the server data is the same', () => {
        open(agreement()).form.value.steps[0].rate = '5';

        const again = open(agreement());
        expect(again.restored.value).toBe(true);
        expect(again.form.value.steps[0].rate).toBe('5');
    });

    it.each([
        ['a new version', { version: 2 }],
        ['an edit within the same version', { periodTo: '2027-06-30' }],
    ])('discards the draft after %s on the server', (_name, change) => {
        open(agreement()).form.value.steps[0].rate = '5';

        const again = open(agreement(change));
        expect(again.restored.value).toBe(false);
        expect(again.form.value.steps[0].rate).toBe('1');
        expect(sessionStorage.length).toBe(0);
    });

    it('never gives one user the draft of another', () => {
        open(agreement()).form.value.steps[0].rate = '5';
        user = '8';
        expect(open(agreement()).restored.value).toBe(false);
    });

    it('writes nothing once the user who opened the form is gone', () => {
        const form = open(agreement());
        user = null;
        form.form.value.steps[0].rate = '5';
        expect(sessionStorage.length).toBe(0);
    });

    it('is removed on logout, the other users keep theirs', () => {
        open(agreement()).form.value.steps[0].rate = '5';
        user = '8';
        open(agreement()).form.value.steps[0].rate = '6';

        clearPersonalUiState('7');

        expect(sessionStorage.length).toBe(1);
        expect(open(agreement()).form.value.steps[0].rate).toBe('6');
    });

    it('returns to the server values on discard', () => {
        open(agreement()).form.value.steps[0].rate = '5';
        const again = open(agreement());

        again.discardRestored();

        expect(again.form.value.steps[0].rate).toBe('1');
        expect(again.restored.value).toBe(false);
        expect(sessionStorage.length).toBe(0);
    });

    it('is cleared by a successful save', async () => {
        api.saveRebateDraft.mockResolvedValue(
            agreement({ scale: [{ threshold: 0, ratePercent: 5 }] }),
        );
        const form = open(agreement());
        form.form.value.steps[0].rate = '5';

        await form.submit();

        expect(sessionStorage.length).toBe(0);
    });

    it('is kept when the save fails', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        api.saveRebateDraft.mockRejectedValue(new Error('offline'));
        const form = open(agreement());
        form.form.value.steps[0].rate = '5';

        await form.submit();

        expect(sessionStorage.length).toBe(1);
    });

    it('moves a saved new document to its own draft when filing then fails', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        api.saveRebateDraft.mockResolvedValue(agreement());
        api.transitionRebate.mockRejectedValue(new Error('offline'));
        const form = open();
        Object.assign(form.form.value, {
            periodFrom: '2027-01-01',
            periodTo: '2027-12-31',
            settlementInterval: 'month',
        });
        form.form.value.steps[0].rate = '1';

        await form.saveAndSend();
        form.form.value.steps[0].rate = '9';

        expect(open().restored.value).toBe(false);
        expect(open(agreement()).form.value.steps[0].rate).toBe('9');
    });
});

describe('mass program autosave', () => {
    it('restores a new program and discards it back to the automatic choices', async () => {
        openProgram().form.value.periodFrom = '2027-02-01';

        const again = openProgram();
        expect(again.restored.value).toBe(true);
        again.discardRestored();
        await nextTick();

        expect(again.form.value.periodFrom).toBe('');
        expect(again.form.value.templateUuid).toBe('t1');
        expect(sessionStorage.length).toBe(0);
    });

    it('discards the draft of a program changed on the server', () => {
        openProgram(program()).form.value.goalAmount = '100';
        expect(openProgram(program({ goalAmount: 500 })).form.value.goalAmount).toBe('5');
        expect(sessionStorage.length).toBe(0);
    });

    it('is cleared by a successful save', async () => {
        api.saveProgramDraft.mockResolvedValue(program({ goalAmount: 10000 }));
        const form = openProgram(program());
        form.form.value.goalAmount = '100';

        await form.submit();

        expect(api.saveProgramDraft).toHaveBeenCalledOnce();
        expect(sessionStorage.length).toBe(0);
    });
});
