import { describe, expect, it } from 'vitest';
import { MANUFACTURER_REQUIRED_CONTRACT_TYPES } from '@mivend/plugin-counterparty';

import {
    CONTRACT_DEFECT_CODES,
    CONTRACT_DEFECT_RULES,
    manufacturerTypes,
} from '../../contract-defect-rules';
import { contractDefectRowsSql } from '../../contract-defect-sql';

describe('contract defect rule registry', () => {
    it('has the nine rules with unique codes, a label key by code and a predicate over the contract alias', () => {
        expect(CONTRACT_DEFECT_CODES).toEqual([
            'no-term',
            'expired-still-live',
            'close-blocked',
            'no-scan',
            'scan-unconfirmed',
            'no-organization',
            'unknown-organization',
            'no-currency',
            'brand-without-manufacturer',
        ]);
        expect(new Set(CONTRACT_DEFECT_CODES).size).toBe(CONTRACT_DEFECT_RULES.length);
        for (const rule of CONTRACT_DEFECT_RULES) {
            expect(rule.labelKey).toBe(`contractDefects.rule.${rule.code}`);
            expect(rule.predicate).toContain('"k".');
        }
    });

    it('reuses the counterparty manufacturer type set and puts every code into the row query', () => {
        expect(manufacturerTypes()).toEqual([...MANUFACTURER_REQUIRED_CONTRACT_TYPES]);
        const sql = contractDefectRowsSql('SELECT 1');
        for (const code of CONTRACT_DEFECT_CODES) expect(sql).toContain(`THEN '${code}'`);
    });
});
