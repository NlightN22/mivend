import { RuleTester } from 'eslint';
import { describe, it } from 'vitest';

import rule from '../no-own-hierarchy-walk.js';

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

new RuleTester({ languageOptions: { ecmaVersion: 2022, sourceType: 'module' } }).run(
    'no-own-hierarchy-walk',
    rule,
    {
        valid: [
            'hierarchy.team(ctx, id);',
            'const registry = ["EmployeeManager"];',
            'const branchFilter = { branchId };',
            'function teamDepartments(ctx) { return departmentId; }',
        ],
        invalid: [
            { code: 'const sql = `SELECT 1 FROM "employee_manager"`;', errors: 1 },
            { code: 'const sql = "SELECT 1 FROM employee_manager";', errors: 1 },
            { code: 'edge.managerErpIds;', errors: 1 },
            { code: "import { EmployeeManager } from '@mivend/plugin-access-control';", errors: 1 },
            { code: "import Row from './entities/employee-manager.entity';", errors: 1 },
            { code: 'function subordinatesOf(a) { return { departmentId: a }; }', errors: 1 },
            { code: 'const headsOf = () => "branchId";', errors: 1 },
        ],
    },
);
