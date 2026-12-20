import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { admin, DENIED, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';

const KIND = 'rebate-agreement-supplement';
const BODY = '<html><body><p>Supplement {{agreementNumber}}</p></body></html>';
const UPLOAD = `mutation($k: String!, $f: Upload!) { uploadDocumentTemplate(kind: $k, file: $f) { kind approved approvedByName uploadedByName bodySha256 } }`;
const APPROVE = `mutation($k: String!, $h: String!) { approveDocumentTemplate(kind: $k, bodySha256: $h) { approved approvedByName } }`;
const LIST = `query { documentTemplates { kind approved uploaded placeholders { code } } }`;
const BODY_QUERY = `query($k: String!) { documentTemplateBody(kind: $k) { html bodySha256 } }`;
const PRINT = `mutation($u: String!) { printRebateAgreementSupplement(uuid: $u) { uuid } }`;
const PRINT_ANNEX = `mutation($u: String!) { printRebateAgreementAnnex(uuid: $u) { uuid } }`;
const PRINT_REPORT = `mutation($u: String!) { printRebateAccrualReport(uuid: $u, month: "2025-01") { uuid } }`;
const DOCS = `query($u: String!) { rebateAgreementDocuments(uuid: $u) { uuid } }`;

interface Upload {
    errors: string[];
    data?: {
        uploadDocumentTemplate: { approved: boolean; uploadedByName: string; bodySha256: string };
    };
}

async function upload(token: string, html: string): Promise<Upload> {
    const form = new FormData();
    form.append('operations', JSON.stringify({ query: UPLOAD, variables: { k: KIND, f: null } }));
    form.append('map', JSON.stringify({ '0': ['variables.f'] }));
    form.append('0', new Blob([html], { type: 'text/html' }), 'body.html');
    const response = await fetch(`${inject('accessBaseUrl')}/admin-api`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'apollo-require-preflight': 'true' },
        body: form,
    });
    const body = (await response.json()) as {
        data?: Upload['data'];
        errors?: { message: string }[];
    };
    return { errors: (body.errors ?? []).map(e => e.message), data: body.data ?? undefined };
}

// Reading, uploading and approving are three rights; none implies another, and a body is never printable unapproved.
describe('document template permissions', () => {
    const base = (): string => inject('accessBaseUrl');
    const password = 'access-test-password';
    const created: { admins: string[]; roles: string[] } = { admins: [], roles: [] };
    const UUID = randomUUID();
    let root: string;
    let none: string;
    let reader: string;
    let uploader: string;
    let approver: string;

    const call = <T>(query: string, variables?: Record<string, unknown>): Promise<T> =>
        gqlOk<T>(base(), 'admin-api', query, variables, root);

    async function actorWith(code: string, permissions: string[]): Promise<string> {
        const role = await call<{ createRole: { id: string } }>(
            `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
            { i: { code, description: code, permissions } },
        );
        created.roles.push(role.createRole.id);
        const email = `${code}@access.test`;
        const made = await call<{ createAdministrator: { id: string } }>(
            `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
            {
                i: {
                    firstName: 'Template',
                    lastName: code,
                    emailAddress: email,
                    password,
                    roleIds: [role.createRole.id],
                },
            },
        );
        created.admins.push(made.createAdministrator.id);
        return login(base(), 'admin-api', email, password);
    }

    beforeAll(async () => {
        root = await staffToken('superadmin');
        none = await actorWith('tpl-none', ['ReadCatalog']);
        reader = await actorWith('tpl-reader', ['ReadDocumentTemplate']);
        uploader = await actorWith('tpl-uploader', ['ManageDocumentTemplates']);
        approver = await actorWith('tpl-approver', ['ApproveDocumentTemplate']);
    });

    afterAll(async () => {
        for (const id of created.admins)
            await call(`mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, { id });
        for (const id of created.roles)
            await call(`mutation($id: ID!) { deleteRole(id: $id) { result } }`, { id });
    });

    it('refuses the reads without ReadDocumentTemplate, also with the other two rights', async () => {
        for (const token of [none, uploader, approver]) {
            expect((await admin(token, LIST)).errors.join()).toMatch(DENIED);
            expect((await admin(token, BODY_QUERY, { k: KIND })).errors.join()).toMatch(DENIED);
        }
        expect((await admin(reader, LIST)).errors).toEqual([]);
    });

    it('lists the kind with its placeholders for the reader', async () => {
        const listed = await admin<{
            documentTemplates: Array<{ kind: string; placeholders: Array<{ code: string }> }>;
        }>(reader, LIST);
        const entry = listed.data!.documentTemplates.find(t => t.kind === KIND)!;
        expect(entry.placeholders.map(p => p.code)).toContain('rateScaleRows');
    });

    it('refuses the upload without ManageDocumentTemplates, also to the reader and the approver', async () => {
        for (const token of [none, reader, approver]) {
            expect((await upload(token, BODY)).errors.join()).toMatch(DENIED);
        }
    });

    it('refuses the approval without ApproveDocumentTemplate, also to the uploader', async () => {
        for (const token of [none, reader, uploader]) {
            expect(
                (await admin(token, APPROVE, { k: KIND, h: 'a'.repeat(64) })).errors.join(),
            ).toMatch(DENIED);
        }
    });

    it('lets the uploader store a body that stays unapproved, and only the approver approves it', async () => {
        const stored = await upload(uploader, BODY);
        expect(stored.errors).toEqual([]);
        expect(stored.data!.uploadDocumentTemplate).toMatchObject({
            approved: false,
            uploadedByName: 'Template tpl-uploader',
        });
        const hash = stored.data!.uploadDocumentTemplate.bodySha256;
        const done = await admin<{
            approveDocumentTemplate: { approved: boolean; approvedByName: string };
        }>(approver, APPROVE, { k: KIND, h: hash });
        expect(done.errors).toEqual([]);
        expect(done.data!.approveDocumentTemplate).toEqual({
            approved: true,
            approvedByName: 'Template tpl-approver',
        });
        const again = await upload(uploader, `${BODY}<!-- v2 -->`);
        expect(again.data!.uploadDocumentTemplate.approved).toBe(false);
        const body = await admin<{ documentTemplateBody: { html: string } }>(reader, BODY_QUERY, {
            k: KIND,
        });
        expect(body.data!.documentTemplateBody.html).toContain('v2');
    });

    it('refuses a body with an unknown placeholder or an unknown kind with a stable code', async () => {
        const refused = await upload(uploader, '<p>{{nope}}</p>');
        expect(refused.errors.join()).toContain('unknown placeholders: nope');
        const kind = await admin(approver, APPROVE, { k: 'no-such-kind', h: 'a'.repeat(64) });
        expect(kind.errors.join()).toContain('Unknown template kind');
    });

    it('opens the print only to the agreement write right and the document list only to ReadRebate', async () => {
        for (const token of [none, reader, uploader, approver]) {
            for (const mutation of [PRINT, PRINT_ANNEX, PRINT_REPORT]) {
                expect((await admin(token, mutation, { u: UUID })).errors.join()).toMatch(DENIED);
            }
            expect((await admin(token, DOCS, { u: UUID })).errors.join()).toMatch(DENIED);
        }
    });
});
