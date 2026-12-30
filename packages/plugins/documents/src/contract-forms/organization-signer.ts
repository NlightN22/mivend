import type { OrganizationSignatory } from '../entities/organization-requisites.entity';

export interface Signer {
    name: string | null;
    title: string | null;
}

export const HEAD_ROLE = 'Руководитель';

interface SignerSource {
    signatories: OrganizationSignatory[] | string | null;
    signatoryName: string | null;
    signatoryTitle: string | null;
}

function parse(raw: SignerSource['signatories']): OrganizationSignatory[] {
    if (!raw) return [];
    if (typeof raw !== 'string') return raw;
    try {
        const value: unknown = JSON.parse(raw);
        return Array.isArray(value) ? (value as OrganizationSignatory[]) : [];
    } catch {
        return [];
    }
}

export function signerByRole(source: SignerSource, role: string): Signer {
    const found = parse(source.signatories).find(s => s.role === role && s.personName);
    return { name: found?.personName ?? null, title: found?.position ?? null };
}

export function headSigner(source: SignerSource): Signer {
    const fromErp = signerByRole(source, HEAD_ROLE);
    if (fromErp.name) return fromErp;
    return { name: source.signatoryName, title: source.signatoryTitle };
}
