import { notifyTelegramNewOrder } from './telegram.js';
import { notifyEmailNewOrder } from './email.js';

export async function notifyPaidOrder(order) {
  // Уведомления не должны валить успешный ответ клиенту, если, скажем,
  // Telegram недоступен — поэтому каналы шлются параллельно и ошибка одного
  // не влияет ни на второй, ни на ответ. await обязателен: на Vercel функция
  // «замораживается» сразу после ответа, и неоконченная отправка потерялась бы.
  // Ошибки не глотаем молча, а пишем в лог — иначе непонятно, почему нет сообщения.
  const channels = ['telegram', 'email'];
  const results = await Promise.allSettled([
    notifyTelegramNewOrder(order),
    notifyEmailNewOrder(order),
  ]);
  results.forEach((result, idx) => {
    if (result.status === 'rejected') {
      console.error(
        `[admin/orders] уведомление (${channels[idx]}) о заказе ${order.orderNumber} не отправлено:`,
        result.reason?.message ?? result.reason
      );
    }
  });
}
