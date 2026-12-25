import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { loadApp, addAdmin, login } from './helpers.js';
import { createOrderSchema } from '../src/schemas/order.js';

let ctx;
before(async () => {
  ctx = await loadApp({ cacheKey: 'limits' });
});
after(() => ctx.close());

const count = (responses, status) => responses.filter((r) => r.status === status).length;

describe('одновременные запросы не обходят лимиты', () => {
  it('пароль: из 30 запросов проверяются только 5', async () => {
    const { admin } = addAdmin(ctx.prisma);
    const res = await Promise.all(
      Array.from({ length: 30 }, () => login(ctx.base, { email: admin.email, password: 'wrong' }))
    );
    assert.equal(count(res, 401), 5);
    assert.equal(count(res, 429), 25);
  });

  it('код из письма: из 30 запросов проверяются только 5', async () => {
    ctx.prisma._db.codes.push({
      id: 'c1',
      adminId: 1,
      attempts: 0,
      expiresAt: new Date(Date.now() + 60000),
      codeHash: createHash('sha256').update('123456').digest('hex'),
    });
    const res = await Promise.all(
      Array.from({ length: 30 }, () =>
        fetch(`${ctx.base}/api/admin/auth/verify-code`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ verificationId: 'c1', code: '000000' }),
        })
      )
    );
    assert.ok(count(res, 401) <= 5, `проверено кодов: ${count(res, 401)}`);
  });
});

describe('длина полей заказа', () => {
  const order = {
    fullName: 'Иван', phoneCallingCode: '+7', phone: '9001234567', email: 'a@b.ru',
    countryCode: 'RU', city: 'Москва', address: 'Тверская, 1', deliveryType: 'CDEK',
    paymentMethod: 'CARD', items: [{ productId: 1, qty: 1 }],
  };
  it('обычный заказ проходит, слишком длинные поля — нет', () => {
    assert.ok(createOrderSchema.safeParse(order).success);
    for (const extra of [
      { fullName: 'я'.repeat(151) },
      { address: 'я'.repeat(501) },
      { comment: 'я'.repeat(1001) },
      { addressData: { x: 'я'.repeat(20000) } },
    ]) {
      assert.equal(createOrderSchema.safeParse({ ...order, ...extra }).success, false);
    }
  });
});
