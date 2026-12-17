// Ракурсы фото для стойки (ProductRack).
//
// Фото в админке получают случайные имена, поэтому ракурс помечается прямо в ссылке — в её
// «хвосте» после #. Браузер и сервер такой хвост не трогают, а картинка грузится как обычно.
//   …/abc.png            — обычное фото (вещь «к зрителю»; первое такое — обложка)
//   …/abc.png#rack-side  — та же вещь строго сбоку (90°)
//   …/abc.png#rack-45    — та же вещь под углом 45°
//   …/abc.png#rack-30    — и любой другой угол от 1 до 89° (для плавного поворота лучше всего
//                          ряд фото через равные шаги: 75°, 60°, 45°, 30°, 15°)
//
// Чем больше ракурсов, тем плавнее поворот: соседние фото почти не отличаются, и переход между
// ними глазу не виден. С одним промежуточным фото между «сбоку» и «к зрителю» поворот
// выглядит как смена двух разных картинок.

export const RACK_VIEW_SIDE = 'side';
// «Под 45°» оставлено для совместимости со старыми ссылками (#rack-45)
export const RACK_VIEW_ANGLE = '45';
// Углы, которые можно выбрать в админке: от 89° («почти сбоку») до 1° («почти к зрителю»)
export const RACK_ANGLES = Array.from({ length: 89 }, (_, i) => String(89 - i));

// Ракурс из имени файла: «…rack-side…» или «…rack-62…» (так можно загрузить пачку кадров сразу —
// метки расставятся сами). Возвращает 'side', угол строкой или null.
export function viewFromFileName(fileName) {
  const match = /rack-(side|\d{1,2})(?!\d)/i.exec(String(fileName ?? ''));
  if (!match) return null;
  return match[1].toLowerCase() === 'side' ? RACK_VIEW_SIDE : String(Number(match[1]));
}

const TAG_RE = /^#rack-(side|\d{1,2})$/;

// Разбирает ссылку: чистый url (без метки) и ракурс ('side', угол строкой или null).
export function parseImageView(rawUrl) {
  const url = String(rawUrl ?? '');
  const hash = url.indexOf('#');
  const clean = hash === -1 ? url : url.slice(0, hash);
  const match = hash === -1 ? null : TAG_RE.exec(url.slice(hash));
  if (!match) return { url: clean, view: null };
  const view = match[1] === 'side' ? RACK_VIEW_SIDE : String(Number(match[1]));
  return { url: clean, view };
}

// Возвращает ссылку с нужной меткой ракурса (null — обычное фото).
export function setImageView(rawUrl, view) {
  const { url } = parseImageView(rawUrl);
  return view ? `${url}#rack-${view}` : url;
}

// Ракурсы товара для стойки, от «сбоку» до «к зрителю».
// Стойка объёмная, когда у товара есть хотя бы два разных ракурса: «сбоку» (90°), промежуточные
// углы и обычное фото (0°) в любом сочетании. Не хватает, например, «сбоку» — вещь будет висеть
// под самым большим из углов, но всё равно поворачиваться объёмно. Запасной вариант «одна плоская
// карточка» (из-за него вещь выглядит как плитка) — только когда подходящее фото всего одно.
export function getRackViews(product) {
  const images = (product.images ?? []).filter(Boolean).map(parseImageView);
  const side = images.find((img) => img.view === RACK_VIEW_SIDE);
  const main = images.find((img) => !img.view);
  // промежуточные углы — от большего (ближе к «сбоку») к меньшему
  const angles = images
    .filter((img) => img.view && img.view !== RACK_VIEW_SIDE)
    .sort((x, y) => Number(y.view) - Number(x.view));
  const views = [side, ...angles, main].filter(Boolean).map((img) => img.url);
  if (views.length >= 2) return views;
  const cover = main ?? images[0];
  return cover ? [cover.url] : [];
}