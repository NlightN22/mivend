import { describe, expect, it } from 'vitest';
import { conditionsFromQuery } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';

import { REGISTER_COLUMNS } from '../../components/contracts/registerColumns';

// The filter in the Work reminder link (external-approvals signed-copy-notice-body.ts) must stay readable by the register.
describe('contracts register link from the signed-copy reminder', () => {
    it('reads as "scan confirmed is false"', () => {
        const conditions = conditionsFromQuery(
            decodeURIComponent('scanConfirmed%3AisFalse%3A'),
            toFilterColumns(REGISTER_COLUMNS),
        );
        expect(conditions).toHaveLength(1);
        expect(conditions[0]).toMatchObject({ columnKey: 'scanConfirmed', operator: 'isFalse' });
    });
});
