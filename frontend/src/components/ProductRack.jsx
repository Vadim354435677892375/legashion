import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatPrice, getDiscountedPrice } from '../utils/pricing';

// «Стойка с вешалками» — витрина товаров коллекции.
// Все вещи висят на перекладине в ряд, повёрнутые боком (видны узкой полоской). Наводишь
// курсор на вещь — она поворачивается лицом к зрителю и выдвигается вперёд: её слот
// растёт, соседи раздвигаются и остаются висеть боком. Клик по развёрнутой вещи открывает
// карточку товара. На телефоне (где нет наведения) вещь выдвигается по касанию, а стойка
// ещё и сама листает вещи, пока с ней не взаимодействуют.
//
// Как устроена анимация. Для каждой вещи считаем слот (x, w) на перекладине. Карточка с
// фото в слоте — плоская картинка постоянной ширины A (как у развёрнутой вещи), которую мы
// поворачиваем вокруг вертикальной оси (rotateY) в перспективе. Угол выбираем так, чтобы
// проекция ровно заполняла слот: cos(угол) = ширина слота / A. Поэтому слот и поворот
// анимируем вместе, покадрово (requestAnimationFrame): у обычной CSS-анимации угол и
// ширина менялись бы по-разному и вещи наезжали бы друг на друга.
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

/* Слот одной вещи: положение и ширину задаёт JS */
.rk-item {
  position: absolute;
  top: 0;
  bottom: 0;
  display: block;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  cursor: pointer;
  text-decoration: none;
  /* перспектива у каждой вещи своя и симметричная — боковые вещи слева и справа выглядят одинаково */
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

/* Вещь: фото без рамки и подложки, как на витрине; поворачивается вокруг вертикальной оси */
.rk-card {
  position: absolute;
  top: 18px;
  bottom: 0;
  left: 0;
  background-repeat: no-repeat;
  background-size: contain;
  background-position: center top;
  transform-origin: 50% 0;
  will-change: transform, filter;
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
const MOVE_MS = 520;
// Задержка перед выдвижением по наведению, мс: чтобы вещи не дёргались, если мышь просто
// пролетает над стойкой.
const HOVER_INTENT_MS = 60;
// Как часто сменяют друг друга вещи на устройствах без наведения (телефоны), мс.
const AUTOPLAY_MS = 2800;
// Сколько после касания автопрокрутка не трогает стойку, мс.
const PAUSE_AFTER_TOUCH_MS = 7000;
// Ширина боковой вещи не больше такой доли от развёрнутой — чтобы при 3–4 вещах не разъезжались.
// В ролике-образце боковые вещи ≈ 0,3 от развёрнутой: тонкие плотные «корешки».
const MAX_NARROW_RATIO = 0.3;
// Боковая вещь занимает только эту долю своего слота (остальное — просвет между вешалками).
const SIDE_FILL = 0.8;
// Насколько развёрнутая вещь выдвигается к зрителю (px по оси Z).
const LIFT_PX = 50;

// Размеры по ширине блока (width) и числу вещей: высота, ширина развёрнутой вещи и боковой,
// отступ слева, чтобы группа стояла по центру перекладины.
// Пропорции сняты с ролика-образца: на широком экране развёрнутая вещь ≈ 27% перекладины,
// высота ≈ 1,5 её ширины, а вся группа занимает ≈ 3/4 перекладины — по краям остаются
// свободные концы трубы. На узком экране доля развёрнутой вещи растёт до 50%.
function computeLayout(width, count) {
  const frac = Math.min(0.5, Math.max(0.27, 0.27 + (900 - width) * 0.00042));
  const height = Math.round(Math.min(470, Math.max(230, width * 0.42)));
  const activeW = Math.round(Math.min(height * 0.78, width * frac));
  const narrow =
    count > 1 ? Math.min(activeW * MAX_NARROW_RATIO, (width * 0.9 - activeW) / (count - 1)) : 0;
  const total = activeW + narrow * (count - 1);
  return { height, activeW, narrow, startX: (width - total) / 2 };
}

// Позиция и ширина слота index, когда развёрнута вещь с индексом active.
function slotRect(layout, index, active) {
  const { activeW, narrow, startX } = layout;
  return {
    x: startX + index * narrow + (index > active ? activeW - narrow : 0),
    w: index === active ? activeW : narrow,
  };
}

const easeInOut = (p) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2);

/**
 * @param {Array} products — товары коллекции из API (id, name, price, discountPercent, images)
 */
export default function ProductRack({ products = [] }) {
  const count = products.length;
  const hasRack = count > 1; // блок отрисовывается только для 2+ вещей — от этого зависят эффекты
  const [active, setActive] = useState(0);
  const [width, setWidth] = useState(0);

  const rootRef = useRef(null);
  const stageRef = useRef(null);
  const itemEls = useRef([]);
  const cardEls = useRef([]);
  const wireEls = useRef([]);
  const slotsRef = useRef([]); // текущие (анимируемые) {x, w} каждого слота
  const layoutRef = useRef(computeLayout(0, count));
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
  const layout = computeLayout(width, count);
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

  // Рисуем все вещи по текущим slotsRef: положение слота, поворот, затемнение, подъём.
  const paintAll = () => {
    const { activeW, narrow } = layoutRef.current;
    const span = Math.max(1, activeW - narrow);
    slotsRef.current.forEach((slot, i) => {
      const item = itemEls.current[i];
      const card = cardEls.current[i];
      if (!item || !card || !slot) return;

      // q: 0 — вещь висит боком, 1 — развёрнута лицом
      const q = Math.min(1, Math.max(0, (slot.w - narrow) / span));
      // Боковая вещь занимает не весь слот, а SIDE_FILL от него — между вешалками просвет
      const fill = SIDE_FILL + (1 - SIDE_FILL) * q;
      const projected = slot.w * fill;
      const angle = (Math.acos(Math.min(1, projected / activeW)) * 180) / Math.PI;

      item.style.left = `${slot.x}px`;
      item.style.width = `${slot.w}px`;
      // Развёрнутая вещь поверх соседей: чем шире слот, тем выше
      item.style.zIndex = String(Math.round(slot.w));

      card.style.width = `${activeW}px`;
      card.style.left = `${(slot.w - activeW) / 2}px`;
      card.style.transform = `translateZ(${(q * LIFT_PX).toFixed(1)}px) rotateY(${angle.toFixed(2)}deg)`;
      const dark = (0.86 + 0.14 * q).toFixed(3);
      card.style.filter =
        q > 0.02
          ? `brightness(${dark}) drop-shadow(0 ${(10 * q).toFixed(1)}px ${(12 * q).toFixed(1)}px rgba(0,0,0,${(0.3 * q).toFixed(2)}))`
          : `brightness(${dark})`;

      // Плечики вешалки — уже самой вещи, по центру слота
      const wire = wireEls.current[i];
      if (wire) {
        const hangerW = projected * 0.5;
        wire.style.left = `${(slot.w - hangerW) / 2}px`;
        wire.style.width = `${hangerW}px`;
      }
    });
  };

  // Двигаем слоты к новым целям: плавно, а при первом показе / смене размера окна — сразу.
  useLayoutEffect(() => {
    if (!hasRack || width === 0) return undefined;
    const targets = Array.from({ length: count }, (_, i) => slotRect(layoutRef.current, i, current));
    const resized = prevWidthRef.current !== width;
    prevWidthRef.current = width;
    cancelAnimationFrame(rafRef.current);

    if (resized || reduceMotion || slotsRef.current.length !== targets.length) {
      slotsRef.current = targets;
      paintAll();
      return undefined;
    }

    const from = slotsRef.current.map((s) => ({ ...s }));
    const startedAt = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - startedAt) / MOVE_MS);
      const e = easeInOut(p);
      slotsRef.current = targets.map((t, i) => ({
        x: from[i].x + (t.x - from[i].x) * e,
        w: from[i].w + (t.w - from[i].w) * e,
      }));
      paintAll();
      if (p < 1) rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafRef.current);
  }, [hasRack, width, count, current, reduceMotion]);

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
      <div ref={stageRef} className="rk-stage" style={{ height: layout.height + 18 }}>
        <div className="rk-rail" aria-hidden="true" />

        {width > 0 &&
          products.map((product, index) => {
            const image = product.images?.[0];
            return (
              <Link
                key={product.id}
                ref={(el) => {
                  itemEls.current[index] = el;
                }}
                className="rk-item"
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
                  className="rk-card"
                  style={{ backgroundImage: image ? `url(${image})` : undefined }}
                />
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