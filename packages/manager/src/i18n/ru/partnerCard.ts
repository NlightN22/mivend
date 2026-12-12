import type en from '../en/partnerCard';

const partnerCard: typeof en = {
    overview: {
        quality: 'Качество данных',
        credit: {
            title: 'Кредит и оплата',
            limit: 'Кредитный лимит',
            term: 'Срок оплаты',
            prepayment: 'Без кредита (предоплата)',
            details: 'Подробнее о кредите',
        },
        portal: {
            title: 'Доступ к порталу',
            granted: 'Доступ предоставлен',
            none: 'Доступ не предоставлен',
            users: 'Пользователей портала: {n}',
            noUsers: 'Пользователей портала пока нет',
            manage: 'Управлять доступом',
        },
        structure: {
            title: 'Структура партнёра',
            linked: 'Связанные контрагенты: {n}',
            name: 'Контрагент',
            taxId: 'ИНН / КПП',
            all: 'Все контрагенты ({n})',
        },
        sites: {
            title: 'Площадки',
            linked: 'Связанные площадки: {n}',
            all: 'Все площадки ({n})',
            site: 'Площадка',
            check: 'Проверка',
        },
        events: {
            title: 'Последние события',
            all: 'Вся история',
            empty: 'Событий пока нет.',
            loadFailed: 'Не удалось загрузить события.',
        },
    },
};

export default partnerCard;
