export type NumberingDocumentType =
    | 'order'
    | 'proforma-invoice'
    | 'payment'
    | 'refund'
    | 'discount-grant'
    | 'sales-plan'
    | 'sales-plan-cancellation'
    | 'slice-set-approval'
    | 'external-approval'
    | 'territory-transfer'
    | 'credit-term-request'
    | 'contract'
    | 'contract-amendment'
    | 'contract-commitment'
    | 'partner-commitment'
    | 'partner'
    | 'contract-limit-change'
    | 'partner-credit-change'
    | 'site'
    | 'rebate-agreement'
    | 'rebate-settlement'
    | 'marketing-activity'
    | 'rebate-program'
    | 'commercial-policy'
    | 'mechanism-template'
    | 'rebate-document'
    | 'rebate-acceptance'
    | 'product-scope'
    | 'special-terms-form'
    | 'contract-document'
    | 'partner-block';

// Fixed, hardcoded names — never built from caller input (see NumberingService.next).
export const NUMBERING_SEQUENCE_NAMES: Record<NumberingDocumentType, string> = {
    order: 'mivend_number_seq_order',
    'proforma-invoice': 'mivend_number_seq_proforma_invoice',
    payment: 'mivend_number_seq_payment',
    refund: 'mivend_number_seq_refund',
    'discount-grant': 'mivend_number_seq_discount_grant',
    'sales-plan': 'mivend_number_seq_sales_plan',
    'sales-plan-cancellation': 'mivend_number_seq_sales_plan_cancellation',
    'slice-set-approval': 'mivend_number_seq_slice_set_approval',
    'external-approval': 'mivend_number_seq_external_approval',
    'territory-transfer': 'mivend_number_seq_territory_transfer',
    'credit-term-request': 'mivend_number_seq_credit_term_request',
    contract: 'mivend_number_seq_contract',
    'contract-amendment': 'mivend_number_seq_contract_amendment',
    'contract-commitment': 'mivend_number_seq_contract_commitment',
    'partner-commitment': 'mivend_number_seq_partner_commitment',
    partner: 'mivend_number_seq_partner',
    'contract-limit-change': 'mivend_number_seq_contract_limit_change',
    'partner-credit-change': 'mivend_number_seq_partner_credit_change',
    site: 'mivend_number_seq_site',
    'rebate-agreement': 'mivend_number_seq_rebate_agreement',
    'rebate-settlement': 'mivend_number_seq_rebate_settlement',
    'marketing-activity': 'mivend_number_seq_marketing_activity',
    'rebate-program': 'mivend_number_seq_rebate_program',
    'commercial-policy': 'mivend_number_seq_commercial_policy',
    'mechanism-template': 'mivend_number_seq_mechanism_template',
    'rebate-document': 'mivend_number_seq_rebate_document',
    'rebate-acceptance': 'mivend_number_seq_rebate_acceptance',
    'product-scope': 'mivend_number_seq_product_scope',
    'special-terms-form': 'mivend_number_seq_special_terms_form',
    'contract-document': 'mivend_number_seq_contract_document',
    'partner-block': 'mivend_number_seq_partner_block',
};

export const NUMBERING_PLUGIN_OPTIONS = Symbol('NUMBERING_PLUGIN_OPTIONS');

export interface NumberingPluginOptions {
    instanceNumberCode: string;
}
