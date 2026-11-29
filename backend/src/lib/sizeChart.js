// Таблица размеров товара для подбора по росту и весу (модель ProductSizeChart).
// В API она выглядит так: { S: { heightMin: 160, heightMax: 170, weightMin: 55, weightMax: 65 }, ... }.

// Допустимые значения (рост — см, вес — кг): отсекают опечатки вроде «1700».
export const HEIGHT_LIMITS = { min: 100, max: 250 };
export const WEIGHT_LIMITS = { min: 20, max: 300 };

/**
 * Строки таблицы для сохранения: только для размеров товара, у которых админ её заполнил.
 * Лишние ключи (размеры, которых у товара нет) отбрасываются.
 */
export function buildSizeChartRows(sizes, chart = {}) {
  return sizes
    .filter((size) => chart[size])
    .map((size) => ({ size, ...chart[size] }));
}

/** Строки ProductSizeChart → поле sizeChart в ответе API (только размеры, которые есть у товара). */
export function serializeSizeChart(product) {
  const rows = product.sizeChart ?? [];
  const sizes = new Set(product.sizes ?? []);
  return Object.fromEntries(
    rows
      .filter((r) => sizes.has(r.size))
      .map((r) => [
        r.size,
        { heightMin: r.heightMin, heightMax: r.heightMax, weightMin: r.weightMin, weightMax: r.weightMax },
      ])
  );
}
