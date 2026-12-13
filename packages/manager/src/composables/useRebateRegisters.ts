import {
    buildAgreementColumns,
    buildSettlementColumns,
} from '../components/commercial-terms/rebateColumns';
import {
    AGREEMENT_SORT_FIELDS,
    SETTLEMENT_SORT_FIELDS,
    fetchRebateAgreementRegister,
    fetchRebateSettlementRegister,
    type RebateAgreementRow,
    type RebateSettlementRow,
} from '../api/rebateRegister';
import {
    useRebateRegisterList,
    type RegisterListState,
    type RegisterSort,
} from './useRebateRegisterList';

export const AGREEMENT_DEFAULT_SORT: RegisterSort = { field: 'number', dir: 'DESC' };
export const SETTLEMENT_DEFAULT_SORT: RegisterSort = { field: 'periodTo', dir: 'DESC' };

export const useRebateAgreementsList = (): RegisterListState<RebateAgreementRow> =>
    useRebateRegisterList<RebateAgreementRow>({
        urlPrefix: 'rag',
        columns: buildAgreementColumns(),
        sortFields: AGREEMENT_SORT_FIELDS,
        defaultSort: AGREEMENT_DEFAULT_SORT,
        fetch: query => fetchRebateAgreementRegister(query),
    });

export const useRebateSettlementsList = (): RegisterListState<RebateSettlementRow> =>
    useRebateRegisterList<RebateSettlementRow>({
        urlPrefix: 'rst',
        columns: buildSettlementColumns(),
        sortFields: SETTLEMENT_SORT_FIELDS,
        defaultSort: SETTLEMENT_DEFAULT_SORT,
        fetch: query => fetchRebateSettlementRegister(query),
    });
