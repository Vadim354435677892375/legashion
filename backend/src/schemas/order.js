import { z } from 'zod';

// Повторяет форму, которую собирает CheckoutPage.jsx (DetailsForm + DeliveryBlock +
// PaymentBlock) — валидация на бэкенде обязательна, фронтовая же не защищает
// от прямых запросов к API в обход формы.
// Подсказка адреса от DaData/Nominatim — объект на несколько килобайт, с запасом хватает 20 000 символов.
const geoData = z
  .any()
  .refine((v) => v == null || JSON.stringify(v).length <= 20000, 'Слишком большие данные адреса')
  .optional();

export const createOrderSchema = z.object({
  fullName: z.string().trim().min(1, 'Укажите ФИО').max(150, 'Слишком длинное ФИО'),
  phoneCallingCode: z.string().trim().min(1).max(8),
  phone: z.string().trim().min(1, 'Укажите телефон').max(30, 'Слишком длинный телефон'),
  email: z.string().trim().toLowerCase().max(254, 'Слишком длинный email').email('Укажите корректный email'),
  countryCode: z.string().trim().length(2),
  city: z.string().trim().min(1, 'Укажите город доставки').max(200, 'Слишком длинное название города'),
  cityData: geoData,
  address: z.string().trim().min(1, 'Укажите адрес доставки').max(500, 'Слишком длинный адрес'),
  addressData: geoData,
  comment: z.string().trim().max(1000, 'Комментарий не длиннее 1000 символов').optional().default(''),
  promoCode: z.string().trim().max(64).optional().default(''),
  deliveryType: z.enum(['CDEK', 'RUSSIAN_POST']),
  paymentMethod: z.enum(['CARD', 'SBP']),
  // Цену и название клиент НЕ присылает: сервер берёт их из каталога по productId
  // (см. routes/orders.js). Иначе любой мог бы оформить заказ по цене в 1 рубль,
  // просто отправив запрос к API в обход формы.
  items: z
    .array(
      z.object({
        productId: z.number().int().positive(),
        // допустимые размеры зависят от товара — сервер сверяет их с product.sizes (lib/orderPricing.js)
        size: z.string().trim().min(1).max(20).optional().nullable(),
        qty: z.number().int().positive().max(20, 'Не больше 20 штук одной позиции'),
      })
    )
    .min(1, 'Корзина пуста')
    .max(30, 'Слишком много позиций в заказе'),
});

// Предпросмотр скидки на чекауте (POST /api/promo-codes/validate): сервер сам считает
// сумму корзины по каталогу и применяет к ней промокод.
export const validatePromoSchema = z.object({
  code: z.string().trim().min(1, 'Введите промокод').max(64),
  items: createOrderSchema.shape.items,
});
