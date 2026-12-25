import { HttpError } from '../middleware/errorHandler.js';

const WINDOW_MS = 5 * 60 * 1000;
const MAX_ORDERS_PER_IP = 7;

// Не больше 7 попыток оформления за 5 минут с одного IP. Блокировка в БД выстраивает
// одновременные запросы с одного адреса в очередь, чтобы лимит нельзя было обойти пачкой.
export async function assertOrderLimit(prisma, ip) {
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${ip}))`;
    const since = new Date(Date.now() - WINDOW_MS);
    await tx.orderAttempt.deleteMany({ where: { createdAt: { lt: since } } });
    const count = await tx.orderAttempt.count({ where: { ip, createdAt: { gte: since } } });
    if (count >= MAX_ORDERS_PER_IP) {
      throw new HttpError(429, 'Слишком много заказов. Попробуйте через 5 минут');
    }
    await tx.orderAttempt.create({ data: { ip } });
  });
}
