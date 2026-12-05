// Ракурсы фото для стойки (ProductRack).
//
// Фото в админке получают случайные имена, поэтому ракурс помечается прямо в ссылке — в её
// «хвосте» после #. Браузер и сервер такой хвост не трогают, а картинка грузится как обычно.
//   …/abc.png            — обычное фото (вещь «к зрителю»; первое такое — обложка)
//   …/abc.png#rack-45    — та же вещь под углом 45°
//   …/abc.png#rack-side  — та же вещь строго сбоку

export const RACK_VIEW_ANGLE = 'angle';
export const RACK_VIEW_SIDE = 'side';

const TAGS = { [RACK_VIEW_ANGLE]: '#rack-45', [RACK_VIEW_SIDE]: '#rack-side' };

// Разбирает ссылку: чистый url (без метки) и ракурс (или null).
export function parseImageView(rawUrl) {
  const url = String(rawUrl ?? '');
  const hash = url.indexOf('#');
  const clean = hash === -1 ? url : url.slice(0, hash);
  const tag = hash === -1 ? '' : url.slice(hash);
  const view = Object.keys(TAGS).find((key) => TAGS[key] === tag) ?? null;
  return { url: clean, view };
}

// Возвращает ссылку с нужной меткой ракурса (null — обычное фото).
export function setImageView(rawUrl, view) {
  const { url } = parseImageView(rawUrl);
  return view ? `${url}${TAGS[view]}` : url;
}

// Ракурсы товара для стойки, от «сбоку» до «к зрителю».
// Стойка объёмная, только если у товара есть и фото сбоку, и обычное фото. Иначе — запасной
// вариант с одним фото (обложкой).
export function getRackViews(product) {
  const images = (product.images ?? []).filter(Boolean).map(parseImageView);
  const side = images.find((img) => img.view === RACK_VIEW_SIDE);
  const angle = images.find((img) => img.view === RACK_VIEW_ANGLE);
  const main = images.find((img) => !img.view);
  if (side && main) return [side.url, angle?.url, main.url].filter(Boolean);
  const cover = main ?? images[0];
  return cover ? [cover.url] : [];
}