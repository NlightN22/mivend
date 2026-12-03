import { describe, expect, it } from 'vitest';
import {
    characteristicValid,
    draftIssue,
    draftToInput,
    emptyCharacteristic,
    emptyDraft,
    MAX_CHARACTERISTICS,
    type CharacteristicDraft,
} from '../../api/territoryProductRules';
import { addCondition, describeCharacteristic, isUsed } from '../../api/territoryRuleModel';

const entry = (change: Partial<CharacteristicDraft>): CharacteristicDraft => ({
    ...emptyCharacteristic(),
    ...change,
});

describe('typed characteristic drafts', () => {
    it('sends text, number and yes/no entries as the server reads them', () => {
        const draft = {
            ...emptyDraft(),
            characteristics: [
                entry({ key: 'Origin', kind: 'text', contains: ' fin ' }),
                entry({ key: 'Volume', kind: 'number', min: '4,5', max: '' }),
                entry({ key: 'Seasonal', kind: 'boolean', value: false }),
            ],
        };
        expect(draftToInput(draft).filter.characteristics).toEqual([
            { key: 'Origin', kind: 'text', contains: 'fin' },
            { key: 'Volume', kind: 'number', min: 4.5 },
            { key: 'Seasonal', kind: 'boolean', value: false },
        ]);
        expect(draftIssue(draft, '2026-01-01')).toBeNull();
    });

    it('flags an incomplete entry and a rule over the limit', () => {
        const bad = [
            entry({ key: '' }),
            entry({ key: 'a', kind: 'text', contains: ' ' }),
            entry({ key: 'a', kind: 'number' }),
            entry({ key: 'a', kind: 'number', min: '5', max: '1' }),
            entry({ key: 'a', kind: 'number', min: 'x' }),
            entry({ key: 'a', kind: 'boolean' }),
        ];
        for (const c of bad) expect(characteristicValid(c), JSON.stringify(c)).toBe(false);
        const draft = { ...emptyDraft(), characteristics: bad.slice(0, 1) };
        expect(draftIssue(draft, '2026-01-01')).toBe('characteristicInvalid');
        const many = Array.from({ length: MAX_CHARACTERISTICS + 1 }, () =>
            entry({ key: 'a', kind: 'boolean', value: true }),
        );
        expect(draftIssue({ ...emptyDraft(), characteristics: many }, '2026-01-01')).toBe(
            'characteristicInvalid',
        );
    });

    it('opens the condition with one empty row and counts it as used once filled', () => {
        const opened = addCondition(emptyDraft(), 'characteristics');
        expect(opened.characteristics).toHaveLength(1);
        expect(isUsed(opened, 'characteristics')).toBe(true);
    });

    it('reads a condition as people say it', () => {
        const names = { yes: 'Yes', no: 'No' };
        expect(
            describeCharacteristic(entry({ key: 'V', kind: 'number', min: '4', max: '20' }), names),
        ).toBe('V: 4–20');
        expect(describeCharacteristic(entry({ key: 'V', kind: 'number', min: '4' }), names)).toBe(
            'V: ≥ 4',
        );
        expect(describeCharacteristic(entry({ key: 'V', kind: 'number', max: '9' }), names)).toBe(
            'V: ≤ 9',
        );
        expect(
            describeCharacteristic(entry({ key: 'O', kind: 'text', contains: 'fin' }), names),
        ).toBe('O: «fin»');
        expect(
            describeCharacteristic(entry({ key: 'S', kind: 'boolean', value: true }), names),
        ).toBe('S: Yes');
    });
});
