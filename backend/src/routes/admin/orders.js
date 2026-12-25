import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { HttpError } from '../../middleware/errorHandler.js';
import { notifyPaidOrder } from '../../lib/notifyOrder.js';
import { releaseStock, reserveStock } from '../../lib/stock.js';

export const adminOrdersRouter = Router();

const STATUSES = ['NEW', 'PAID', 'PROCESSING', 'SHIPPED', 'COMPLETED', 'CANCELLED'];

// GET /api/admin/orders?status=NEW — список заказов, опционально по статусу,
// свежие сверху.
adminOrdersRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const { status } = req.query;
    const orders = await prisma.order.findMany({
      where: status ? { status: String(status) } : undefined,
      include: { items: true },
      orderBy: { createdAt: 'desc' },
    });
    res.json(orders);
  })
);

adminOrdersRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const order = await prisma.order.findUnique({ where: { id }, include: { items: true } });
    if (!order) throw new HttpError(404, 'Заказ не найден');
    res.json(order);
  })
);

const statusSchema = z.object({ status: z.enum(STATUSES) });

// PATCH /api/admin/orders/:id/status — двигать заказ по воронке
// (NEW → PAID → PROCESSING → SHIPPED → COMPLETED, либо CANCELLED в любой момент).
adminOrdersRouter.patch(
  '/:id/status',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const { status } = statusSchema.parse(req.body);

    const exists = await prisma.order.findUnique({ where: { id }, include: { items: true } });
    if (!exists) throw new HttpError(404, 'Заказ не найден');

    // Остаток списан только у оплаченных заказов: NEW и CANCELLED склад не занимают.
    const shouldReserve = status !== 'NEW' && status !== 'CANCELLED';

    const order = await prisma.$transaction(async (tx) => {
      // Условие по старым значениям не даёт двум одновременным запросам списать товар дважды.
      const { count } = await tx.order.updateMany({
        where: { id, status: exists.status, stockReserved: exists.stockReserved },
        data: { status, stockReserved: shouldReserve },
      });
      if (count === 0) throw new HttpError(409, 'Заказ уже изменён. Обновите страницу');

      if (shouldReserve && !exists.stockReserved) await reserveStock(tx, exists.items);
      if (!shouldReserve && exists.stockReserved) await releaseStock(tx, exists.items);

      return tx.order.findUnique({ where: { id }, include: { items: true } });
    });

    // Сообщения уходят только после оплаты, когда транзакция уже сохранена.
    if (shouldReserve && !exists.stockReserved) await notifyPaidOrder(order);

    res.json(order);
  })
);
