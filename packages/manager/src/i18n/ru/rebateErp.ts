import type en from '../en/rebateErp';

const ru: typeof en = {
    title: 'Обмен с ERP',
    hint: 'Что передано в ERP и что она ответила. Ничто здесь не ждёт ответа ERP: расчёт без ответа дольше {days} дн. только попадает в список.',
    oldest: 'Самый давний расчёт без ответа ERP отправлен {days} дн. назад.',
    kind: { regular: 'Расчёт', recovery: 'Удержание' },
    state: {
        notSent: 'Не отправлен',
        blocked: 'Заблокирован: получатель вышел из партнёра',
        sent: 'Отправлен, ответа нет',
        accepted: 'Принят',
        posted: 'Проведён',
        rejected: 'Отклонён',
    },
    summary: {
        period: 'Конец периода',
        kind: 'Вид',
        state: 'Состояние',
        count: 'Количество',
        amount: 'Сумма',
        oldestSent: 'Самый давний отправленный',
        empty: 'Подтверждённых расчётов пока нет.',
    },
    anomalies: {
        title: 'Расхождения',
        number: 'Расчёт',
        anomaly: 'Расхождение',
        detail: 'Подробности',
        partner: 'Партнёр',
        periodTo: 'Конец периода',
        amount: 'Сумма',
        empty: 'Расхождений нет.',
    },
    anomaly: {
        unanswered: 'Давно нет ответа ERP',
        rejected: 'Отклонён ERP',
        versionMismatch: 'ERP ответила о другой версии',
        amountChanged: 'Сумма изменилась после отправки',
        duplicate: 'Одна версия отправлена с разными суммами',
    },
    detail: {
        unanswered: 'Отправлен {detail} дн. назад',
        rejected: 'Причина: {detail}',
        versionMismatch: 'Ответ / отправлено: {detail}',
        amountChanged: 'Отправлено / сейчас (в минимальных единицах): {detail}',
        duplicate: 'Разных сумм: {detail}',
    },
};

export default ru;
