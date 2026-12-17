import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatPrice, getDiscountedPrice } from '../utils/pricing';
import { getRackViews } from '../utils/rackViews';

// «Стойка с вешалками» — витрина товаров коллекции.
// Все вещи висят на перекладине в ряд, повёрнутые боком. Наводишь курсор на вещь — она
// разворачивается к зрителю и выдвигается вперёд: её слот растёт, соседи раздвигаются и
// остаются висеть боком. Клик по развёрнутой вещи открывает карточку товара. На телефоне
// (где нет наведения) вещь выдвигается по касанию, а стойка ещё и сама листает вещи.
//
// Откуда берётся объём. Это НЕ вращение одной плоской картинки: у каждой вещи есть настоящие
// фото с разных ракурсов, и по мере разворота они перетекают друг в друга, а слот растёт от
// ширины «сбоку» до ширины «к зрителю». Ракурсы помечаются в админке у каждого фото
// (см. utils/rackViews.js): «сбоку», «45°» и обычное фото (вещь «к зрителю», обложка).
// Фото — PNG на прозрачном фоне, обрезанные по вещи, у всех ракурсов одна и та же высота вещи
// (их готовит scripts/prepare-rack-photos.py). Если у товара нет фото «сбоку», работает запасной
// вариант: обложка поворачивается как плоская карточка, а белый фон студийного фото
// «растворяется» в фоне страницы.
//
// Слоты и поворот анимируем покадрово (requestAnimationFrame): ширина слота и прозрачность
// ракурсов меняются синхронно, поэтому вещи не наезжают друг на друга. Каждая вещь движется как
// критически демпфированная пружина (быстрый старт и долгое мягкое затухание, как в ролике-образце):
// скорость не обнуляется, когда цель меняется на ходу, поэтому, сколько ни води по стойке, движение
// не «встаёт и дёргается заново».
//
// Стили вставляются в <head> один раз при загрузке модуля — так же, как у ProductCard.

const STYLE_ID = 'product-rack-styles';

const CSS = `
.rk {
  width: 100%;
  max-width: 1000px;
  margin: 24px auto 0;
  -webkit-tap-highlight-color: transparent;
}

/* Сцена */
.rk-stage {
  position: relative;
  width: 100%;
}

/* Перекладина — тонкая металлическая труба */
.rk-rail {
  position: absolute;
  top: 5px;
  left: 0;
  right: 0;
  height: 4px;
  border-radius: 2px;
  background: linear-gradient(to bottom, #fafafa 0%, #bdbdbd 50%, #8c8c8c 100%);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.3);
}

.rk-rail::before {
  content: '';
  position: absolute;
  top: -2px;
  left: -3px;
  width: 6px;
  height: 8px;
  border-radius: 2px;
  background: linear-gradient(to right, #eee, #8c8c8c);
}

/* Слот одной вещи: положение (transform) и ширину задаёт JS */
.rk-item {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  display: block;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  cursor: pointer;
  text-decoration: none;
  /* нужна только запасному варианту с одним фото (поворот плоской карточки) */
  perspective: 900px;
  perspective-origin: 50% 25%;
  outline: none;
}

.rk-item:focus-visible .rk-hook {
  border-color: #0a1f6b;
  box-shadow: 0 0 0 2px rgba(10, 31, 107, 0.35);
}

/* Крючок вешалки на перекладине и её плечики */
.rk-hook {
  position: absolute;
  top: 1px;
  left: 50%;
  width: 7px;
  height: 9px;
  margin-left: -3.5px;
  border: 2px solid #5a5a5a;
  border-bottom-color: transparent;
  border-radius: 50%;
  pointer-events: none;
}

.rk-wire {
  position: absolute;
  top: 9px;
  left: 0;
  width: 100%;
  height: 11px;
  overflow: visible;
  pointer-events: none;
}

/* Вещь: фото без рамки и подложки, как на витрине */
.rk-card {
  position: absolute;
  top: 18px;
  bottom: 0;
  left: 0;
  right: 0;
  transform-origin: 50% 0;
}

/* Один ракурс. Ракурсы лежат друг на друге по центру вещи и сменяют друг друга по
   прозрачности. Размер слоя постоянный (его задаёт React), а ширину слота подгоняет JS через
   transform: scaleX — картинка растеризуется один раз, а на каждом кадре только растягивается
   на видеокарте. Поэтому анимация не дёргается даже с тяжёлыми фото. */
.rk-layer {
  position: absolute;
  top: 0;
  left: 50%;
  height: 100%;
  background-repeat: no-repeat;
  background-size: 100% 100%;
  transform-origin: 50% 50%;
  will-change: transform, opacity;
}

/* Тень под вещью: меняется только прозрачность, это дёшево */
.rk-shadow {
  position: absolute;
  left: 8%;
  right: 8%;
  bottom: -8px;
  height: 16px;
  border-radius: 50%;
  background: radial-gradient(ellipse at center, rgba(0, 0, 0, 0.38) 0%, rgba(0, 0, 0, 0) 70%);
  opacity: 0;
  pointer-events: none;
  will-change: opacity;
}

/* Запасной вариант: одно фото, поворачивается как плоская карточка */
.rk-card--flat {
  right: auto;
  will-change: transform, filter;
}

.rk-card--flat .rk-layer {
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  width: auto;
  height: auto;
  background-size: contain;
  background-position: center top;
  will-change: auto;
}

/* Студийное фото на белом фоне: «умножаем» на фон страницы — белое исчезает.
   Если запасных вещей нет совсем или все такие — смешиваем всю сцену одним слоем (дешевле, чем
   по слою на каждую вещь: у слотов, меняющих ширину каждый кадр, это главный источник рывков). */
.rk-stage--flat {
  mix-blend-mode: multiply;
}

.rk-item--flat-mixed {
  mix-blend-mode: multiply;
}

.rk-caption {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  margin: 12px auto 0;
  min-height: 34px;
  max-width: 100%;
  font-family: var(--font-main);
  text-align: center;
  color: #3a3a3a;
  text-decoration: none;
}

/* Кнопка под подписью, как «SEE AVAILABILITY» в ролике */
.rk-cta {
  display: block;
  width: fit-content;
  margin: 14px auto 0;
  padding: 7px 18px;
  border: 1px solid #1a1a1a;
  border-radius: 999px;
  font-family: var(--font-main);
  font-size: 10px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  text-decoration: none;
  color: #1a1a1a;
  transition: background 0.2s, color 0.2s;
}

.rk-cta:hover,
.rk-cta:focus-visible {
  background: #1a1a1a;
  color: #fff;
}

.rk-caption-name {
  max-width: 100%;
  font-size: 11px;
  letter-spacing: 0.02em;
  line-height: 1.5;
  /* в одну строку: иначе длинное название меняет высоту подписи, и всё ниже на странице прыгает */
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.rk-caption-price {
  display: flex;
  gap: 8px;
  align-items: baseline;
  font-size: 11px;
  letter-spacing: 0.02em;
}

.rk-caption-old {
  color: #7a7a7a;
  text-decoration: line-through;
}

.rk-caption-new {
  color: #1e6fd9;
  font-weight: 700;
}

@media (max-width: 1024px) {
  .rk { max-width: 760px; }
}

@media (max-width: 768px) {
  .rk { max-width: 520px; }
}

@media (max-width: 480px) {
  .rk { max-width: 100%; }
}
`;

if (typeof document !== 'undefined' && !document.getElementById(STYLE_ID)) {
  const styleTag = document.createElement('style');
  styleTag.id = STYLE_ID;
  styleTag.textContent = CSS;
  document.head.appendChild(styleTag);
}

// «Жёсткость» пружины выдвижения / поворота вещи, рад/с. Больше — быстрее и резче, меньше —
// медленнее и мягче. 10 даёт то же затухание, что в ролике-образце (≈ 0,7 с до полной остановки).
const SPRING_OMEGA = 10;
// Задержка перед выдвижением по наведению, мс: чтобы вещи не дёргались, если мышь просто
// пролетает над стойкой.
const HOVER_INTENT_MS = 60;
// Как часто сменяют друг друга вещи на устройствах без наведения (телефоны), мс.
const AUTOPLAY_MS = 2800;
// Сколько после касания автопрокрутка не трогает стойку, мс.
const PAUSE_AFTER_TOUCH_MS = 7000;
// Во сколько раз можно сузить вещь «сбоку» на узком экране, чтобы всё поместилось.
const MIN_SIDE_SCALE = 0.5;
// Самая узкая боковая вещь, в долях высоты: совсем тонкое фото сбоку чуть растягивается, иначе
// вещь на стойке превращается в «простыню» и ряд выглядит реже, чем в образце.
const MIN_SIDE_ASPECT = 0.16;
// Зазор между вещами, в долях высоты вещи.
const GAP = 0.035;
// Запасной вариант (одно фото): ширина боковой вещи от развёрнутой, её просвет и подъём.
const FLAT_SIDE_RATIO = 0.3;
const FLAT_SIDE_FILL = 0.8;
const FLAT_LIFT_PX = 50;

// Загруженные и декодированные картинки держим в памяти: иначе браузер выкидывает их из кэша
// декодирования, и первый показ ракурса на ходу анимации «подвисает» на разборе тяжёлого PNG.
const imageCache = new Map();

const loadAspect = (url) =>
  new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      imageCache.set(url, img);
      // декодируем заранее, в фоне, не задерживая показ стойки
      if (img.decode) img.decode().catch(() => {});
      resolve(img.naturalWidth / img.naturalHeight || 0.6);
    };
    img.onerror = () => resolve(0.6);
    img.src = url;
  });

// Пропорции (ширина / высота) всех ракурсов всех вещей. Пока фото не загрузились — null.
function useAspects(viewsList) {
  const key = viewsList.map((urls) => urls.join('\n')).join('\n\n');
  const [state, setState] = useState({ key: '', aspects: null });
  useEffect(() => {
    let cancelled = false;
    const lists = key.split('\n\n').map((part) => part.split('\n').filter(Boolean));
    Promise.all(lists.map((urls) => Promise.all(urls.map(loadAspect)))).then((aspects) => {
      if (!cancelled) setState({ key, aspects });
    });
    return () => {
      cancelled = true;
    };
  }, [key]);
  return state.key === key ? state.aspects : null;
}

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => Math.min(1, Math.max(0, v));
// Прозрачность ракурса j из n, когда вещь повёрнута на t (t = 0 — первый ракурс, t = n−1 — последний).
// Ракурсы лежат друг на друге (следующий — поверх предыдущего) и перетекают плавно: следующий
// проявляется сверху на всём отрезке вокруг середины между ракурсами (±swapHalf), а предыдущий
// остаётся непрозрачным, пока новый не проступит наполовину, и только потом гаснет. Поэтому
// вещь не «мигает» и не проваливается по прозрачности, а смена фото не заметна как скачок
// (раньше она занимала 6% хода и выглядела как резкая склейка двух разных силуэтов).
// Ширина перехода (в долях отрезка между соседними ракурсами). Много ракурсов — соседние фото почти
// одинаковы, и лучше всего линейно растворять их на всём отрезке. Мало (особенно 2–3) — силуэты
// заметно отличаются, и долгое растворение даёт «двоение», поэтому переход короче.
const swapHalf = (n) => (n >= 5 ? 0.5 : 0.3);
const smooth01 = (k) => {
  const c = clamp01(k);
  return c * c * (3 - 2 * c);
};
// Насколько ракурс j «проступил» поверх нижних (0 — не виден, 1 — виден полностью)
const viewIn = (t, j, half) => (j === 0 ? 1 : smooth01((t - (j - 0.5 - half)) / (2 * half)));
const viewOpacity = (t, j, n) => {
  const half = swapHalf(n);
  const above = j + 1 < n ? viewIn(t, j + 1, half) : 0; // насколько его перекрывает следующий
  return viewIn(t, j, half) * (1 - clamp01((above - 0.5) * 2));
};
// Шаг критически демпфированной пружины за dt секунд (точное решение, поэтому устойчив при любом
// dt, в том числе после «подвисшего» кадра). Возвращает новые [положение, скорость].
const springStep = (x, v, target, dt, omega) => {
  const d = x - target;
  const k = Math.exp(-omega * dt);
  const c = v + omega * d;
  return [target + (d + c * dt) * k, (v - omega * c * dt) * k];
};
// Когда пружину можно считать остановившейся
const SPRING_EPS_POS = 0.0004;
const SPRING_EPS_VEL = 0.004;

// Ширина слота при повороте. Нельзя просто идти по ширинам фото по очереди: кадры обрезаны
// неодинаково, и ширина «прыгает» (на 75° шире, чем на 60°), а на стыке фото скорость меняется
// рывком. Поэтому ширины сначала выравниваем так, чтобы они только росли от «сбоку» к «к зрителю»
// (концы остаются точными), и проводим через них гладкую монотонную кривую (кубический Эрмит,
// Fritsch–Carlson): без изломов и без «горбов».
function smoothWidthCurve(rawStops) {
  const n = rawStops.length;
  const first = rawStops[0];
  const last = rawStops[n - 1];
  // 1. по возможности монотонно: PAVA (усреднение нарушающих порядок соседей), концы закреплены
  const blocks = rawStops.map((v, j) => ({
    sum: j === 0 || j === n - 1 ? v * 1e6 : Math.min(Math.max(v, first), last),
    w: j === 0 || j === n - 1 ? 1e6 : 1,
  }));
  const merged = [];
  blocks.forEach((b) => {
    merged.push({ ...b, cnt: 1 });
    while (merged.length > 1) {
      const B = merged[merged.length - 1];
      const A = merged[merged.length - 2];
      if (A.sum / A.w <= B.sum / B.w) break;
      merged.splice(merged.length - 2, 2, { sum: A.sum + B.sum, w: A.w + B.w, cnt: A.cnt + B.cnt });
    }
  });
  const y = [];
  merged.forEach((b) => {
    for (let k = 0; k < b.cnt; k += 1) y.push(b.sum / b.w);
  });
  y[0] = first;
  y[n - 1] = last;
  // 2. наклоны Fritsch–Carlson (шаг по t равен 1)
  const delta = y.slice(1).map((v, j) => v - y[j]);
  const m = new Array(n).fill(0);
  for (let j = 1; j < n - 1; j += 1) {
    m[j] = delta[j - 1] * delta[j] <= 0 ? 0 : (2 * delta[j - 1] * delta[j]) / (delta[j - 1] + delta[j]);
  }
  m[0] = delta[0];
  m[n - 1] = delta[n - 2];
  return { y, m };
}

// Значение кривой в точке t (0 … n−1)
const evalWidthCurve = ({ y, m }, t) => {
  const j = Math.min(Math.max(Math.floor(t), 0), y.length - 2);
  const u = t - j;
  const u2 = u * u;
  const u3 = u2 * u;
  return (
    (2 * u3 - 3 * u2 + 1) * y[j] +
    (u3 - 2 * u2 + u) * m[j] +
    (-2 * u3 + 3 * u2) * y[j + 1] +
    (u3 - u2) * m[j + 1]
  );
};

// Размеры по ширине блока (width) и пропорциям вещей. Пропорции сняты с ролика-образца:
// группа занимает ≈ 3/4 перекладины, по краям остаются свободные концы трубы.
// Возвращает: H — высота вещи; stops[i][j] — ширина слота вещи i в ракурсе j в px
// (от «сбоку» до «к зрителю»); natural[i][j] — настоящий размер фото; gap; startX — отступ слева, чтобы группа стояла по центру.
function computeLayout(rawAspects, width) {
  const aspects = rawAspects.map((a) =>
    a.length > 1 ? [Math.max(a[0], MIN_SIDE_ASPECT), ...a.slice(1)] : a,
  );
  const n = aspects.length;
  const baseH = Math.round(Math.min(470, Math.max(230, width * 0.42)));
  const avail = width * 0.92;
  // ширины в долях высоты
  const cw = aspects.map((a) => (a.length > 1 ? a[0] : a[0] * FLAT_SIDE_RATIO));
  const ew = aspects.map((a) => a[a.length - 1]);
  const sumC = cw.reduce((s, v) => s + v, 0);
  const gaps = GAP * (n - 1);
  const need = (k, scale) => scale * (sumC - cw[k]) + ew[k] + gaps; // ширина ряда при активной k

  let H = baseH;
  let scale = 1;
  if (n > 1) {
    for (let k = 0; k < n; k += 1) {
      const room = avail / H - gaps - ew[k];
      scale = Math.min(scale, room / Math.max(sumC - cw[k], 0.0001));
    }
    if (scale < MIN_SIDE_SCALE) {
      scale = MIN_SIDE_SCALE;
      const worst = Math.max(...aspects.map((_, k) => need(k, scale)));
      H = Math.min(baseH, avail / worst);
    }
  }
  const totals = aspects.map((_, k) => need(k, scale) * H);
  const avgTotal = totals.reduce((s, v) => s + v, 0) / n;
  const stops = aspects.map((a, i) =>
    a.length > 1
      ? a.map((v, j) => (j === 0 ? v * H * scale : v * H))
      : [cw[i] * H * scale, ew[i] * H],
  );
  // Настоящая ширина каждого ракурса (без поправок): размер слоя-картинки на странице
  const natural = rawAspects.map((a) => a.map((v) => v * H));
  const curves = stops.map((st) => (st.length > 2 ? smoothWidthCurve(st) : null));
  return { H, gap: GAP * H, stops, curves, natural, startX: (width - avgTotal) / 2 };
}

/**
 * @param {Array} products — товары коллекции из API (id, name, price, discountPercent, images)
 */
export default function ProductRack({ products = [] }) {
  const count = products.length;
  const hasRack = count > 1; // блок отрисовывается только для 2+ вещей — от этого зависят эффекты
  const [active, setActive] = useState(0);
  const [width, setWidth] = useState(0);

  const viewsList = products.map(getRackViews);
  const aspects = useAspects(viewsList);
  const ready = aspects !== null && aspects.every((a) => a.length > 0);

  const rootRef = useRef(null);
  const stageRef = useRef(null);
  const itemEls = useRef([]);
  const cardEls = useRef([]);
  const layerEls = useRef([]); // layerEls.current[i][j] — ракурс j вещи i
  const wireEls = useRef([]);
  const shadowEls = useRef([]);
  const qRef = useRef([]); // 0 — вещь висит боком, 1 — развёрнута к зрителю (анимируется)
  const vRef = useRef([]); // скорость каждой вещи (для пружины)
  const targetRef = useRef([]); // куда стремится каждая вещь: 1 у выбранной, 0 у остальных
  const lastTickRef = useRef(0);
  const lastPointerRef = useRef({ x: -1e9, y: -1e9 });
  const layoutRef = useRef(null);
  const rafRef = useRef(0);
  const prevWidthRef = useRef(0);
  const currentRef = useRef(0);
  const hoverTimerRef = useRef(0);
  const visibleRef = useRef(true);
  const lastTouchRef = useRef(0);

  const reduceMotion =
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Есть ли у устройства мышь с наведением. Без неё (телефон) вещи листаются сами.
  const canHover =
    typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  const current = Math.min(active, Math.max(count - 1, 0));
  currentRef.current = current;
  const layout = ready && width > 0 ? computeLayout(aspects, width) : null;
  layoutRef.current = layout;

  // Ширина блока: от неё зависят все размеры.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const measure = () => setWidth(Math.round(el.getBoundingClientRect().width));
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasRack]);

  // Рисуем все вещи по текущим qRef: положение слота, ракурс, затемнение, подъём.
  const paintAll = () => {
    const L = layoutRef.current;
    if (!L) return;
    let x = L.startX;
    qRef.current.forEach((q, i) => {
      const item = itemEls.current[i];
      const card = cardEls.current[i];
      if (!item || !card) return;
      const layers = layerEls.current[i] ?? [];
      const stops = L.stops[i];
      const expanded = stops[stops.length - 1];
      const n = layers.length;
      // Ширина слота идёт по ракурсам: боком — узкая, под 45° — шире, к зрителю — самая широкая
      let w;
      if (n > 1) {
        const curve = L.curves[i];
        const t = q * (n - 1);
        if (curve) {
          w = evalWidthCurve(curve, t);
        } else {
          const j = Math.min(Math.floor(t), n - 2);
          w = lerp(stops[j], stops[j + 1], t - j);
        }
      } else {
        w = lerp(stops[0], stops[1], q);
      }

      // Слот двигаем transform'ом (без пересчёта раскладки), ширина нужна только для наведения
      item.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0)`;
      item.style.width = `${w.toFixed(2)}px`;
      // Развёрнутая вещь поверх соседей
      item.style.zIndex = String(Math.round(q * 100));
      x += w + L.gap;

      if (n > 1) {
        const t = q * (n - 1);
        card.style.width = `${w.toFixed(2)}px`;
        layers.forEach((layer, j) => {
          if (!layer) return;
          // Кадров может быть много (десятки): считаем только те, что сейчас видны, и «будим»
          // (прозрачность чуть выше нуля — браузер заранее растеризует слой, и первый показ
          // не подвисает) только ближайших соседей. Остальные оставляем невидимыми и нетронутыми.
          const o = viewOpacity(t, j, n);
          const next = o > 0.001 ? o : Math.abs(t - j) < 2.5 ? 0.002 : 0;
          if (next !== layer.__rkOpacity) {
            layer.__rkOpacity = next;
            layer.style.opacity = next.toFixed(3);
          }
          if (o > 0.001) {
            // Каждый ракурс растягиваем по ширине слота; сам слой остаётся неизменного размера
            layer.style.transform = `scaleX(${(w / L.natural[i][j]).toFixed(4)})`;
          }
        });
        const shadow = shadowEls.current[i];
        if (shadow) shadow.style.opacity = q.toFixed(3);
      } else {
        // Запасной вариант: плоская карточка, ширина слота = проекция при повороте
        const fill = FLAT_SIDE_FILL + (1 - FLAT_SIDE_FILL) * q;
        const angle = (Math.acos(Math.min(1, (w * fill) / expanded)) * 180) / Math.PI;
        card.style.width = `${expanded}px`;
        // сдвиг через transform, а не left: так на каждом кадре не пересчитывается раскладка
        card.style.transform = `translateX(${((w - expanded) / 2).toFixed(2)}px) translateZ(${(q * FLAT_LIFT_PX).toFixed(1)}px) rotateY(${angle.toFixed(2)}deg)`;
      }

      // Плечики вешалки: боком — тонкая палочка, к зрителю — на всю ширину плеч
      const wire = wireEls.current[i];
      if (wire) {
        const hangerW = Math.min(w, Math.max(6, expanded * 0.5 * q));
        wire.style.left = `${(w - hangerW) / 2}px`;
        wire.style.width = `${hangerW}px`;
      }
    });
  };

  // Двигаем вещи к новым целям. Цель можно менять в любой момент: пружина продолжает с текущей
  // скоростью, а не начинает заново. При первом показе / смене размера окна — без анимации.
  useLayoutEffect(() => {
    if (!hasRack || !ready || width === 0) return;
    const targets = Array.from({ length: count }, (_, i) => (i === current ? 1 : 0));
    const resized = prevWidthRef.current !== width;
    prevWidthRef.current = width;
    targetRef.current = targets;

    if (resized || reduceMotion || qRef.current.length !== count) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
      qRef.current = targets.slice();
      vRef.current = targets.map(() => 0);
      paintAll();
      return;
    }
    if (rafRef.current) return; // цикл уже идёт и сам подхватит новые цели

    lastTickRef.current = performance.now();
    const tick = (now) => {
      // dt ограничен: после сворачивания вкладки не должно быть «прыжка»
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTickRef.current) / 1000));
      lastTickRef.current = now;
      let moving = false;
      const q = qRef.current.slice();
      const v = vRef.current.slice();
      for (let i = 0; i < q.length; i += 1) {
        const goal = targetRef.current[i] ?? 0;
        const [nq, nv] = springStep(q[i], v[i] ?? 0, goal, dt, SPRING_OMEGA);
        if (Math.abs(nq - goal) < SPRING_EPS_POS && Math.abs(nv) < SPRING_EPS_VEL) {
          q[i] = goal;
          v[i] = 0;
        } else {
          q[i] = nq;
          v[i] = nv;
          moving = true;
        }
      }
      qRef.current = q;
      vRef.current = v;
      paintAll();
      rafRef.current = moving ? requestAnimationFrame(tick) : 0;
    };
    rafRef.current = requestAnimationFrame(tick);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasRack, ready, width, count, current, reduceMotion]);

  // Остановить цикл анимации при уходе со страницы
  useEffect(
    () => () => {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    },
    [],
  );

  // На экране ли стойка (за кадром автопрокрутка не нужна).
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(([entry]) => {
      visibleRef.current = entry.isIntersecting;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasRack]);

  // Автопрокрутка — только там, где нет наведения (телефоны). Пауза после касания.
  useEffect(() => {
    if (!hasRack || canHover || reduceMotion) return undefined;
    const id = setInterval(() => {
      if (!visibleRef.current || document.hidden) return;
      if (Date.now() - lastTouchRef.current < PAUSE_AFTER_TOUCH_MS) return;
      setActive((a) => (a + 1) % count);
    }, AUTOPLAY_MS);
    return () => clearInterval(id);
  }, [hasRack, count, canHover, reduceMotion]);

  useEffect(() => () => clearTimeout(hoverTimerRef.current), []);

  // Из одной вещи стойки не получится — для неё обычной карточки в сетке достаточно.
  if (!hasRack) return null;

  const allFlat = viewsList.every((views) => views.length <= 1);

  const activeProduct = products[current];
  const activePrice = getDiscountedPrice(activeProduct.price, activeProduct.discountPercent ?? 0);
  const hasDiscount = (activeProduct.discountPercent ?? 0) > 0;

  const pick = (index) => {
    lastTouchRef.current = Date.now();
    setActive(index);
  };

  return (
    <section ref={rootRef} className="rk" aria-label="Витрина коллекции">
      <div
        ref={stageRef}
        className={allFlat ? 'rk-stage rk-stage--flat' : 'rk-stage'}
        style={{ height: layout ? Math.round(layout.H) + 18 : 0 }}
      >
        <div className="rk-rail" aria-hidden="true" />

        {layout &&
          products.map((product, index) => {
            const views = viewsList[index];
            layerEls.current[index] = [];
            return (
              <Link
                key={product.id}
                ref={(el) => {
                  itemEls.current[index] = el;
                }}
                className={
                  views.length > 1 ? 'rk-item' : allFlat ? 'rk-item' : 'rk-item rk-item--flat-mixed'
                }
                to={`/product/${product.id}`}
                aria-label={product.name}
                onPointerMove={(e) => {
                  // Мышь: вещь выдвигается по наведению (с небольшой задержкой). Реагируем только на
                  // настоящее движение мыши: когда слоты едут, под неподвижным курсором оказываются
                  // соседи, и браузер шлёт «наведение» сам — без этой проверки стойка начинала
                  // перескакивать с вещи на вещь без участия руки.
                  if (e.pointerType !== 'mouse') return;
                  const last = lastPointerRef.current;
                  if (Math.abs(e.clientX - last.x) < 2 && Math.abs(e.clientY - last.y) < 2) return;
                  lastPointerRef.current = { x: e.clientX, y: e.clientY };
                  clearTimeout(hoverTimerRef.current);
                  if (index === currentRef.current) return;
                  hoverTimerRef.current = setTimeout(() => pick(index), HOVER_INTENT_MS);
                }}
                onPointerLeave={() => clearTimeout(hoverTimerRef.current)}
                onFocus={() => pick(index)}
                onClick={(e) => {
                  // Касание по боковой вещи только выдвигает её, открывается она вторым касанием
                  if (index !== currentRef.current) {
                    e.preventDefault();
                    pick(index);
                  }
                }}
              >
                <span className="rk-hook" aria-hidden="true" />
                <svg
                  ref={(el) => {
                    wireEls.current[index] = el;
                  }}
                  className="rk-wire"
                  viewBox="0 0 100 11"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <polyline
                    points="0,11 50,1 100,11"
                    fill="none"
                    stroke="#3d3d3d"
                    strokeWidth="2"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
                <span
                  ref={(el) => {
                    cardEls.current[index] = el;
                  }}
                  className={views.length > 1 ? 'rk-card' : 'rk-card rk-card--flat'}
                >
                  {views.length > 1 && (
                    <span
                      ref={(el) => {
                        shadowEls.current[index] = el;
                      }}
                      className="rk-shadow"
                      aria-hidden="true"
                    />
                  )}
                  {views.map((url, j) => {
                    const nat = layout.natural[index][j];
                    return (
                      <span
                        key={url}
                        ref={(el) => {
                          layerEls.current[index][j] = el;
                        }}
                        className="rk-layer"
                        style={{
                          backgroundImage: `url(${url})`,
                          ...(views.length > 1 ? { width: nat, marginLeft: -nat / 2 } : null),
                        }}
                      />
                    );
                  })}
                </span>
              </Link>
            );
          })}
      </div>

      <Link className="rk-caption" to={`/product/${activeProduct.id}`} aria-live="polite">
        <span className="rk-caption-name">{activeProduct.name}</span>
        <span className="rk-caption-price">
          {hasDiscount && <span className="rk-caption-old">{formatPrice(activeProduct.price)}</span>}
          <span className={hasDiscount ? 'rk-caption-new' : undefined}>
            {formatPrice(activePrice)}
          </span>
        </span>
      </Link>

      <Link className="rk-cta" to={`/product/${activeProduct.id}`}>
        Смотреть наличие
      </Link>
    </section>
  );
}