// A portal login needs its counterparty to have a partner, and partners cannot be imported:
// bindings go in a second batch, after one partner per counterparty is made through the Admin API.

const BINDING = 'customerCounterparty';

async function session(baseUrl, user, password) {
    const res = await fetch(`${baseUrl}/admin-api`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            query: 'mutation($u: String!, $p: String!) { login(username: $u, password: $p) { __typename } }',
            variables: { u: user, p: password },
        }),
    });
    const cookie = (res.headers.get('set-cookie') ?? '')
        .split(',')
        .map(c => c.split(';')[0].trim())
        .join('; ');
    return async (query, variables) => {
        const r = await fetch(`${baseUrl}/admin-api`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Cookie: cookie },
            body: JSON.stringify({ query, variables }),
        });
        const json = await r.json();
        if (json.errors) throw new Error(json.errors[0].message);
        return json.data;
    };
}

async function ensurePartners(call, erpIds) {
    const me = await call('{ activeAdministrator { id } }');
    for (const erpId of new Set(erpIds)) {
        const found = await call(
            'query($ids: [String!]) { counterparties(options: { take: 1, erpIds: $ids }) { items { id } } }',
            { ids: [erpId] },
        );
        const id = found.counterparties.items[0]?.id;
        if (!id) throw new Error(`Counterparty ${erpId} not found`);
        try {
            await call('mutation($i: PartnerCreateInput!) { createPartner(input: $i) { id } }', {
                i: {
                    counterpartyId: id,
                    name: `Seed partner ${erpId}`,
                    responsibleAdministratorId: me.activeAdministrator.id,
                },
            });
        } catch (error) {
            if (!/already belongs to a partner/i.test(String(error))) throw error;
        }
    }
}

export function withPortalPartners(postBatch, baseUrl, user, password) {
    return async (exchangeId, records) => {
        const bindings = records.filter(r => r.type === BINDING);
        if (bindings.length === 0) return postBatch(exchangeId, records);
        const first = await postBatch(
            exchangeId,
            records.filter(r => r.type !== BINDING),
        );
        await ensurePartners(
            await session(baseUrl, user, password),
            bindings.map(r => r.data.counterpartyErpId),
        );
        const second = await postBatch(`${exchangeId}-bind`, bindings);
        return {
            ...second,
            processed: (first.processed ?? 0) + (second.processed ?? 0),
            failed: (first.failed ?? 0) + (second.failed ?? 0),
            errors: [...(first.errors ?? []), ...(second.errors ?? [])],
        };
    };
}
