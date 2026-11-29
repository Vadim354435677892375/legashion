import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './helpers.js';
import { buildSizeChartRows, serializeSizeChart } from '../src/lib/sizeChart.js';
import { upsertProductSchema } from '../src/schemas/product.js';

const S = { heightMin: 160, heightMax: 170, weightMin: 55, weightMax: 65 };
const M = { heightMin: 168, heightMax: 178, weightMin: 63, weightMax: 75 };

describe('lib/sizeChart', () => {
  it('в строки для сохранения попадают только размеры товара с заполненной таблицей', () => {
    assert.deepEqual(buildSizeChartRows(['S', 'M', 'L'], { S, L: undefined, XXL: M }), [{ size: 'S', ...S }]);
    assert.deepEqual(buildSizeChartRows([], { S }), []);
  });

  it('в ответ API идут только размеры, которые есть у товара', () => {
    const product = {
      sizes: ['S', 'M'],
      sizeChart: [
        { id: 1, productId: 1, size: 'S', ...S },
        { id: 2, productId: 1, size: 'XL', ...M }, // размер сняли с товара
      ],
    };
    assert.deepEqual(serializeSizeChart(product), { S });
    assert.deepEqual(serializeSizeChart({ sizes: ['S'] }), {});
  });
});

describe('схема товара: таблица размеров', () => {
  const valid = {
    name: 'Худи',
    price: 1000,
    weightGrams: 500,
    lengthCm: 30,
    widthCm: 25,
    heightCm: 5,
    sizes: ['S', 'M'],
  };
  const parse = (sizeChart) => upsertProductSchema.safeParse({ ...valid, sizeChart });

  it('таблица необязательна — по умолчанию пустая', () => {
    const r = upsertProductSchema.safeParse(valid);
    assert.equal(r.success, true);
    assert.deepEqual(r.data.sizeChart, {});
  });

  it('принимает корректные диапазоны', () => {
    const r = parse({ S, M });
    assert.equal(r.success, true);
    assert.deepEqual(r.data.sizeChart, { S, M });
  });

  it('«от» больше «до» — ошибка', () => {
    assert.equal(parse({ S: { ...S, heightMin: 180 } }).success, false);
    assert.equal(parse({ S: { ...S, weightMin: 90 } }).success, false);
  });

  it('значения вне разумных пределов и дробные — ошибка', () => {
    assert.equal(parse({ S: { ...S, heightMax: 1700 } }).success, false);
    assert.equal(parse({ S: { ...S, weightMin: 5 } }).success, false);
    assert.equal(parse({ S: { ...S, weightMax: 65.5 } }).success, false);
  });

  it('неполный размер (не все четыре поля) — ошибка', () => {
    assert.equal(parse({ S: { heightMin: 160, heightMax: 170 } }).success, false);
  });
});

describe('публичный каталог отдаёт таблицу размеров', () => {
  let ctx;
  before(async () => {
    ctx = await loadApp({ cacheKey: 'sizechart' });
  });
  after(() => ctx.close());

  beforeEach(() => {
    ctx.prisma._db.products = [
      {
        id: 1,
        name: 'Худи',
        price: 1000,
        discountPercent: 0,
        isActive: true,
        sizes: ['S', 'M'],
        stock: [{ size: 'S', quantity: 3 }],
        sizeChart: [
          { size: 'S', ...S },
          { size: 'M', ...M },
        ],
        images: [],
        collections: [],
        weightGrams: 500,
        lengthCm: 30,
        widthCm: 25,
        heightCm: 5,
      },
      {
        id: 2,
        name: 'Без таблицы',
        price: 1000,
        discountPercent: 0,
        isActive: true,
        sizes: ['S'],
        stock: [],
        images: [],
        collections: [],
        weightGrams: 500,
        lengthCm: 30,
        widthCm: 25,
        heightCm: 5,
      },
    ];
  });

  it('sizeChart в карточке товара', async () => {
    const card = await (await fetch(`${ctx.base}/api/products/1`)).json();
    assert.deepEqual(card.sizeChart, { S, M });
  });

  it('у товара без таблицы — пустой объект', async () => {
    const card = await (await fetch(`${ctx.base}/api/products/2`)).json();
    assert.deepEqual(card.sizeChart, {});
  });
});
