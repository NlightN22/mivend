import { inject } from 'vitest';

const UPLOAD = `mutation($c: ID!, $k: String!, $f: Upload!, $a: ID) { uploadContractFile(contractId: $c, kind: $k, file: $f, amendmentId: $a) { uuid downloadUrl amendmentId } }`;

// Resolves to the new file uuid, or to the error messages when the API refused.
export async function uploadContractFile(
    token: string,
    contractId: string,
    kind: string,
    amendmentId: string | null = null,
    content = '%PDF-1.4 scan',
): Promise<string[]> {
    const form = new FormData();
    form.append(
        'operations',
        JSON.stringify({
            query: UPLOAD,
            variables: { c: contractId, k: kind, f: null, a: amendmentId },
        }),
    );
    form.append('map', JSON.stringify({ '0': ['variables.f'] }));
    form.append('0', new Blob([content], { type: 'application/pdf' }), 'scan.pdf');
    const response = await fetch(`${inject('accessBaseUrl')}/admin-api`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'apollo-require-preflight': 'true' },
        body: form,
    });
    const body = (await response.json()) as {
        data?: { uploadContractFile: { uuid: string } } | null;
        errors?: { message: string }[];
    };
    return body.errors?.map(e => e.message) ?? [body.data!.uploadContractFile.uuid];
}
