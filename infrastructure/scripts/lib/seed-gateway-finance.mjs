// Discounts, grants, retro bonuses and settlements.

const entries = (stream, items) =>
    items.map(([entityId, fields]) => ({ stream, entityId, fields }));
const gap = what => async records =>
    console.warn(`  ! ${records.length} ${what} not seeded: no product path`);

export const financeHandlers = {
    async discountRule(records, { admin }) {
        await admin(
            'mutation($e: [DiscountRuleInput!]!) { bulkUpsertDiscountRules(entries: $e) }',
            {
                e: records.map(r => ({
                    erpId: r.erpId,
                    priceTypeCode: r.priceTypeCode,
                    facetCode: r.facetCode ?? null,
                    facetValueCode: r.facetValueCode ?? null,
                    percent: r.percent,
                    validFrom: r.validFrom,
                    validTo: r.validTo,
                    minWeightKg: r.minWeightKg ?? null,
                    minAmount: r.minAmount != null ? Math.round(r.minAmount * 100) : null,
                })),
            },
        );
    },

    // A grant is requested by an administrator with an ERP id, then settled as the approvals service's result handler settles it:
    // the approval.completed event is fed to that handler, since a local contour has no broker.
    async discountGrant(records, { admin, sql, applyApprovals }) {
        if (records.length === 0) return;
        sql(
            `UPDATE administrator SET "customFieldsErpid" = 'seed-emp-grants' WHERE "emailAddress" = 'superadmin'`,
        );
        try {
            const counterparties = await admin(
                '{ counterparties(options: { take: 500 }) { items { id erpId } } }',
            );
            const idOf = erpId =>
                counterparties.counterparties.items.find(c => c.erpId === erpId)?.id;
            for (const r of records)
                await admin(
                    'mutation($i: DiscountGrantInput!) { requestDiscountGrant(input: $i) { __typename } }',
                    {
                        i: {
                            priceTypeCode: r.priceTypeCode,
                            percent: r.percent,
                            validFrom: r.validFrom ?? new Date().toISOString(),
                            validTo: r.validTo,
                            justification: r.justification,
                            commitmentLevel: 'own',
                            commitmentExceptionReason: 'seed grant',
                            counterpartyIds: (r.counterpartyErpIds ?? []).map(idOf),
                        },
                    },
                );
        } finally {
            sql(
                `UPDATE administrator SET "customFieldsErpid" = NULL WHERE "emailAddress" = 'superadmin'`,
            );
        }
        const decided = records.filter(r => (r.decision ?? 'pending') !== 'pending');
        applyApprovals(
            decided.map(r => ({
                justification: r.justification,
                percent: r.percent,
                outcome: r.decision,
            })),
        );
    },

    // A document without recipients is stored inactive by the exchange, so only then is a noop outcome accepted.
    async counterpartyDiscountRule(records, { deliver }) {
        const recipientsOf = r =>
            r.counterpartyErpIds ?? (r.counterpartyErpId ? [r.counterpartyErpId] : []);
        deliver(
            entries(
                'discount-setup',
                records.map(r => [
                    r.erpId,
                    {
                        documentNumber: r.documentNumber ?? '',
                        percent: r.percent,
                        effectiveFrom: r.validFrom,
                        ...(r.validTo ? { effectiveTo: r.validTo } : {}),
                        isActive: true,
                        productMode: 'list',
                        ...(r.productErpId
                            ? { productIds: [r.productErpId] }
                            : { allProducts: true }),
                        condition: r.condition ?? '',
                        ...(r.conditionValue != null ? { conditionNumber: r.conditionValue } : {}),
                        recipients: recipientsOf(r).map(counterpartyId => ({ counterpartyId })),
                        ...(r.inactiveReason ? { pseudo: true } : {}),
                    },
                ]),
            ),
            records.some(r => recipientsOf(r).length === 0 || r.inactiveReason),
        );
    },

    async retroBonusSetup(records, { deliver }) {
        deliver(
            entries(
                'retro-bonus-setup',
                records.map(r => [
                    r.erpId,
                    {
                        documentNumber: r.documentNumber,
                        percent: r.percent,
                        effectiveFrom:
                            r.validFrom ?? new Date(Date.now() - 86_400_000).toISOString(),
                        isActive: true,
                        counterpartyMode: 'list',
                        productMode: 'list',
                        counterpartyIds: r.counterpartyErpId ? [r.counterpartyErpId] : [],
                        productIds: r.productErpIds ?? [],
                        accrualKind: r.accrualKind ?? '',
                    },
                ]),
            ),
        );
    },

    async settlementDocumentType(records, { deliver }) {
        deliver(
            entries(
                'settlement-document-type',
                records.map(r => [
                    r.documentType,
                    {
                        documentTypeLabel: r.label,
                        category: r.category,
                        customerVisible: r.customerVisible ?? false,
                        sortOrder: r.sortOrder ?? 0,
                    },
                ]),
            ),
        );
    },

    async settlementDocument(records, { deliver }) {
        deliver(
            entries(
                'settlement-document',
                records.map(r => [
                    r.erpId,
                    {
                        documentType: r.documentType,
                        documentTypeLabel: r.documentTypeLabel,
                        number: r.number,
                        date: r.date,
                        entries: r.entries.map(e => ({
                            organizationId: e.organizationErpId,
                            counterpartyId: e.counterpartyErpId,
                            contractId: e.contractErpId,
                            currency: e.currency,
                            amount: e.amount,
                            ...(e.dueDate ? { dueDate: e.dueDate } : {}),
                        })),
                    },
                ]),
            ),
        );
    },

    async settlementBalance(records, { deliver }) {
        deliver(
            entries(
                'settlement-balance',
                records.map(r => [
                    r.key ?? r.erpId,
                    {
                        organizationId: r.organizationErpId,
                        counterpartyId: r.counterpartyErpId,
                        contractId: r.contractErpId,
                        currency: r.currency,
                        openingDate: r.openingDate,
                        openingBalance: r.openingBalance,
                        closingBalance: r.closingBalance,
                    },
                ]),
            ),
        );
    },

    approvedReservationTerm: async () => undefined,
    // A return is an ERP sales document; the other legacy document kinds have no product path.
    async document(records, { deliver }) {
        const returns = records.filter(r => r.type === 'return');
        if (records.length > returns.length)
            console.warn(
                `  ! ${records.length - returns.length} legacy ERP documents not seeded: no product path`,
            );
        if (returns.length === 0) return;
        deliver([
            {
                stream: 'currency',
                entityId: 'seed-currency-rub',
                fields: { name: 'RUB', code: '643', isActive: true },
            },
        ]);
        deliver(
            entries(
                'customer-goods-return',
                returns.map(r => [
                    r.erpId,
                    {
                        number: r.number,
                        date: r.issueDate,
                        isPosted: true,
                        counterpartyId: r.counterpartyErpId,
                        currencyId: 'seed-currency-rub',
                        totalAmount: r.amount,
                    },
                ]),
            ),
        );
    },
    return: gap('returns given as their own record type'),
    reconciliation: gap('reconciliation documents'),
    primary: gap('primary documents'),
    dispute: gap('disputes'),
    chargeback: gap('chargebacks'),
};
