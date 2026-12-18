// The reporting hierarchy has one core (docs/access-control.md); other code asks it instead of reading the rows.
const ROWS = /employee_manager|managerErpIds/;
const DERIVES = /subordinate|underling|headsOf|teamBelow|reportsOf/i;
const ORG_FIELD = /^(departmentId|departmentErpId|branchId)$/;

const nameOf = node =>
    node.id?.name ??
    (node.parent?.type === 'VariableDeclarator' ? node.parent.id.name : node.parent?.key?.name) ??
    '';

export default {
    meta: {
        type: 'problem',
        docs: { description: 'Disallow reading the reporting rows outside the hierarchy core.' },
        schema: [],
    },
    create(context) {
        const derivations = [];
        const rows = node =>
            context.report({
                node,
                message:
                    'Only the hierarchy core reads the reporting rows. Ask ReportingHierarchyService (team, heads, graph, departmentsOf) or nearestHeadSql / TOP_ERP_ID_SQL from @mivend/plugin-access-control.',
            });
        const orgField = (node, name) => {
            const owner = derivations.at(-1);
            if (!owner?.derives || !ORG_FIELD.test(name)) return;
            context.report({
                node,
                message:
                    'Who is under whom comes from the reporting hierarchy, never from a department or branch: use ReportingHierarchyService.',
            });
        };
        const enter = node => {
            const derives = DERIVES.test(nameOf(node)) || Boolean(derivations.at(-1)?.derives);
            derivations.push({ derives });
        };
        const leave = () => derivations.pop();
        return {
            FunctionDeclaration: enter,
            FunctionExpression: enter,
            ArrowFunctionExpression: enter,
            'FunctionDeclaration:exit': leave,
            'FunctionExpression:exit': leave,
            'ArrowFunctionExpression:exit': leave,
            ImportDeclaration(node) {
                const entity =
                    /employee-manager\.entity$/.test(node.source.value) ||
                    node.specifiers.some(s => s.imported?.name === 'EmployeeManager');
                if (entity) rows(node);
            },
            Identifier(node) {
                if (ROWS.test(node.name)) rows(node);
                orgField(node, node.name);
            },
            Literal(node) {
                if (typeof node.value !== 'string') return;
                if (ROWS.test(node.value)) rows(node);
                else orgField(node, node.value);
            },
            TemplateElement(node) {
                if (ROWS.test(node.value.raw)) rows(node);
            },
        };
    },
};
