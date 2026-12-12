// Seed script via ERP import REST API. Run: node infrastructure/scripts/seed-erp.mjs
// Requires the server running on localhost:3000 and ERP_IMPORT_TOKEN env variable.

import { execSync } from 'child_process';
import { tierShowcaseRules } from './seed-tier-showcase.mjs';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { seedBalanceDemo } from './seed-balance-demo.mjs';
import { seedStatementKinds } from './seed-statement-kinds.mjs';
import { withPortalPartners } from './seed-portal-partners.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const BASE_URL = `http://localhost:${process.env.PORT ?? '3000'}`;
const TOKEN = process.env.ERP_IMPORT_TOKEN ?? 'dev-import-token-change-me-0000';
const ADMIN_USER = process.env.ADMIN_USER ?? 'superadmin';
const ADMIN_PASS = process.env.ADMIN_PASS ?? 'superadmin';

async function adminGraphql(query, variables, authToken) {
    const res = await fetch(`${BASE_URL}/admin-api`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({ query, variables }),
    });
    const json = await res.json();
    if (json.errors) throw new Error(json.errors[0].message);
    return json.data;
}

async function getAdminToken() {
    const data = await adminGraphql(
        `
        mutation Login($u: String!, $p: String!) {
            login(username: $u, password: $p) {
                ... on CurrentUser { id }
                ... on InvalidCredentialsError { message }
            }
        }
    `,
        { u: ADMIN_USER, p: ADMIN_PASS },
    );
    if (data.login.message) throw new Error(`Admin login failed: ${data.login.message}`);
    // token is returned via Set-Cookie, re-use session via cookie jar workaround:
    // instead use vendure's token-based auth
    return null; // handled via login mutation which sets cookie
}

// Vendure Admin API uses cookie-based session; we need to capture and forward the session cookie.
async function adminGraphqlWithSession(query, variables, cookie) {
    const res = await fetch(`${BASE_URL}/admin-api`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            ...(cookie ? { Cookie: cookie } : {}),
        },
        body: JSON.stringify({ query, variables }),
    });
    // Vendure sets two cookies: "session=..." and "session.sig=..." — need both
    const rawSetCookie = res.headers.get('set-cookie');
    const sessionCookie = rawSetCookie
        ? rawSetCookie
              .split(',')
              .map(c => c.split(';')[0].trim())
              .join('; ')
        : cookie;
    const json = await res.json();
    if (json.errors) throw new Error(json.errors[0].message);
    return { data: json.data, cookie: sessionCookie ?? cookie };
}

async function ensureTaxSetup() {
    // Login to Admin API
    let session = await adminGraphqlWithSession(`
        mutation { login(username: "${ADMIN_USER}", password: "${ADMIN_PASS}") {
            ... on CurrentUser { id }
            ... on InvalidCredentialsError { message }
        }}
    `);
    if (session.data.login.message)
        throw new Error(`Admin login failed: ${session.data.login.message}`);
    const cookie = session.cookie;

    // Country is Vendure system config, same carve-out as tax zone/shipping/payment methods
    // below — cannot go through erp-import. Checked independently of the tax-zone gate right
    // below (not nested inside it) because a fresh instance can genuinely have zero Country
    // rows even when tax zones were already configured on an earlier run (found live
    // 2026-07-15 on a fresh `make dev-branch` instance: setOrderShippingAddress failed with
    // error.country-code-not-valid). Vendure's own default seed data normally provides these;
    // this project's instances are bootstrapped without it, so they must be seeded explicitly.
    const countriesRes = await adminGraphqlWithSession(
        `{ countries { items { id code } } }`,
        undefined,
        cookie,
    );
    if (countriesRes.data.countries.items.length === 0) {
        await adminGraphqlWithSession(
            `
            mutation {
                createCountry(input: {
                    code: "RU"
                    enabled: true
                    translations: [{ languageCode: en, name: "Russia" }]
                }) { id }
            }
        `,
            undefined,
            cookie,
        );
        console.log('  Created country RU.');
    }

    // Check if default channel already has a tax zone assigned
    const channelCheckRes = await adminGraphqlWithSession(
        `{ channels { items { id defaultTaxZone { id } } } }`,
        undefined,
        cookie,
    );
    const defaultChannel = channelCheckRes.data.channels.items[0];
    if (defaultChannel?.defaultTaxZone?.id) {
        console.log('  Tax zones already configured, skipping.');
        return;
    }

    // Get or create default tax zone
    const zonesRes = await adminGraphqlWithSession(
        `{ zones { items { id name } } }`,
        undefined,
        cookie,
    );
    let zoneId = zonesRes.data.zones.items[0]?.id;
    if (!zoneId) {
        const zoneRes = await adminGraphqlWithSession(
            `mutation { createZone(input: { name: "Default Tax Zone", memberIds: [] }) { id } }`,
            undefined,
            cookie,
        );
        zoneId = zoneRes.data.createZone.id;
    }

    // Get or create tax category
    const catRes = await adminGraphqlWithSession(
        `{ taxCategories { items { id } } }`,
        undefined,
        cookie,
    );
    let taxCategoryId = catRes.data.taxCategories.items[0]?.id;
    if (!taxCategoryId) {
        const newCat = await adminGraphqlWithSession(
            `mutation { createTaxCategory(input: { name: "Standard", isDefault: true }) { id } }`,
            undefined,
            cookie,
        );
        taxCategoryId = newCat.data.createTaxCategory.id;
    }

    // Default VAT rate: contract payment proformas print it (#260); prices stay tax-inclusive.
    await adminGraphqlWithSession(
        `
        mutation($zoneId: ID!, $catId: ID!) {
            createTaxRate(input: {
                name: "Standard 22%"
                enabled: true
                value: 22
                categoryId: $catId
                zoneId: $zoneId
            }) { id }
        }
    `,
        { zoneId, catId: taxCategoryId },
        cookie,
    );

    // Assign tax zone to the default channel. pricesIncludeTax itself is no longer set here —
    // ErpIntegrationPlugin's bootstrap now enforces it idempotently on every central instance
    // (issue #141), since it's a property of the integration (ERP sends gross prices), not a
    // manual seed step.
    const channelRes = await adminGraphqlWithSession(
        `{ channels { items { id } } }`,
        undefined,
        cookie,
    );
    const channelId = channelRes.data.channels.items[0]?.id;
    if (channelId) {
        await adminGraphqlWithSession(
            `
            mutation($id: ID!, $zoneId: ID!) {
                updateChannel(input: { id: $id, defaultTaxZoneId: $zoneId }) {
                    ... on Channel { id }
                }
            }
        `,
            { id: channelId, zoneId },
            cookie,
        );
    }

    console.log('  Created default tax zone and 22% tax rate.');
}

// Demo administrators for the org-structure import below. The manager-portal roles are
// self-provisioned by RoleProvisioningService at server boot (issue #134) — no manual seed step
// needed — but this still looks the role up by code and skips with a warning rather than failing
// the whole seed run, in case a role name here ever drifts from
// packages/plugins/access-control/src/default-roles.ts.
async function ensureOrgStructureAdmins() {
    let session = await adminGraphqlWithSession(`
        mutation { login(username: "${ADMIN_USER}", password: "${ADMIN_PASS}") {
            ... on CurrentUser { id }
            ... on InvalidCredentialsError { message }
        }}
    `);
    if (session.data.login.message)
        throw new Error(`Admin login failed: ${session.data.login.message}`);
    const cookie = session.cookie;

    const rolesRes = await adminGraphqlWithSession(
        `{ roles(options: { take: 20 }) { items { id code } } }`,
        undefined,
        cookie,
    );
    const roleIdByCode = Object.fromEntries(rolesRes.data.roles.items.map(r => [r.code, r.id]));

    const adminsRes = await adminGraphqlWithSession(
        `{ administrators(options: { take: 50 }) { items { emailAddress } } }`,
        undefined,
        cookie,
    );
    const existingEmails = new Set(adminsRes.data.administrators.items.map(a => a.emailAddress));

    const demoAdmins = [
        {
            email: 'ivan.operator@mivend.dev',
            firstName: 'Ivan',
            lastName: 'Operator',
            roleCode: 'operator',
        },
        {
            email: 'petr.manager@mivend.dev',
            firstName: 'Petr',
            lastName: 'Manager',
            roleCode: 'manager',
        },
        {
            email: 'olga.depthead@mivend.dev',
            firstName: 'Olga',
            lastName: 'DeptHead',
            roleCode: 'department-head',
        },
        // Company-wide scope + ReadCounterpartyCredit — the only seeded role that can see every
        // counterparty's credit numbers (department-head/operator/manager cannot, see
        // default-roles.ts). Needed to exercise credit-visible UI (e.g. manager portal
        // Customers page risk meter) against real data.
        {
            email: 'nikolai.director@mivend.dev',
            firstName: 'Nikolai',
            lastName: 'Director',
            roleCode: 'general-director',
        },
        // Staff accounts only: exercises Settings > Users (activation, role assignment).
        {
            email: 'anna.portaladmin@mivend.dev',
            firstName: 'Anna',
            lastName: 'PortalAdmin',
            roleCode: 'portal-admin',
        },
        {
            email: 'svetlana.security@mivend.dev',
            firstName: 'Svetlana',
            lastName: 'Security',
            roleCode: 'security-officer',
        },
    ];

    let created = 0;
    for (const admin of demoAdmins) {
        if (existingEmails.has(admin.email)) continue;
        const roleId = roleIdByCode[admin.roleCode];
        if (!roleId) {
            console.warn(
                `  Role "${admin.roleCode}" not found — check default-roles.ts / restart the server to provision it. Skipping ${admin.email}.`,
            );
            continue;
        }
        await adminGraphqlWithSession(
            `
            mutation($input: CreateAdministratorInput!) { createAdministrator(input: $input) { id } }
        `,
            {
                input: {
                    firstName: admin.firstName,
                    lastName: admin.lastName,
                    emailAddress: admin.email,
                    password: 'Password123!',
                    roleIds: [roleId],
                },
            },
            cookie,
        );
        created++;
    }
    if (created > 0) {
        console.log(`  Created ${created} demo org-structure administrator(s).`);
    } else {
        console.log(
            '  Demo org-structure administrators already exist (or roles missing), skipping.',
        );
    }
}

function loadFixture(name) {
    return JSON.parse(readFileSync(join(__dirname, `../fixtures/${name}.json`), 'utf8'));
}

async function rawPostBatch(exchangeId, records) {
    const res = await fetch(`${BASE_URL}/erp/import/batch`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${TOKEN}`,
        },
        body: JSON.stringify({ exchangeId, records }),
    });
    if (!res.ok) {
        const text = await res.text();
        throw new Error(`HTTP ${res.status}: ${text}`);
    }
    return res.json();
}

const postBatch = withPortalPartners(rawPostBatch, BASE_URL, ADMIN_USER, ADMIN_PASS);

// Resolves erpId -> platform auto-increment id for OrganizationRequisites, so product records
// can carry a real organizationId. No real ERP export for this exists yet (see docs/payments.md
// "Organizations") — organizationRequisites are seeded directly below and looked up here.
async function resolveOrganizationIds() {
    let session = await adminGraphqlWithSession(`
        mutation { login(username: "${ADMIN_USER}", password: "${ADMIN_PASS}") {
            ... on CurrentUser { id }
            ... on InvalidCredentialsError { message }
        }}
    `);
    if (session.data.login.message)
        throw new Error(`Admin login failed: ${session.data.login.message}`);
    const res = await adminGraphqlWithSession(
        `{ organizationRequisites { id erpId legalName } }`,
        undefined,
        session.cookie,
    );
    const byErpId = {};
    for (const org of res.data.organizationRequisites) {
        byErpId[org.erpId] = Number(org.id);
    }
    return byErpId;
}

// Explicitly turns on the admin-controlled organizationSplitEnabled toggle (default is already
// true, but seeding it explicitly documents intent and survives a future default change) — see
// docs/payments.md "Organizations". Must run before product seeding: ProductHandler rejects any
// product record without organizationId while this is on.
async function ensureOrganizationSplitEnabled() {
    let session = await adminGraphqlWithSession(`
        mutation { login(username: "${ADMIN_USER}", password: "${ADMIN_PASS}") {
            ... on CurrentUser { id }
            ... on InvalidCredentialsError { message }
        }}
    `);
    if (session.data.login.message)
        throw new Error(`Admin login failed: ${session.data.login.message}`);
    await adminGraphqlWithSession(
        `
        mutation {
            updateGlobalSettings(input: { customFields: { organizationSplitEnabled: true } }) {
                ... on GlobalSettings { id }
                ... on ErrorResult { message }
            }
        }
    `,
        undefined,
        session.cookie,
    );
}

// Issue #70: BranchSettings.defaultPriceTypeId (issue #66) is what PriceResolutionService falls
// back to for any request with no resolvable customer price (guest, no CustomerPriceType, or no
// PriceEntry for their price type) — must be seeded so the fallback path is actually testable in
// local dev, not just theoretically wired. Must run after the counterparty/assignment batches
// above: the RETAIL PriceType row only exists once CustomerPricingService.assignCustomerPriceTypeByCode
// has processed a counterparty carrying priceType: "RETAIL" (see docs/pricing.md's "How a
// customer gets a price type" — there is no standalone erp-import record type for PriceType
// itself). defaultWarehouseId has no seeded real Warehouse to point at yet (Warehouse rows are
// Kafka-fed only, see erp-integration's WarehouseStreamHandler — out of #70's scope to seed) —
// BranchSettings.defaultWarehouseId is a raw, non-FK column (see branch-settings.entity.ts), so
// a placeholder id is safe here and doesn't affect price resolution at all.
async function ensureBranchSettingsSeeded() {
    let session = await adminGraphqlWithSession(`
        mutation { login(username: "${ADMIN_USER}", password: "${ADMIN_PASS}") {
            ... on CurrentUser { id }
            ... on InvalidCredentialsError { message }
        }}
    `);
    if (session.data.login.message)
        throw new Error(`Admin login failed: ${session.data.login.message}`);
    const cookie = session.cookie;

    const priceTypesRes = await adminGraphqlWithSession(
        `{ priceTypes { id code } }`,
        undefined,
        cookie,
    );
    const retail = priceTypesRes.data.priceTypes.find(pt => pt.code === 'RETAIL');
    if (!retail) {
        console.warn('  ! RETAIL PriceType not found yet — skipping BranchSettings seed');
        return;
    }

    // Keyed by the Branch row id, which administrators' branchId points at; defaultWarehouseId is
    // a raw placeholder, the real warehouses come from the warehouse batch.
    const branchesRes = await adminGraphqlWithSession(`{ branches { id } }`, undefined, cookie);
    const branchIds = branchesRes.data.branches.map(b => b.id);
    for (const branchId of branchIds) {
        await adminGraphqlWithSession(
            `mutation SetBranchSettings($branchId: String!, $defaultPriceTypeId: String!, $defaultWarehouseId: String!) {
                setBranchSettings(
                    branchId: $branchId
                    defaultPriceTypeId: $defaultPriceTypeId
                    defaultWarehouseId: $defaultWarehouseId
                ) { id branchId defaultPriceTypeId defaultWarehouseId }
            }`,
            {
                branchId,
                defaultPriceTypeId: retail.id,
                defaultWarehouseId: `seed-placeholder-warehouse-${branchId}`,
            },
            cookie,
        );
        console.log(`  → BranchSettings for ${branchId}: defaultPriceTypeId=RETAIL (${retail.id})`);
    }
}

const PSQL = `docker exec -i docker-postgres-central-1 psql -U postgres -d ${process.env.SEED_DB_NAME ?? 'mivend_central'} -v ON_ERROR_STOP=1`;

// Unlinked ERP users: managers of the seeded counterparties, ten of them put the manager filter
// past the type-to-search threshold (#377). The Administrator erpId is read-only.
function seedDemoErpUsers() {
    const rows = Array.from(
        { length: 10 },
        (_, i) =>
            `('seed-erp-user-${i + 1}', 'Seed Manager${i + 1}', 'seed.manager${i + 1}@mivend.dev', now(), now())`,
    );
    const sql = `INSERT INTO erp_user ("erpId", "fullName", email, "firstSeenAt", "lastSeenAt")
        VALUES ${rows.join(',')} ON CONFLICT ("erpId") DO NOTHING;`;
    execSync(PSQL, { input: sql, stdio: ['pipe', 'inherit', 'inherit'] });
}

// The manager filter lists only managers some counterparty has (540f0606b); the import carries no manager.
function seedDemoCounterpartyManagers() {
    const sql = `UPDATE counterparty SET "managerErpId" = 'seed-erp-user-' || substring("erpId" from 5)::int
        WHERE "erpId" ~ '^cnt-0(0[1-9]|10)$' AND COALESCE("managerErpId", '') = '';`;
    execSync(PSQL, { input: sql, stdio: ['pipe', 'inherit', 'inherit'] });
}

// Must exist before the price batch, or the purchase entries are rejected (#235).
function seedPurchasePriceType() {
    const purchaseSql = `INSERT INTO price_type (code, name, "isActive", visibility, "isPurchase", "ceilingMultiplier")
        VALUES ('PURCHASE', 'Purchase', true, 'confidential', true, 1.1)
        ON CONFLICT (code) DO UPDATE SET "isPurchase" = true, "ceilingMultiplier" = 1.1;`;
    execSync(PSQL, { input: purchaseSql, stdio: ['pipe', 'inherit', 'inherit'] });
}

// The erp-import priceType record carries no externalId; only the ERP stream sets it, so contract/validator specs need this row.
function seedErpIdPriceType() {
    const sql = `INSERT INTO price_type (code, name, "isActive", visibility, "isPurchase", "externalId")
        VALUES ('E2E-ERP-ID', 'E2E ERP id type', true, 'customer', false, 'e2e-price-type-erp-001')
        ON CONFLICT (code) DO UPDATE SET "externalId" = 'e2e-price-type-erp-001';`;
    execSync(PSQL, { input: sql, stdio: ['pipe', 'inherit', 'inherit'] });
}

// Synthetic local classification (#235); a real contour applies price-type-visibility.sql to its own codes.
function seedPriceTypeVisibility() {
    const visibilitySql = readFileSync(join(__dirname, 'price-type-visibility.sql'), 'utf8');
    execSync(`${PSQL} -v customer_codes=RETAIL,WHOLESALE,SPECIAL`, {
        input: visibilitySql,
        stdio: ['pipe', 'inherit', 'inherit'],
    });
    console.log('  → price type visibility and branch allow-lists seeded');
}

async function main() {
    const categories = loadFixture('categories');
    const products = loadFixture('products');
    const crossReferences = loadFixture('cross-references');
    const externalIdBySku = new Map(products.map(p => [p.sku, p.externalId]));
    const prices = loadFixture('prices').map(({ sku, ...rest }) => ({
        productExternalId: externalIdBySku.get(sku),
        ...rest,
    }));
    const stock = loadFixture('stock');
    // Fixed, not Date.now(): exchangeId must stay stable across reruns so erp-import's
    // dedup-by-exchangeId (ImportRunService.findByExchangeId) makes reseeding a no-op
    // instead of piling up a new erp_import_run row every time. Bump to 'v2' etc. only
    // when fixture data actually changes and must be reapplied.
    // v4 (#70): RETAIL/SPECIAL PriceType fixture data (cnt-002/cnt-003's priceType, RETAIL/
    // SPECIAL PriceEntry rows) — bumping this was required to actually re-run against a DB
    // already seeded at v3, since the exchangeId dedup above made a bare `make seed` at v3 a
    // silent no-op (real incident: v3 data reseeded 0 new PriceType rows until this bump).
    // v5 (2026-09-05, user request): added branch-east to the `branches` fixture.
    // v6 (#117): employees now carry positionErpId, with a new `positions` fixture.
    // v7 (#59): category icons (iconFile) in the categories fixture.
    // v8 (#59): level-3 oil categories now hold products.
    // v9: warehouse record binding the default stock location to branch-central.
    // v11: contract records — the scheduled credit-limit job derives limit/days from contracts.
    // v12: the checkout buyers' contracts carry a seeded organization, so the contract guard passes.
    // v13 (#231): manufacturer records; products reference one via manufacturerCode.
    const run = 'v16';

    // Tax zone is Vendure system config — cannot go through erp-import plugin
    console.log('Ensuring tax zone...');
    await ensureTaxSetup();

    // ShippingMethod ("pickup") and PaymentMethods (offline-terms, online-stub,
    // cash) are no longer seeded here — each idempotently self-provisions at
    // server boot from its own owning plugin (plugin-pickup-shipping, plugin-acquiring,
    // plugin-online-payment).

    // Administrator accounts are Vendure system config, same carve-out as tax
    // zones/shipping/payment methods above — cannot go through erp-import.
    console.log('Ensuring demo org-structure administrators...');
    await ensureOrgStructureAdmins();

    console.log('Ensuring organization split is enabled...');
    await ensureOrganizationSplitEnabled();

    console.log(`Sending ${categories.length} categories...`);
    const categoryResult = await postBatch(
        `seed-categories-${run}`,
        categories.map(data => ({ type: 'category', data })),
    );
    console.log(
        `  → status=${categoryResult.status} processed=${categoryResult.processed} failed=${categoryResult.failed}`,
    );
    if (categoryResult.errors?.length > 0) {
        for (const e of categoryResult.errors) console.warn(`    [${e.index}] ${e.message}`);
    }

    // Seeded before products so their platform ids can be assigned to
    // ProductVariant.customFields.organizationId below — no real ERP export for this exists yet
    // (see docs/payments.md "Organizations"; 3 synthetic organizations unblock building/testing
    // the real order-split flow without waiting for it).
    const organizationRequisites = [
        {
            erpId: 'org-001',
            legalName: 'Mivend Demo Trading Co.',
            inn: '000000000000',
            kpp: '000000000',
            ogrn: '0000000000000',
            legalAddress: '1 Demo Avenue, Sample City',
            bankName: 'Demo Bank',
            bankAccount: '00000000000000000000',
            bankBik: '000000000',
            correspondentAccount: '00000000000000000000',
            signatoryName: 'A. Sample',
            signatoryTitle: 'General Director',
        },
        {
            erpId: 'org-002',
            legalName: 'Mivend North Trading Co.',
            inn: '000000000001',
            kpp: '000000001',
            ogrn: '0000000000001',
            legalAddress: '2 Demo Avenue, Sample City',
            bankName: 'Demo Bank',
            bankAccount: '00000000000000000001',
            bankBik: '000000000',
            correspondentAccount: '00000000000000000000',
            signatoryName: 'B. Sample',
            signatoryTitle: 'General Director',
        },
        {
            erpId: 'org-003',
            legalName: 'Mivend South Trading Co.',
            inn: '000000000002',
            kpp: '000000002',
            ogrn: '0000000000002',
            legalAddress: '3 Demo Avenue, Sample City',
            bankName: 'Demo Bank',
            bankAccount: '00000000000000000002',
            bankBik: '000000000',
            correspondentAccount: '00000000000000000000',
            signatoryName: 'C. Sample',
            signatoryTitle: 'General Director',
        },
    ];
    console.log(`Sending ${organizationRequisites.length} organization requisites...`);
    const requisitesResult = await postBatch(
        `seed-requisites-${run}`,
        organizationRequisites.map(data => ({ type: 'organizationRequisites', data })),
    );
    console.log(
        `  → status=${requisitesResult.status} processed=${requisitesResult.processed} failed=${requisitesResult.failed}`,
    );
    if (requisitesResult.errors?.length > 0) {
        for (const e of requisitesResult.errors) console.warn(`    [${e.index}] ${e.message}`);
    }

    console.log('Resolving organization ids...');
    const organizationIdByErpId = await resolveOrganizationIds();
    const organizationErpIds = organizationRequisites.map(org => org.erpId);
    // Round-robin across the 3 seeded organizations so the seeded catalog actually exercises a
    // multi-organization split, instead of every product landing on the same one.
    const manufacturers = [
        { code: 'manufacturer-a', name: 'Manufacturer A' },
        { code: 'manufacturer-b', name: 'Manufacturer B' },
    ];
    console.log(`Sending ${manufacturers.length} manufacturers...`);
    const manufacturerResult = await postBatch(
        `seed-manufacturers-${run}`,
        manufacturers.map(data => ({ type: 'manufacturer', data })),
    );
    console.log(
        `  → status=${manufacturerResult.status} processed=${manufacturerResult.processed} failed=${manufacturerResult.failed}`,
    );

    const productsWithOrganization = products.map((product, index) => ({
        ...product,
        manufacturerCode: manufacturers[index % manufacturers.length].code,
        organizationId:
            organizationIdByErpId[organizationErpIds[index % organizationErpIds.length]],
    }));

    console.log(`Sending ${productsWithOrganization.length} products...`);
    const productResult = await postBatch(
        `seed-products-${run}`,
        productsWithOrganization.map(data => ({ type: 'product', data })),
    );
    console.log(
        `  → status=${productResult.status} processed=${productResult.processed} failed=${productResult.failed}`,
    );
    if (productResult.errors?.length > 0) {
        for (const e of productResult.errors) console.warn(`    [${e.index}] ${e.message}`);
    }

    console.log(`Sending ${crossReferences.length} cross-reference records...`);
    const xrefResult = await postBatch(
        `seed-xref-${run}`,
        crossReferences.map(data => ({ type: 'crossReference', data })),
    );
    console.log(
        `  → status=${xrefResult.status} processed=${xrefResult.processed} failed=${xrefResult.failed}`,
    );
    if (xrefResult.errors?.length > 0) {
        for (const e of xrefResult.errors) console.warn(`    [${e.index}] ${e.message}`);
    }

    // Issue #70: RETAIL/SPECIAL need their own PriceEntry rows too, or PriceResolutionService's
    // getForVariant() returns null for every variant under those price types (no base price to
    // ever resolve, fallback or not) — derived from the same WHOLESALE fixture rather than a
    // second hand-maintained price list. RETAIL is a markup (public/no-negotiated-discount
    // tier); SPECIAL is a deeper negotiated discount than WHOLESALE, per docs/pricing.md's
    // "named price tier" model — both are business-plausible, not load-bearing beyond that.
    const wholesalePrices = prices.filter(p => p.priceTypeCode === 'WHOLESALE');
    const retailPrices = wholesalePrices.map(p => ({
        productExternalId: p.productExternalId,
        priceTypeCode: 'RETAIL',
        price: Math.round(p.price * 1.2 * 100) / 100,
    }));
    const specialPrices = wholesalePrices.map(p => ({
        productExternalId: p.productExternalId,
        priceTypeCode: 'SPECIAL',
        price: Math.round(p.price * 0.9 * 100) / 100,
    }));
    seedPurchasePriceType();
    seedErpIdPriceType();
    seedDemoErpUsers();
    const priceTypeResult = await postBatch(
        `seed-price-types-${run}`,
        ['WHOLESALE', 'RETAIL', 'SPECIAL'].map(code => ({
            type: 'priceType',
            data: { code, name: code, visibility: 'customer' },
        })),
    );
    console.log(
        `  → price types status=${priceTypeResult.status} failed=${priceTypeResult.failed}`,
    );
    const allPrices = [...prices, ...retailPrices, ...specialPrices];
    console.log(`Sending ${allPrices.length} prices...`);
    const priceResult = await postBatch(
        `seed-prices-${run}`,
        allPrices.map(data => ({ type: 'price', data })),
    );
    console.log(
        `  → status=${priceResult.status} processed=${priceResult.processed} failed=${priceResult.failed}`,
    );

    console.log(`Sending ${stock.length} stock records...`);
    const stockResult = await postBatch(
        `seed-stock-${run}`,
        stock.map(data => ({ type: 'stock', data })),
    );
    console.log(
        `  → status=${stockResult.status} processed=${stockResult.processed} failed=${stockResult.failed}`,
    );

    const discountValidFrom = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const discountValidTo = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const discountRules = [
        {
            erpId: 'discount-lukoil-wholesale',
            priceTypeCode: 'WHOLESALE',
            facetCode: 'brand',
            facetValueCode: 'lukoil',
            percent: 10,
            validFrom: discountValidFrom,
            validTo: discountValidTo,
            minWeightKg: null,
        },
        // Volume ladder for the same brand/price type — mutually exclusive with the
        // flat rule above; the highest reached tier wins (see docs/pricing.md).
        {
            erpId: 'discount-lukoil-wholesale-volume-500',
            priceTypeCode: 'WHOLESALE',
            facetCode: 'brand',
            facetValueCode: 'lukoil',
            percent: 15,
            validFrom: discountValidFrom,
            validTo: discountValidTo,
            minWeightKg: 500,
        },
        {
            erpId: 'discount-lukoil-wholesale-volume-800',
            priceTypeCode: 'WHOLESALE',
            facetCode: 'brand',
            facetValueCode: 'lukoil',
            percent: 18,
            validFrom: discountValidFrom,
            validTo: discountValidTo,
            minWeightKg: 800,
        },
        {
            erpId: 'discount-lukoil-wholesale-volume-1000',
            priceTypeCode: 'WHOLESALE',
            facetCode: 'brand',
            facetValueCode: 'lukoil',
            percent: 20,
            validFrom: discountValidFrom,
            validTo: discountValidTo,
            minWeightKg: 1000,
        },
        // Spend-based tier example (mutually exclusive metric from the weight ladder
        // above, same "highest percent wins" rule — see docs/pricing.md).
        {
            erpId: 'discount-castrol-wholesale-spend-20000',
            priceTypeCode: 'WHOLESALE',
            facetCode: 'brand',
            facetValueCode: 'castrol',
            percent: 15,
            validFrom: discountValidFrom,
            validTo: discountValidTo,
            minAmount: 20000,
        },
        {
            erpId: 'discount-mann-wholesale',
            priceTypeCode: 'WHOLESALE',
            facetCode: 'brand',
            facetValueCode: 'mann',
            percent: 8,
            validFrom: discountValidFrom,
            validTo: discountValidTo,
            minWeightKg: null,
        },
        {
            erpId: 'discount-brembo-wholesale',
            priceTypeCode: 'WHOLESALE',
            facetCode: 'brand',
            facetValueCode: 'brembo',
            percent: 12,
            validFrom: discountValidFrom,
            validTo: discountValidTo,
            minWeightKg: null,
        },
        {
            erpId: 'discount-brembo-wholesale-volume-300',
            priceTypeCode: 'WHOLESALE',
            facetCode: 'brand',
            facetValueCode: 'brembo',
            percent: 16,
            validFrom: discountValidFrom,
            validTo: discountValidTo,
            minWeightKg: 300,
        },
        {
            erpId: 'discount-ngk-wholesale',
            priceTypeCode: 'WHOLESALE',
            facetCode: 'brand',
            facetValueCode: 'ngk',
            percent: 6,
            validFrom: discountValidFrom,
            validTo: discountValidTo,
            minWeightKg: null,
        },
        {
            erpId: 'discount-bosch-wholesale',
            priceTypeCode: 'WHOLESALE',
            facetCode: 'brand',
            facetValueCode: 'bosch',
            percent: 10,
            validFrom: discountValidFrom,
            validTo: discountValidTo,
            minWeightKg: null,
        },
        {
            erpId: 'discount-bosch-wholesale-spend-30000',
            priceTypeCode: 'WHOLESALE',
            facetCode: 'brand',
            facetValueCode: 'bosch',
            percent: 14,
            validFrom: discountValidFrom,
            validTo: discountValidTo,
            minAmount: 30000,
        },
        {
            erpId: 'discount-febi-wholesale',
            priceTypeCode: 'WHOLESALE',
            facetCode: 'brand',
            facetValueCode: 'febi',
            percent: 9,
            validFrom: discountValidFrom,
            validTo: discountValidTo,
            minWeightKg: null,
        },
        {
            erpId: 'discount-sachs-wholesale',
            priceTypeCode: 'WHOLESALE',
            facetCode: 'brand',
            facetValueCode: 'sachs',
            percent: 11,
            validFrom: discountValidFrom,
            validTo: discountValidTo,
            minWeightKg: null,
        },
        {
            erpId: 'discount-philips-wholesale',
            priceTypeCode: 'WHOLESALE',
            facetCode: 'brand',
            facetValueCode: 'philips',
            percent: 7,
            validFrom: discountValidFrom,
            validTo: discountValidTo,
            minWeightKg: null,
        },
        ...tierShowcaseRules(discountValidFrom, discountValidTo),
    ];
    console.log(`Sending ${discountRules.length} discount rules...`);
    const discountResult = await postBatch(
        `seed-discount-rules-${run}`,
        discountRules.map(data => ({ type: 'discountRule', data })),
    );
    console.log(
        `  → status=${discountResult.status} processed=${discountResult.processed} failed=${discountResult.failed}`,
    );
    if (discountResult.errors?.length > 0) {
        for (const e of discountResult.errors) console.warn(`    [${e.index}] ${e.message}`);
    }

    // Org structure first: counterparties get their branch from the department mapping on import.
    const departments = [
        { erpId: 'dept-sales', name: 'Sales department' },
        { erpId: 'dept-purchasing', name: 'Purchasing department' },
    ];
    console.log(`Sending ${departments.length} departments...`);
    const departmentResult = await postBatch(
        `seed-departments-${run}`,
        departments.map(data => ({ type: 'department', data })),
    );
    console.log(
        `  → status=${departmentResult.status} processed=${departmentResult.processed} failed=${departmentResult.failed}`,
    );
    if (departmentResult.errors?.length > 0) {
        for (const e of departmentResult.errors) console.warn(`    [${e.index}] ${e.message}`);
    }

    const branches = [
        { erpId: 'branch-central', name: 'Central branch' },
        // Second branch (user request, 2026-09-05) so branch-scoped UI/flows (Settings >
        // Branches select, warehouse curation, BranchSettings per branch) have more than one
        // real row to exercise locally — see ensureBranchSettingsSeeded below for its own
        // BranchSettings row. Warehouses come from the erp-import `warehouse` record type
        // (see packages/e2e/fixtures/seed.ts for the binding the e2e order flow needs).
        { erpId: 'branch-east', name: 'East branch' },
    ];
    console.log(`Sending ${branches.length} branches...`);
    const branchResult = await postBatch(
        `seed-branches-${run}`,
        branches.map(data => ({ type: 'branch', data })),
    );
    console.log(
        `  → status=${branchResult.status} processed=${branchResult.processed} failed=${branchResult.failed}`,
    );
    if (branchResult.errors?.length > 0) {
        for (const e of branchResult.errors) console.warn(`    [${e.index}] ${e.message}`);
    }

    const warehouses = [
        {
            erpId: 'wh-central',
            name: 'Central warehouse',
            branchErpId: 'branch-central',
            isActive: true,
            stockLocationName: 'Default Stock Location',
        },
    ];
    console.log(`Sending ${warehouses.length} warehouses...`);
    const warehouseResult = await postBatch(
        `seed-warehouses-${run}`,
        warehouses.map(data => ({ type: 'warehouse', data })),
    );
    console.log(
        `  → status=${warehouseResult.status} processed=${warehouseResult.processed} failed=${warehouseResult.failed}`,
    );
    if (warehouseResult.errors?.length > 0) {
        for (const e of warehouseResult.errors) console.warn(`    [${e.index}] ${e.message}`);
    }

    const positions = [
        { erpId: 'pos-operator', name: 'Sales operator', isActive: true },
        { erpId: 'pos-manager', name: 'Sales manager', isActive: true },
        { erpId: 'pos-head', name: 'Head of sales', isActive: true },
        { erpId: 'pos-director', name: 'General director', isActive: true },
    ];
    console.log(`Sending ${positions.length} positions...`);
    const positionResult = await postBatch(
        `seed-positions-${run}`,
        positions.map(data => ({ type: 'position', data })),
    );
    console.log(
        `  → status=${positionResult.status} processed=${positionResult.processed} failed=${positionResult.failed}`,
    );
    if (positionResult.errors?.length > 0) {
        for (const e of positionResult.errors) console.warn(`    [${e.index}] ${e.message}`);
    }

    // [code, rank, name, description, customerGroup, warehouseStarted, shipped, delivered, cancelled]
    const orderStatuses = [
        ['UNDER_APPROVAL', 3, 'Under approval', 'Waiting for approval', 'pending', 0, 0, 0, 0],
        ['APPROVED', 4, 'Approved', 'Order approved by the manager', 'confirmed', 0, 0, 0, 0],
        ['PICKING', 5, 'Picking', 'Order is being picked', 'confirmed', 1, 0, 0, 0],
        ['SHIPPING', 6, 'Shipped', 'Order shipped from the warehouse', 'in_transit', 1, 1, 0, 0],
        ['DELIVERING', 7, 'Delivering', 'Order is on its way', 'in_transit', 1, 1, 0, 0],
        ['DELIVERED', 8, 'Delivered', 'Order delivered', 'delivered', 1, 1, 1, 0],
        ['CANCELLED', 0, 'Cancelled', 'Order cancelled', 'cancelled', 0, 0, 0, 1],
    ].map(
        ([
            code,
            rank,
            name,
            description,
            customerGroup,
            started,
            shipped,
            delivered,
            cancelled,
        ]) => ({
            code,
            version: '1',
            name,
            rank,
            terminal: delivered === 1 || cancelled === 1,
            customerVisible: true,
            description,
            customerGroup,
            warehouseStarted: started === 1,
            shipped: shipped === 1,
            delivered: delivered === 1,
            cancelled: cancelled === 1,
        }),
    );
    console.log(`Sending ${orderStatuses.length} order statuses...`);
    const orderStatusResult = await postBatch(
        `seed-order-statuses-${run}`,
        orderStatuses.map(data => ({ type: 'orderStatus', data })),
    );
    console.log(
        `  → status=${orderStatusResult.status} processed=${orderStatusResult.processed} failed=${orderStatusResult.failed}`,
    );

    // Synthetic department -> branch mapping (#65); employees and counterparties inherit the branch from it.
    const departmentBranches = [{ departmentErpId: 'dept-sales', branchErpId: 'branch-central' }];
    console.log(`Sending ${departmentBranches.length} department-branch mappings...`);
    const departmentBranchResult = await postBatch(
        `seed-department-branches-${run}`,
        departmentBranches.map(data => ({ type: 'departmentBranch', data })),
    );
    console.log(
        `  → status=${departmentBranchResult.status} processed=${departmentBranchResult.processed} failed=${departmentBranchResult.failed}`,
    );
    if (departmentBranchResult.errors?.length > 0) {
        for (const e of departmentBranchResult.errors)
            console.warn(`    [${e.index}] ${e.message}`);
    }

    const customers = [
        {
            email: 'ivan@autoservice-nord.example',
            firstName: 'Ivan',
            lastName: 'Petrov',
            password: 'Password123!',
        },
        {
            email: 'sergey@parts-retail.example',
            firstName: 'Sergey',
            lastName: 'Volkov',
            password: 'Password123!',
        },
        {
            email: 'anna@garazh24.example',
            firstName: 'Anna',
            lastName: 'Sorokina',
            password: 'Password123!',
        },
        {
            email: 'oleg@motorpro.example',
            firstName: 'Oleg',
            lastName: 'Kuznetsov',
            password: 'Password123!',
        },
        {
            email: 'marina@fastauto.example',
            firstName: 'Marina',
            lastName: 'Belova',
            password: 'Password123!',
        },
        {
            email: 'dmitry@carcenter24.example',
            firstName: 'Dmitry',
            lastName: 'Novikov',
            password: 'Password123!',
        },
        {
            email: 'elena@autopoint.example',
            firstName: 'Elena',
            lastName: 'Fedorova',
            password: 'Password123!',
        },
        {
            email: 'pavel@tehservice.example',
            firstName: 'Pavel',
            lastName: 'Morozov',
            password: 'Password123!',
        },
        {
            email: 'natalia@vostok-parts.example',
            firstName: 'Natalia',
            lastName: 'Egorova',
            password: 'Password123!',
        },
        {
            email: 'igor@autobaza.example',
            firstName: 'Igor',
            lastName: 'Vasiliev',
            password: 'Password123!',
        },
        {
            email: 'tatiana@remstation.example',
            firstName: 'Tatiana',
            lastName: 'Zaitseva',
            password: 'Password123!',
        },
        {
            email: 'andrey@grandmotors.example',
            firstName: 'Andrey',
            lastName: 'Sokolov',
            password: 'Password123!',
        },
        {
            email: 'yulia@autoline.example',
            firstName: 'Yulia',
            lastName: 'Pavlova',
            password: 'Password123!',
        },
        {
            email: 'roman@centerdetal.example',
            firstName: 'Roman',
            lastName: 'Semenov',
            password: 'Password123!',
        },
        {
            email: 'ksenia@autoformat.example',
            firstName: 'Ksenia',
            lastName: 'Golubeva',
            password: 'Password123!',
        },
        {
            email: 'viktor@partsmarket.example',
            firstName: 'Viktor',
            lastName: 'Orlov',
            password: 'Password123!',
        },
        {
            email: 'svetlana2@autopro-service.example',
            firstName: 'Svetlana',
            lastName: 'Nikitina',
            password: 'Password123!',
        },
        {
            email: 'alexey@motorgarant.example',
            firstName: 'Alexey',
            lastName: 'Kozlov',
            password: 'Password123!',
        },
        {
            email: 'irina@carpoint24.example',
            firstName: 'Irina',
            lastName: 'Lebedeva',
            password: 'Password123!',
        },
        {
            email: 'maxim@techauto.example',
            firstName: 'Maxim',
            lastName: 'Grigoriev',
            password: 'Password123!',
        },
        {
            email: 'olga2@servicepark.example',
            firstName: 'Olga',
            lastName: 'Stepanova',
            password: 'Password123!',
        },
        {
            email: 'nikita@partsdepot.example',
            firstName: 'Nikita',
            lastName: 'Frolov',
            password: 'Password123!',
        },
        // Checkout credit control (#180): one buyer with a credit limit, one prepayment buyer.
        {
            email: 'credit-limited@buyer.example',
            firstName: 'Credit',
            lastName: 'Limited',
            password: 'Password123!',
        },
        {
            email: 'prepay@buyer.example',
            firstName: 'Prepay',
            lastName: 'Only',
            password: 'Password123!',
        },
        // Checkout without a trading point (#347): one buyer routed by its counterparty branch, one with no branch at all.
        {
            email: 'nopoint@buyer.example',
            firstName: 'No',
            lastName: 'Point',
            password: 'Password123!',
        },
        {
            email: 'nobranch@buyer.example',
            firstName: 'No',
            lastName: 'Branch',
            password: 'Password123!',
        },
    ];
    console.log(`Sending ${customers.length} customers...`);
    const customerResult = await postBatch(
        `seed-customers-${run}`,
        customers.map(data => ({ type: 'customer', data })),
    );
    console.log(
        `  → status=${customerResult.status} processed=${customerResult.processed} failed=${customerResult.failed}`,
    );
    if (customerResult.errors?.length > 0) {
        for (const e of customerResult.errors) console.warn(`    [${e.index}] ${e.message}`);
    }

    const counterparties = [
        {
            erpId: 'cnt-001',
            legalName: 'AutoService Nord LLC',
            shortName: 'AutoService Nord',
            creditLimit: 500000,
            creditBalance: 350000,
            paymentDelayDays: 14,
            priceType: 'WHOLESALE',
            isActive: true,
            departmentId: 'dept-sales',
            branchId: 'branch-central',
            erpGroupLabel: 'Accounting',
        },
        {
            erpId: 'cnt-002',
            legalName: 'Parts Retail LLC',
            shortName: 'Parts Retail',
            creditLimit: 200000,
            creditBalance: 50000,
            paymentDelayDays: 7,
            // Issue #70: RETAIL is also the branch's fallback default price type (see
            // ensureBranchSettingsSeeded below) — this counterparty gets it as their OWN
            // resolved price type, exercising the "non-default customer happens to sit on the
            // same price type as the fallback" path, distinct from the guest/no-price-type
            // fallback path itself.
            priceType: 'RETAIL',
            isActive: true,
            departmentId: 'dept-sales',
            branchId: 'branch-central',
            erpGroupLabel: 'Accounting',
        },
        {
            erpId: 'cnt-003',
            legalName: 'Garazh24 LLC',
            shortName: 'Garazh24',
            creditLimit: 150000,
            creditBalance: 140000,
            paymentDelayDays: 0,
            // Issue #70: a dedicated per-counterparty price type, distinct from WHOLESALE/RETAIL,
            // so tests can cover a customer whose own resolved price differs from both the
            // generic wholesale tier and the branch's RETAIL fallback default.
            priceType: 'SPECIAL',
            isActive: true,
            departmentId: 'dept-sales',
            branchId: 'branch-central',
            erpGroupLabel: 'Accounting',
        },
        {
            erpId: 'cnt-004',
            legalName: 'MotorPro Service LLC',
            shortName: 'MotorPro',
            creditLimit: 350000,
            creditBalance: 90000,
            paymentDelayDays: 21,
            priceType: 'WHOLESALE',
            isActive: true,
            departmentId: 'dept-purchasing',
            branchId: 'branch-central',
            erpGroupLabel: 'Accounting',
        },
        {
            erpId: 'cnt-005',
            legalName: 'FastAuto Trading LLC',
            shortName: 'FastAuto',
            creditLimit: 100000,
            creditBalance: 95000,
            paymentDelayDays: 7,
            priceType: 'WHOLESALE',
            isActive: true,
            departmentId: 'dept-sales',
            branchId: 'branch-central',
            erpGroupLabel: 'Accounting',
        },
        {
            erpId: 'cnt-006',
            legalName: 'CarCenter24 LLC',
            shortName: 'CarCenter24',
            creditLimit: 400000,
            creditBalance: 60000,
            paymentDelayDays: 14,
            priceType: 'WHOLESALE',
            isActive: true,
            departmentId: 'dept-purchasing',
            branchId: 'branch-central',
            erpGroupLabel: 'Accounting',
        },
        {
            erpId: 'cnt-007',
            legalName: 'AutoPoint LLC',
            shortName: 'AutoPoint',
            creditLimit: 80000,
            creditBalance: 80000,
            paymentDelayDays: 0,
            priceType: 'WHOLESALE',
            isActive: true,
            departmentId: 'dept-sales',
            branchId: 'branch-central',
            erpGroupLabel: 'Accounting',
        },
        {
            erpId: 'cnt-008',
            legalName: 'TehService Group LLC',
            shortName: 'TehService',
            creditLimit: 250000,
            creditBalance: 10000,
            paymentDelayDays: 30,
            priceType: 'WHOLESALE',
            isActive: true,
            departmentId: 'dept-purchasing',
            branchId: 'branch-central',
            erpGroupLabel: 'Accounting',
        },
        {
            erpId: 'cnt-009',
            legalName: 'Vostok Parts LLC',
            shortName: 'Vostok Parts',
            creditLimit: 120000,
            creditBalance: 115000,
            paymentDelayDays: 14,
            priceType: 'WHOLESALE',
            isActive: false,
            departmentId: 'dept-sales',
            branchId: 'branch-central',
            erpGroupLabel: 'Accounting',
        },
        {
            erpId: 'cnt-010',
            legalName: 'AutoBaza LLC',
            shortName: 'AutoBaza',
            creditLimit: 300000,
            creditBalance: 45000,
            paymentDelayDays: 21,
            priceType: 'WHOLESALE',
            isActive: true,
            departmentId: 'dept-sales',
            branchId: 'branch-central',
            erpGroupLabel: 'Accounting',
        },
        {
            erpId: 'cnt-credit-limited',
            legalName: 'Credit Limited Buyer LLC',
            shortName: 'Credit Limited',
            creditLimit: 100000,
            creditBalance: 0,
            paymentDelayDays: 14,
            priceType: 'WHOLESALE',
            mainContractErpId: 'ctr-credit-limited',
            isActive: true,
            departmentId: 'dept-sales',
            branchId: 'branch-central',
            erpGroupLabel: 'Accounting',
        },
        {
            erpId: 'cnt-prepay',
            legalName: 'Prepay Only Buyer LLC',
            shortName: 'Prepay Only',
            creditLimit: 0,
            creditBalance: 0,
            paymentDelayDays: 0,
            priceType: 'WHOLESALE',
            mainContractErpId: 'ctr-prepay',
            isActive: true,
            departmentId: 'dept-sales',
            branchId: 'branch-central',
            erpGroupLabel: 'Accounting',
        },
        {
            erpId: 'cnt-nopoint',
            legalName: 'No Point Buyer LLC',
            shortName: 'No Point',
            creditLimit: 0,
            creditBalance: 0,
            paymentDelayDays: 0,
            priceType: 'WHOLESALE',
            isActive: true,
            departmentId: 'dept-sales',
            branchId: 'branch-central',
            erpGroupLabel: 'Accounting',
        },
        {
            erpId: 'cnt-nobranch',
            legalName: 'No Branch Buyer LLC',
            shortName: 'No Branch',
            creditLimit: 0,
            creditBalance: 0,
            paymentDelayDays: 0,
            priceType: 'WHOLESALE',
            isActive: true,
            erpGroupLabel: 'Accounting',
        },
    ];
    // Every seeded counterparty gets a main contract with a seeded organization: checkout is
    // blocked without one (#205).
    // A unique INN as well: binding a portal customer requires one (#225).
    const withMainContract = counterparties.map((c, index) => ({
        ...c,
        inn: c.inn ?? `50000000${String(index).padStart(2, '0')}`,
        mainContractErpId: c.mainContractErpId ?? `ctr-${c.erpId}`,
    }));
    console.log(`Sending ${counterparties.length} counterparties...`);
    const counterpartyResult = await postBatch(
        `seed-counterparties-${run}`,
        withMainContract.map(data => ({ type: 'counterparty', data })),
    );
    console.log(
        `  → status=${counterpartyResult.status} processed=${counterpartyResult.processed} failed=${counterpartyResult.failed}`,
    );
    if (counterpartyResult.errors?.length > 0) {
        for (const e of counterpartyResult.errors) console.warn(`    [${e.index}] ${e.message}`);
    }
    seedDemoCounterpartyManagers();

    const explicitContracts = [
        {
            erpId: 'ctr-credit-limited',
            counterpartyErpId: 'cnt-credit-limited',
            name: 'Credit limited main contract',
            organizationId: 'org-001',
            priceTypeId: 'WHOLESALE',
            creditLimit: '100000',
            debtDaysLimit: 14,
            isActive: true,
        },
        {
            erpId: 'ctr-prepay',
            counterpartyErpId: 'cnt-prepay',
            name: 'Prepay main contract',
            organizationId: 'org-001',
            priceTypeId: 'WHOLESALE',
            debtDaysLimit: 0,
            isActive: true,
        },
    ];
    const explicitIds = new Set(explicitContracts.map(c => c.erpId));
    const contracts = [
        ...explicitContracts,
        ...withMainContract
            .filter(c => !explicitIds.has(c.mainContractErpId))
            .map(c => ({
                erpId: c.mainContractErpId,
                counterpartyErpId: c.erpId,
                name: `${c.shortName} main contract`,
                organizationId: 'org-001',
                priceTypeId: c.priceType ?? 'WHOLESALE',
                creditLimit: c.creditLimit != null ? String(c.creditLimit) : undefined,
                debtDaysLimit: c.paymentDelayDays ?? 0,
                isActive: true,
            })),
    ];
    console.log(`Sending ${contracts.length} contracts...`);
    const contractResult = await postBatch(
        `seed-contracts-${run}`,
        contracts.map(data => ({ type: 'contract', data })),
    );
    console.log(
        `  → status=${contractResult.status} processed=${contractResult.processed} failed=${contractResult.failed}`,
    );
    if (contractResult.errors?.length > 0) {
        for (const e of contractResult.errors) console.warn(`    [${e.index}] ${e.message}`);
    }

    const assignments = [
        { customerEmail: 'ivan@autoservice-nord.example', counterpartyErpId: 'cnt-001' },
        { customerEmail: 'sergey@parts-retail.example', counterpartyErpId: 'cnt-002' },
        { customerEmail: 'anna@garazh24.example', counterpartyErpId: 'cnt-003' },
        { customerEmail: 'oleg@motorpro.example', counterpartyErpId: 'cnt-004' },
        { customerEmail: 'marina@fastauto.example', counterpartyErpId: 'cnt-005' },
        { customerEmail: 'dmitry@carcenter24.example', counterpartyErpId: 'cnt-006' },
        { customerEmail: 'elena@autopoint.example', counterpartyErpId: 'cnt-007' },
        { customerEmail: 'pavel@tehservice.example', counterpartyErpId: 'cnt-008' },
        { customerEmail: 'natalia@vostok-parts.example', counterpartyErpId: 'cnt-009' },
        { customerEmail: 'igor@autobaza.example', counterpartyErpId: 'cnt-010' },
        { customerEmail: 'credit-limited@buyer.example', counterpartyErpId: 'cnt-credit-limited' },
        { customerEmail: 'prepay@buyer.example', counterpartyErpId: 'cnt-prepay' },
        { customerEmail: 'nopoint@buyer.example', counterpartyErpId: 'cnt-nopoint' },
        { customerEmail: 'nobranch@buyer.example', counterpartyErpId: 'cnt-nobranch' },
    ];
    console.log(`Sending ${assignments.length} customer-counterparty assignments...`);
    const assignResult = await postBatch(
        `seed-assignments-${run}`,
        assignments.map(data => ({ type: 'customerCounterparty', data })),
    );
    console.log(
        `  → status=${assignResult.status} processed=${assignResult.processed} failed=${assignResult.failed}`,
    );
    if (assignResult.errors?.length > 0) {
        for (const e of assignResult.errors) console.warn(`    [${e.index}] ${e.message}`);
    }

    const tradingPoints = [
        {
            erpId: 'tp-001',
            counterpartyErpId: 'cnt-001',
            name: 'Main service point',
            address: 'Industrial St, 14, building 3',
            contactName: 'Ivan Petrov',
            contactPhone: '+7 913 100 0001',
            workingHours: 'Mon–Fri 08:00–18:00',
            latitude: 10,
            longitude: 10,
            isActive: true,
        },
        {
            erpId: 'tp-002',
            counterpartyErpId: 'cnt-001',
            name: 'North depot',
            address: 'Northern Hwy, 52',
            contactName: 'Alexey Smirnov',
            contactPhone: '+7 913 200 0002',
            workingHours: 'Mon–Sat 09:00–17:00',
            latitude: 10,
            longitude: 10,
            isActive: true,
        },
        {
            erpId: 'tp-003',
            counterpartyErpId: 'cnt-001',
            name: 'Warehouse B',
            address: 'Warehouse Zone, 8',
            latitude: 10,
            longitude: 10,
            isActive: true,
        },
        // The checkout buyers need a point of their own: an order takes its branch from it.
        ...['cnt-credit-limited', 'cnt-prepay'].map(counterpartyErpId => ({
            erpId: `tp-${counterpartyErpId}`,
            counterpartyErpId,
            name: 'Pickup point',
            address: 'Depot Rd, 1',
            latitude: 10,
            longitude: 10,
            isActive: true,
        })),
    ];
    console.log(`Sending ${tradingPoints.length} trading points...`);
    const tpResult = await postBatch(
        `seed-trading-points-${run}`,
        tradingPoints.map(data => ({ type: 'tradingPoint', data })),
    );
    console.log(
        `  → status=${tpResult.status} processed=${tpResult.processed} failed=${tpResult.failed}`,
    );
    if (tpResult.errors?.length > 0) {
        for (const e of tpResult.errors) console.warn(`    [${e.index}] ${e.message}`);
    }

    // fileUrl is root-relative (not an absolute https://... URL) so it resolves
    // against whatever origin the storefront is actually served from — same
    // reasoning as AssetServerPlugin's assetUrlPrefix (see vendure-config.ts).
    // In production, real ERP-hosted document URLs would replace these; for
    // dev/demo seeding, packages/storefront/public/documents/sample-document.pdf
    // is a real downloadable file, not a dead example.com placeholder.
    const documents = [
        {
            erpId: 'doc-return-001',
            type: 'return',
            counterpartyErpId: 'cnt-001',
            number: 'RET-000123',
            issueDate: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
            amount: 471000,
            currencyCode: 'RUB',
            fileUrl: '/documents/sample-document.pdf',
            metadata: { reason: 'Damaged in transit' },
        },
        {
            erpId: 'doc-reconciliation-001',
            type: 'reconciliation',
            counterpartyErpId: 'cnt-001',
            number: 'REC-2026-06',
            issueDate: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString(),
            amount: 18858000,
            currencyCode: 'RUB',
            fileUrl: '/documents/sample-document.pdf',
            metadata: { periodStart: '2026-06-01', periodEnd: '2026-06-30' },
        },
    ];
    console.log(`Sending ${documents.length} ERP-pushed documents...`);
    const documentsResult = await postBatch(
        `seed-documents-${run}`,
        documents.map(data => ({ type: 'document', data })),
    );
    console.log(
        `  → status=${documentsResult.status} processed=${documentsResult.processed} failed=${documentsResult.failed}`,
    );
    if (documentsResult.errors?.length > 0) {
        for (const e of documentsResult.errors) console.warn(`    [${e.index}] ${e.message}`);
    }

    // Org structure (departments + department/branch/role assignment onto existing
    // Administrators) — see docs/ai/manager-portal-concept.md §3.2.2. Employee records
    // match by email and never create the Administrator account itself (see
    // ensureOrgStructureAdmins() above and EmployeeService in plugin-access-control).
    const employees = [
        {
            erpId: 'emp-001',
            email: 'ivan.operator@mivend.dev',
            departmentErpId: 'dept-sales',
            roleCode: 'operator',
            positionErpId: 'pos-operator',
        },
        {
            erpId: 'emp-002',
            email: 'petr.manager@mivend.dev',
            departmentErpId: 'dept-sales',
            roleCode: 'manager',
            positionErpId: 'pos-manager',
        },
        {
            erpId: 'emp-003',
            email: 'olga.depthead@mivend.dev',
            departmentErpId: 'dept-sales',
            roleCode: 'department-head',
            positionErpId: 'pos-head',
        },
        {
            erpId: 'emp-004',
            email: 'nikolai.director@mivend.dev',
            departmentErpId: 'dept-sales',
            roleCode: 'general-director',
            positionErpId: 'pos-director',
        },
    ];
    console.log(`Sending ${employees.length} employees...`);
    const employeeResult = await postBatch(
        `seed-employees-${run}`,
        employees.map(data => ({ type: 'employee', data })),
    );
    console.log(
        `  → status=${employeeResult.status} processed=${employeeResult.processed} failed=${employeeResult.failed}`,
    );
    if (employeeResult.errors?.length > 0) {
        for (const e of employeeResult.errors) console.warn(`    [${e.index}] ${e.message}`);
    }

    // The operator files approval requests in the portal, which needs an ERP user id.
    const erpUserResult = await postBatch(`seed-erp-users-${run}`, [
        {
            type: 'erpUser',
            data: {
                erpId: 'emp-001',
                email: 'ivan.operator@mivend.dev',
                fullName: 'Operator Ivan',
            },
        },
    ]);
    console.log(`  → ERP user links status=${erpUserResult.status} failed=${erpUserResult.failed}`);
    if (erpUserResult.errors?.length > 0) {
        for (const e of erpUserResult.errors) console.warn(`    [${e.index}] ${e.message}`);
    }

    // After the branch batch: every branch needs a settings row before the visibility step.
    console.log('Ensuring BranchSettings for every branch (default price type RETAIL)...');
    await ensureBranchSettingsSeeded();
    seedPriceTypeVisibility();

    await seedBalanceDemo(postBatch);
    await seedStatementKinds(postBatch);

    console.log('Done.');
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});
