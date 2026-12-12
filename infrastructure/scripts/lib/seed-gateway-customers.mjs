// Customers, counterparties, contracts, trading points, staff.
import { branchErpIdOf } from './seed-gateway-catalog.mjs';

const entries = (stream, items) =>
    items.map(([entityId, fields]) => ({ stream, entityId, fields }));
const PASSWORD_FALLBACK = 'Password123!';

// Saving a department's mapping again re-runs the branch assignment of its administrators and counterparties.
async function reassignBranches({ admin }) {
    const overview = await admin('{ departmentBranchOverview { departmentErpId ownBranchId } }');
    for (const m of overview.departmentBranchOverview)
        if (m.ownBranchId)
            await admin(
                'mutation($d: String!, $b: String!) { setDepartmentBranch(departmentErpId: $d, branchId: $b) }',
                {
                    d: m.departmentErpId,
                    b: m.ownBranchId,
                },
            );
}

export const customerHandlers = {
    async customer(records, { admin }) {
        for (const r of records) {
            const result = await admin(
                `mutation($i: CreateCustomerInput!, $p: String) { createCustomer(input: $i, password: $p) { __typename ... on ErrorResult { errorCode } } }`,
                {
                    i: { emailAddress: r.email, firstName: r.firstName, lastName: r.lastName },
                    p: r.password ?? PASSWORD_FALLBACK,
                },
            );
            const created = result.createCustomer;
            if (
                created.__typename !== 'Customer' &&
                created.errorCode !== 'EMAIL_ADDRESS_CONFLICT_ERROR'
            )
                throw new Error(`customer ${r.email}: ${created.errorCode}`);
        }
    },

    // The exchange creates the counterparty (and carries its main contract and balance); the staff mutation sets what it no longer carries:
    // both names, credit, price type, department and group label. Without a department the branch is a staff override.
    async counterparty(records, ctx) {
        ctx.deliver(
            entries(
                'counterparty',
                records.map(r => [
                    r.erpId,
                    {
                        name: r.shortName ?? r.legalName,
                        fullName: r.legalName,
                        ...(r.inn ? { inn: r.inn } : {}),
                        isActive: r.isActive ?? true,
                        ...(r.mainContractErpId ? { mainContractId: r.mainContractErpId } : {}),
                    },
                ]),
            ),
        );
        ctx.deliver(
            records
                .filter(r => r.phone || r.officialEmail)
                .map(r => ({
                    stream: 'contact-info',
                    entityId: r.erpId,
                    fields: {
                        rows: [
                            ...(r.phone
                                ? [{ type: { name: 'Телефон' }, presentation: r.phone }]
                                : []),
                            ...(r.officialEmail
                                ? [
                                      {
                                          type: { name: 'АдресЭлектроннойПочты' },
                                          presentation: r.officialEmail,
                                      },
                                  ]
                                : []),
                        ],
                    },
                })),
        );
        for (const r of records)
            await ctx.admin(
                `mutation($e: String!, $l: String!, $s: String!, $i: String, $cl: Int!, $cb: Int!, $d: Int!, $p: String!, $a: Boolean!, $dep: String, $g: String) {
                    upsertCounterparty(erpId: $e, legalName: $l, shortName: $s, inn: $i, creditLimit: $cl, creditBalance: $cb,
                        paymentDelayDays: $d, priceType: $p, isActive: $a, departmentId: $dep, erpGroupLabel: $g) { id }
                }`,
                {
                    e: r.erpId,
                    l: r.legalName,
                    s: r.shortName ?? r.legalName,
                    i: r.inn ?? null,
                    cl: r.creditLimit ?? 0,
                    cb: r.creditBalance ?? 0,
                    d: r.paymentDelayDays ?? 0,
                    p: r.priceType ?? 'retail',
                    a: r.isActive ?? true,
                    dep: r.departmentId ?? null,
                    g: r.erpGroupLabel ?? null,
                },
            );
        await reassignBranches(ctx);
        const { branches } = await ctx.admin('{ branches { id erpId } }');
        for (const r of records.filter(x => x.branchId && !x.departmentId)) {
            const erpId = await branchErpIdOf(ctx, r.branchId);
            const found = await ctx.admin(
                'query($ids: [String!]) { counterparties(options: { take: 1, erpIds: $ids }) { items { id } } }',
                { ids: [r.erpId] },
            );
            await ctx.admin(
                'mutation($c: ID!, $b: String) { setCounterpartyBranchOverride(counterpartyId: $c, branchId: $b) }',
                {
                    c: found.counterparties.items[0].id,
                    b: branches.find(b => b.erpId === erpId).id,
                },
            );
        }
    },

    // The ERP needs the buyer's contract with each organization that stores a line's product, so a contract per other organization is delivered too.
    async contract(records, { deliver, admin }) {
        const { organizationRequisites } = await admin('{ organizationRequisites { erpId } }');
        const others = r =>
            organizationRequisites.map(o => o.erpId).filter(id => id !== r.organizationId);
        const extra = records.flatMap(r =>
            others(r).map(orgId => ({
                ...r,
                erpId: `${r.erpId}-${orgId}`,
                name: `${r.name} (${orgId})`,
                organizationId: orgId,
                creditLimit: undefined,
                debtDaysLimit: undefined,
            })),
        );
        deliver(
            entries(
                'contract',
                [...records, ...extra].map(r => [
                    r.erpId,
                    {
                        name: r.name,
                        counterpartyId: r.counterpartyErpId,
                        organizationId: r.organizationId,
                        priceTypeId: r.priceTypeId,
                        isActive: r.isActive ?? true,
                        ...(r.creditLimit != null ? { creditLimit: String(r.creditLimit) } : {}),
                        ...(r.debtDaysLimit != null
                            ? { debtDaysLimit: r.debtDaysLimit, paymentDelayDays: r.debtDaysLimit }
                            : {}),
                        isCustomerContract: r.isCustomerContract ?? true,
                    },
                ]),
            ),
        );
    },

    async tradingPoint(records, { deliver }) {
        deliver(
            entries(
                'point-of-sale',
                records.map(r => [
                    r.erpId,
                    {
                        name: r.name,
                        code: r.erpId,
                        counterpartyId: r.counterpartyErpId,
                        isActive: r.isActive ?? true,
                        ...(r.latitude != null ? { latitude: r.latitude } : {}),
                        ...(r.longitude != null ? { longitude: r.longitude } : {}),
                    },
                ]),
            ),
        );
        const rows = r => [
            ...(r.address ? [{ type: { name: 'Адрес' }, presentation: r.address }] : []),
            ...(r.contactPhone
                ? [{ type: { name: 'Телефон' }, presentation: r.contactPhone }]
                : []),
        ];
        deliver(
            records
                .filter(r => rows(r).length > 0)
                .map(r => ({
                    stream: 'contact-info',
                    entityId: r.erpId,
                    fields: { rows: rows(r) },
                })),
        );
    },

    // A portal login needs its counterparty to have a partner; one is made per counterparty through the Admin API.
    async customerCounterparty(records, { admin }) {
        const me = await admin('{ activeAdministrator { id } }');
        for (const r of records) {
            const found = await admin(
                'query($ids: [String!]) { counterparties(options: { take: 1, erpIds: $ids }) { items { id } } }',
                { ids: [r.counterpartyErpId] },
            );
            const counterpartyId = found.counterparties.items[0]?.id;
            if (!counterpartyId) throw new Error(`Counterparty ${r.counterpartyErpId} not found`);
            try {
                await admin(
                    'mutation($i: PartnerCreateInput!) { createPartner(input: $i) { id } }',
                    {
                        i: {
                            counterpartyId,
                            name: `Seed partner ${r.counterpartyErpId}`,
                            responsibleAdministratorId: me.activeAdministrator.id,
                        },
                    },
                );
            } catch (error) {
                if (!/already belongs to a partner/i.test(String(error))) throw error;
            }
            const customers = await admin(
                'query($e: String!) { customers(options: { take: 1, filter: { emailAddress: { eq: $e } } }) { items { id } } }',
                { e: r.customerEmail },
            );
            const customerId = customers.customers.items[0]?.id;
            if (!customerId) throw new Error(`Customer ${r.customerEmail} not found`);
            await admin(
                'mutation($c: ID!, $e: String!) { assignCustomerToCounterparty(customerId: $c, erpId: $e, role: "buyer") }',
                { c: customerId, e: r.counterpartyErpId },
            );
        }
    },

    // The read-only department has no Admin API input and no ERP stream carries it: a local database step, then the mapping save assigns the branch.
    async employee(records, { admin, sql }) {
        for (const r of records) {
            sql(
                `UPDATE administrator SET "customFieldsDepartmentid" = '${r.departmentErpId}' WHERE "emailAddress" = '${r.email}'`,
            );
            if (r.roleCode) {
                const roles = await admin('{ roles(options: { take: 50 }) { items { id code } } }');
                const role = roles.roles.items.find(x => x.code === r.roleCode);
                if (!role) throw new Error(`employee ${r.email}: role ${r.roleCode} is missing`);
                const admins = await admin(
                    'query($e: String!) { administrators(options: { take: 1, filter: { emailAddress: { eq: $e } } }) { items { id } } }',
                    { e: r.email },
                );
                const id = admins.administrators.items[0]?.id;
                if (id)
                    await admin(
                        'mutation($a: ID!, $r: [ID!]!) { setAdministratorRoles(administratorId: $a, roleIds: $r) { id } }',
                        { a: id, r: [role.id] },
                    );
            }
        }
        await reassignBranches({ admin });
    },

    // Links the ERP user to the administrator with the same e-mail (the link is made by the contact-info stream).
    async erpUser(records, { deliver }) {
        deliver(
            entries(
                'user',
                records.map(r => [r.erpId, { fullName: r.fullName, isActive: true }]),
            ),
            true,
        );
        deliver(
            records
                .filter(r => r.email)
                .map(r => ({
                    stream: 'contact-info',
                    entityId: r.erpId,
                    fields: {
                        rows: [{ type: { name: 'АдресЭлектроннойПочты' }, presentation: r.email }],
                    },
                })),
            true,
        );
    },
};
