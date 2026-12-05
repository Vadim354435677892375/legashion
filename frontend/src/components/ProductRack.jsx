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
// ракурсов меняются синхронно, поэтому вещи не наезжают друг на друга.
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

/* Студийное фото на белом фоне: «умножаем» на фон страницы — белое исчезает */
.rk-item--flat {
  mix-blend-mode: multiply;
}

.rk-caption {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  margin: 12px auto 0;
  min-height: 34px;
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
  font-size: 11px;
  letter-spacing: 0.02em;
  line-height: 1.5;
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

// Сколько длится выдвижение / поворот вещи, мс.
const MOVE_MS = 650;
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

const loadAspect = (url) =>
  new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth / img.naturalHeight || 0.6);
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
// Прозрачность ракурса j, когда вещь повёрнута на t (t = 0 — первый ракурс, t = n−1 — последний).
// Каждый ракурс виден только возле своего угла, а на полпути к соседнему меняется на него за
// короткую долю хода: снизу ничего не остаётся, поэтому вещь не «двоится». Пара соседних
// ракурсов в сумме всегда даёт 1, так что в момент смены нет ни провала, ни вспышки.
const SWAP_HALF = 0.03;
const viewOpacity = (t, j) => {
  const k = clamp01((Math.abs(t - j) - (0.5 - SWAP_HALF)) / (2 * SWAP_HALF));
  return 1 - k * k * (3 - 2 * k);
};
// Мягкое разгон-торможение без резкого «рывка» в середине
const easeInOut = (p) => (1 - Math.cos(Math.PI * p)) / 2;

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
  return { H, gap: GAP * H, stops, natural, startX: (width - avgTotal) / 2 };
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
        const t = q * (n - 1);
        const j = Math.min(Math.floor(t), n - 2);
        w = lerp(stops[j], stops[j + 1], t - j);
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
          // Каждый ракурс растягиваем по ширине слота; сам слой остаётся неизменного размера
          layer.style.transform = `scaleX(${(w / L.natural[i][j]).toFixed(4)})`;
          layer.style.opacity = viewOpacity(t, j).toFixed(3);
        });
        const shadow = shadowEls.current[i];
        if (shadow) shadow.style.opacity = q.toFixed(3);
      } else {
        // Запасной вариант: плоская карточка, ширина слота = проекция при повороте
        const fill = FLAT_SIDE_FILL + (1 - FLAT_SIDE_FILL) * q;
        const angle = (Math.acos(Math.min(1, (w * fill) / expanded)) * 180) / Math.PI;
        card.style.width = `${expanded}px`;
        card.style.left = `${(w - expanded) / 2}px`;
        card.style.transform = `translateZ(${(q * FLAT_LIFT_PX).toFixed(1)}px) rotateY(${angle.toFixed(2)}deg)`;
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

  // Двигаем вещи к новым целям: плавно, а при первом показе / смене размера окна — сразу.
  useLayoutEffect(() => {
    if (!hasRack || !ready || width === 0) return undefined;
    const targets = Array.from({ length: count }, (_, i) => (i === current ? 1 : 0));
    const resized = prevWidthRef.current !== width;
    prevWidthRef.current = width;
    cancelAnimationFrame(rafRef.current);

    if (resized || reduceMotion || qRef.current.length !== count) {
      qRef.current = targets;
      paintAll();
      return undefined;
    }

    const from = qRef.current.slice();
    const startedAt = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - startedAt) / MOVE_MS);
      const e = easeInOut(p);
      qRef.current = targets.map((t, i) => lerp(from[i], t, e));
      paintAll();
      if (p < 1) rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafRef.current);
  }, [hasRack, ready, width, count, current, reduceMotion]);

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
        className="rk-stage"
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
                className={views.length > 1 ? 'rk-item' : 'rk-item rk-item--flat'}
                to={`/product/${product.id}`}
                aria-label={product.name}
                onPointerEnter={(e) => {
                  // Мышь: вещь выдвигается по наведению (с небольшой задержкой)
                  if (e.pointerType !== 'mouse') return;
                  clearTimeout(hoverTimerRef.current);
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