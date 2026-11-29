import { AVAILABLE_SIZES } from './sizes';

// Подбор размера по росту и весу.
// Диапазоны каждого размера вводятся в админке (карточка товара → «Размеры») и приходят
// в product.sizeChart: { S: { heightMin, heightMax, weightMin, weightMax }, ... }.

// Допустимые значения в форме покупателя, чтобы отсечь опечатки (рост — см, вес — кг).
export const HEIGHT_RANGE = { min: 120, max: 230 };
export const WEIGHT_RANGE = { min: 30, max: 250 };

// Размеры товара, для которых админ заполнил таблицу, — в каноническом порядке (XS … XXL).
export function chartSizes(sizeChart, sizes = AVAILABLE_SIZES) {
  return AVAILABLE_SIZES.filter((s) => sizes.includes(s) && sizeChart?.[s]);
}

// Насколько значение выходит за диапазон (0 — внутри диапазона).
function outside(value, min, max) {
  if (value < min) return min - value;
  if (value > max) return value - max;
  return 0;
}

// «Расстояние» человека до размера. Вес влияет на посадку сильнее роста, поэтому весит больше.
function distance(heightCm, weightKg, range) {
  return (
    0.4 * outside(heightCm, range.heightMin, range.heightMax) +
    0.6 * outside(weightKg, range.weightMin, range.weightMax)
  );
}

// Лучший размер из списка: с наименьшим расстоянием; при равенстве (диапазоны соседних
// размеров перекрываются) — больший, ведь «если сомневаетесь — берите больший».
function best(heightCm, weightKg, candidates, sizeChart) {
  let result = null;
  for (const size of candidates) {
    const d = distance(heightCm, weightKg, sizeChart[size]);
    if (result === null || d <= result.distance + 1e-9) result = { size, distance: d };
  }
  return result;
}

// Подбор среди размеров конкретного товара.
// sizeChart — таблица размеров товара, sizes — его размеры, stock — { S: 3, M: 0 }.
// Возвращает null, если таблица не заполнена, иначе:
//   recommended — размер, ближе всего подходящий по росту и весу (независимо от наличия),
//   exact       — true, если рост и вес попадают в его диапазоны,
//   pick        — что реально предложить: recommended, если он в наличии, иначе
//                 ближайший из тех, что есть в наличии; null — ничего не осталось.
export function pickSize(heightCm, weightKg, sizeChart, sizes, stock) {
  const withChart = chartSizes(sizeChart, sizes);
  if (withChart.length === 0) return null;

  const top = best(heightCm, weightKg, withChart, sizeChart);
  const available = withChart.filter((s) => (stock[s] ?? 0) > 0);
  const alt = available.length ? best(heightCm, weightKg, available, sizeChart) : null;

  return {
    recommended: top.size,
    exact: top.distance === 0,
    pick: alt ? alt.size : null,
  };
}
