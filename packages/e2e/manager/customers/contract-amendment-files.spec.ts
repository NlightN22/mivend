import { test, expect, type Page } from '@playwright/test';

import { AMENDMENT_CONTRACT_ERP_ID } from '../../fixtures/seed-contracts';
import {
    amendContractTerms,
    findSeededContract,
    removeAmendmentFiles,
} from '../../helpers/contracts';

const PNG_HEADER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

const REFUSED_TYPE_MESSAGE = 'This file type is not allowed. Upload a PDF, PNG or JPEG file.';

let contractId = '';

async function openAmendment(page: Page): Promise<ReturnType<Page['locator']>> {
    await page.goto(`/contracts/${contractId}`);
    const files = page.locator('.amendment-files').first();
    await expect(files).toBeVisible({ timeout: 15000 });
    return files;
}

test.describe('contract amendment files @on:manager-general-director', () => {
    test.beforeAll(async () => {
        const contract = await findSeededContract(AMENDMENT_CONTRACT_ERP_ID);
        contractId = contract.id;
        await amendContractTerms(contract, 10 + (Date.now() % 50));
    });

    test.afterAll(async () => {
        await removeAmendmentFiles(contractId, 'e2e-amendment-');
    });

    test('an allowed file is attached, listed with a download link and deleted', async ({
        page,
    }) => {
        const name = `e2e-amendment-${Date.now()}.png`;
        const files = await openAmendment(page);
        await files
            .getByLabel('Choose a file')
            .setInputFiles({ name, mimeType: 'image/png', buffer: PNG_HEADER });

        const link = files.getByRole('link', { name });
        await expect(link).toBeVisible({ timeout: 15000 });
        await expect(link).toHaveAttribute('href', /.+/);

        await files
            .locator('li', { hasText: name })
            .getByRole('button', { name: 'Delete' })
            .click();
        await expect(link).toHaveCount(0);
    });

    test('a file of a refused type is not attached and the refusal is shown', async ({ page }) => {
        const name = `e2e-refused-${Date.now()}.txt`;
        const files = await openAmendment(page);
        const before = await files.getByRole('link').count();
        await files.getByLabel('Choose a file').setInputFiles({
            name,
            mimeType: 'text/plain',
            buffer: Buffer.from('plain text, not a document'),
        });

        await expect(files.getByRole('note')).toHaveText(REFUSED_TYPE_MESSAGE, { timeout: 15000 });
        await expect(files.getByRole('link', { name })).toHaveCount(0);
        await expect(files.getByRole('link')).toHaveCount(before);
    });
});
