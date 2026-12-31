import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { AdminApiError } from '../../api/client';
import type { PartnerCandidate } from '../../api/partnerCandidates';
import {
    errorsOf,
    firstError,
    stepBlocker,
    warningsOf,
    wizardIssues,
    type WizardFacts,
} from '../../composables/partnerWizardRules';
import type { PartnerWizardState } from '../../composables/usePartnerWizard';
import enWizard from '../../i18n/en/partnerWizard';
import ruWizard from '../../i18n/ru/partnerWizard';

const created = vi.hoisted(() => vi.fn());
vi.mock('../../api/partners', () => ({
    createPartner: created,
    fetchResponsibleCandidates: vi.fn().mockResolvedValue([{ value: '7', label: 'Manager' }]),
    partnerErrorKey: (e: unknown, fallback: string) =>
        e instanceof AdminApiError && e.code === 'PARTNER_RESPONSIBLE_REQUIRED'
            ? 'partners.wizard.issues.managerRequired'
            : fallback,
}));
vi.mock('../../api/partnerCandidates', () => ({
    fetchCounterpartySites: vi.fn().mockResolvedValue([]),
    fetchPartnerCandidate: vi.fn(),
    searchPartnerCandidates: vi.fn(),
}));

const candidate = (over: Partial<PartnerCandidate> = {}): PartnerCandidate => ({
    counterpartyId: '5',
    erpId: 'cp-5',
    name: 'Counterparty five',
    inn: '7700000001',
    taxIdDefect: null,
    linked: false,
    partnerId: null,
    partnerNumber: null,
    partnerName: null,
    ...over,
});
const facts = (over: Partial<WizardFacts> = {}): WizardFacts => ({
    counterparty: candidate(),
    ownSiteCount: 1,
    extraSiteCount: 0,
    name: 'Name',
    managerId: '7',
    ...over,
});
const codes = (f: WizardFacts): string[] => wizardIssues(f).map(i => i.code);

const keys = (value: unknown, prefix = ''): string[] =>
    Object.entries(value as Record<string, unknown>).flatMap(([k, v]) =>
        typeof v === 'object' && v !== null ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`],
    );

describe('wizard rules', () => {
    it('has no issue when everything is chosen', () => {
        expect(codes(facts())).toEqual([]);
    });

    it('blocks without a counterparty, with a linked one and with a bad tax id', () => {
        expect(codes(facts({ counterparty: null }))).toEqual(['counterpartyRequired']);
        expect(codes(facts({ counterparty: candidate({ linked: true }) }))).toEqual([
            'counterpartyLinked',
        ]);
        expect(codes(facts({ counterparty: candidate({ taxIdDefect: 'EMPTY' }) }))).toEqual([
            'taxIdInvalid',
        ]);
    });

    it('blocks a blank name and a missing manager', () => {
        expect(codes(facts({ name: '  ', managerId: '' }))).toEqual([
            'nameRequired',
            'managerRequired',
        ]);
    });

    it('warns about no sites without blocking', () => {
        const issues = wizardIssues(facts({ ownSiteCount: 0 }));
        expect(errorsOf(issues)).toEqual([]);
        expect(warningsOf(issues).map(i => i.code)).toEqual(['noSites']);
        expect(firstError(issues)).toBeNull();
    });

    it('does not warn about sites before a counterparty is chosen', () => {
        expect(codes(facts({ counterparty: null, ownSiteCount: 0 }))).toEqual([
            'counterpartyRequired',
        ]);
    });

    it('finds the first error in step order and the blocker of a step', () => {
        const issues = wizardIssues(facts({ counterparty: null, name: '' }));
        expect(firstError(issues)?.code).toBe('counterpartyRequired');
        expect(stepBlocker(issues, 'counterparty')?.field).toBe('counterparty');
        expect(stepBlocker(issues, 'sites')).toBeNull();
        expect(stepBlocker(issues, 'confirm')?.code).toBe('nameRequired');
    });
});

describe('wizard state', () => {
    beforeEach(() => {
        setActivePinia(createPinia());
        created.mockReset();
    });

    async function ready(): Promise<{
        wizard: PartnerWizardState;
        focus: ReturnType<typeof vi.fn>;
    }> {
        const { usePartnerWizard } = await import('../../composables/usePartnerWizard');
        const focus = vi.fn();
        const wizard = usePartnerWizard(focus);
        await wizard.pick(candidate());
        return { wizard, focus };
    }

    it('prefills the name from the counterparty until the person edits it', async () => {
        const { wizard } = await ready();
        expect(wizard.name.value).toBe('Counterparty five');
        wizard.setName('My name');
        await wizard.pick(candidate({ counterpartyId: '6', name: 'Other' }));
        expect(wizard.name.value).toBe('My name');
    });

    it('refuses to submit without a manager and focuses the first error', async () => {
        const { wizard, focus } = await ready();
        expect(await wizard.submit()).toBeNull();
        expect(created).not.toHaveBeenCalled();
        await Promise.resolve();
        await new Promise(r => setTimeout(r));
        expect(focus).toHaveBeenCalledWith('manager');
        expect(wizard.step.value).toBe('confirm');
    });

    it('keeps the entries after a server error and sends the sites once on success', async () => {
        const { wizard } = await ready();
        wizard.managerId.value = '7';
        wizard.addSite({ siteId: '9' } as never);
        wizard.addSite({ siteId: '9' } as never);
        created.mockRejectedValueOnce(new Error('down'));
        expect(await wizard.submit()).toBeNull();
        expect(wizard.submitError.value).toBe('partners.wizard.submitFailed');
        expect([wizard.name.value, wizard.managerId.value, wizard.extraSites.value.length]).toEqual(
            ['Counterparty five', '7', 1],
        );
        created.mockResolvedValueOnce('42');
        expect(await wizard.submit()).toBe('42');
        expect(created).toHaveBeenLastCalledWith({
            counterpartyId: '5',
            name: 'Counterparty five',
            responsibleAdministratorId: '7',
            siteIds: ['9'],
        });
    });

    describe('the responsible manager by right', () => {
        const signIn = async (permissions: string[]): Promise<void> => {
            const { useAuthStore } = await import('../../stores/auth');
            useAuthStore().administrator = {
                id: '9',
                firstName: 'Own',
                lastName: 'Manager',
                user: { roles: [{ code: 'manager', permissions }] },
            } as never;
        };

        it('makes a person with only CreatePartner the owner of the partner', async () => {
            await signIn(['CreatePartner']);
            const { wizard } = await ready();
            expect(wizard.lacksEditPartners).toBe(true);
            expect(wizard.managerId.value).toBe('9');
            created.mockResolvedValueOnce('42');
            expect(await wizard.submit()).toBe('42');
            expect(created).toHaveBeenLastCalledWith(
                expect.objectContaining({ responsibleAdministratorId: '9' }),
            );
        });

        it('leaves the owner to be chosen for a person with EditPartners', async () => {
            await signIn(['CreatePartner', 'EditPartners']);
            const { wizard } = await ready();
            expect(wizard.lacksEditPartners).toBe(false);
            expect(wizard.managerId.value).toBe('');
            expect(await wizard.submit()).toBeNull();
        });
    });

    it('ignores a second submit while the first is running', async () => {
        const { wizard } = await ready();
        wizard.managerId.value = '7';
        let finish: (id: string) => void = () => undefined;
        created.mockReturnValueOnce(new Promise<string>(r => (finish = r)));
        const first = wizard.submit();
        expect(await wizard.submit()).toBeNull();
        finish('1');
        expect(await first).toBe('1');
        expect(created).toHaveBeenCalledTimes(1);
    });
});

describe('wizard catalogue', () => {
    it('has the same keys in en and ru', () => {
        expect(keys(ruWizard).sort()).toEqual(keys(enWizard).sort());
    });
});
