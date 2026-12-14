import { expect, type Page } from '@playwright/test';

// The counterparty list is a registry of the general director only; other roles reach a card by its address.
export async function openCounterpartyCard(page: Page, shortName: string): Promise<void> {
    const res = await page.request.post('/admin-api', {
        data: {
            query: `query($n: String!) {
                counterparties(options: { take: 100, filter: { shortName: { contains: $n } } }) {
                    items { id shortName }
                }
            }`,
            variables: { n: shortName },
        },
    });
    const json = (await res.json()) as {
        data: { counterparties: { items: { id: string; shortName: string }[] } };
    };
    const items = json.data.counterparties.items;
    const found = items.find(c => c.shortName === shortName) ?? items[0];
    if (!found) throw new Error(`Counterparty ${shortName} is not visible to this role`);
    await page.goto(`/customers/${found.id}`);
    await expect(page).toHaveURL(/\/(customers|counterparties)\/\d+/);
}
