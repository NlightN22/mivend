import account from './account';
import acting from './acting';
import balance from './balance';
import bonuses from './bonuses';
import cart from './cart';
import catalog from './catalog';
import commercialTerms from './commercialTerms';
import contracts from './contracts';
import documents from './documents';
import company from './company';
import checkout from './checkout';
import common from './common';
import finance from './finance';
import orders from './orders';
import requests from './requests';
import demo from './demo';
import legal from './legal';
import terms from './terms';
import glossary from './glossary';
import twoFactor from './twoFactor';

export default {
    ...common,
    ...catalog,
    ...cart,
    ...checkout,
    ...orders,
    ...account,
    ...company,
    ...finance,
    ...balance,
    ...bonuses,
    ...contracts,
    ...commercialTerms,
    ...documents,
    ...requests,
    ...demo,
    ...terms,
    ...legal,
    ...acting,
    ...twoFactor,
    ...glossary,
};
