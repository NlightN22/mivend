import { describe, expect, it } from 'vitest';
import { subjectLabel } from '../../utils/salesPlanSubjectLabel';

describe('subjectLabel', () => {
    it('prefers the server name, translates the whole-company code, falls back to the id', () => {
        expect(subjectLabel({ subjectId: 'x', subjectName: 'Alpha' })).toBe('Alpha');
        expect(subjectLabel({ subjectId: 'all-companies', subjectName: null })).not.toBe(
            'all-companies',
        );
        expect(subjectLabel({ subjectId: 'org-9' })).toBe('org-9');
    });
});
