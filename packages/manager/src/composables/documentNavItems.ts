import type { AppSidebarItem } from '@mivend/ui-kit';
import {
    ERP_DOCUMENT_KINDS,
    ERP_DOCUMENT_PATHS,
    POWER_OF_ATTORNEY_PATH,
} from '../api/erpDocumentKinds';

// The "Documents" group of the sidebar, each entry gated like the query behind its page.
export function documentNavItems(
    has: (permission: string) => boolean,
    t: (key: string) => string,
): AppSidebarItem[] {
    const documents: AppSidebarItem[] = has('ReadOrder')
        ? [{ label: t('shell.nav.orders'), path: '/orders', icon: 'orders' }]
        : [];
    if (has('ReadProformaInvoice'))
        documents.push({
            label: t('shell.nav.proformaInvoices'),
            path: '/proforma-invoices',
            icon: 'proformaInvoices',
        });
    if (has('ReadOrder'))
        documents.push({
            label: t('shell.nav.discounts'),
            path: '/discounts',
            icon: 'discounts',
        });
    // The ERP document lists are gated like their visible* queries (the order right).
    if (has('ReadOrder'))
        for (const kind of ERP_DOCUMENT_KINDS)
            documents.push({
                label: t(`erpDocuments.${kind}.title`),
                path: ERP_DOCUMENT_PATHS[kind],
                icon: kind,
            });
    if (has('ReadCounterparty'))
        documents.push({
            label: t('erpDocuments.powerOfAttorney.title'),
            path: POWER_OF_ATTORNEY_PATH,
            icon: 'powerOfAttorney',
        });
    // Gated like the creditTermExtensionRequestList query.
    if (has('RequestCreditTermApproval'))
        documents.push({
            label: t('creditTerm.nav'),
            path: '/documents/term-requests',
            icon: 'approvals',
        });
    if (has('ManageContracts'))
        documents.push({
            label: t('contracts.expiring.nav'),
            path: '/contracts/expiring',
            icon: 'documents',
        });
    return documents;
}
