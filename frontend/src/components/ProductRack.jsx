import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatPrice, getDiscountedPrice } from '../utils/pricing';

// «Стойка с вешалками» — витрина товаров коллекции.
// Все товары висят в ряд на перекладине, повёрнутые ребром (узкими полосками). По очереди
// один из них «разворачивается» лицом к зрителю: его слот растёт, соседи раздвигаются и
// сжимаются, а прежний активный снова становится ребром. Крутится сам, пока на него не
// навели мышь / не коснулись; по клику на узкую полоску товар выходит вперёд, по клику на
// развёрнутый — открывается карточка товара.
//
// Как устроена анимация: у каждого слота .rk-item есть left/width в пикселях, внутри лежит
// «карточка» .rk-card постоянной ширины (как у активного товара), сжатая через scaleX
// ровно до ширины слота. И ширина слота, и scaleX меняются с одной длительностью и одним
// easing, поэтому карточка всё время в точности заполняет слот — выглядит как поворот ребром.
// Все размеры считаем в JS (computeLayout) по измеренной ширине блока.
//
// Стили вставляются в <head> один раз при загрузке модуля — так же, как у ProductCard.

const STYLE_ID = 'product-rack-styles';

const CSS = `
.rk {
  width: 100%;
  max-width: 620px;
  margin: 24px auto 0;
  -webkit-tap-highlight-color: transparent;
}

.rk-stage {
  position: relative;
  width: 100%;
}

/* Перекладина */
.rk-rail {
  position: absolute;
  top: 6px;
  left: 0;
  right: 0;
  height: 7px;
  border-radius: 4px;
  background: linear-gradient(to bottom, #f6f6f6 0%, #b9b9b9 45%, #7d7d7d 100%);
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.8);
}

.rk-rail::before,
.rk-rail::after {
  content: '';
  position: absolute;
  top: -3px;
  width: 7px;
  height: 13px;
  border-radius: 2px;
  background: linear-gradient(to right, #e4e4e4, #8a8a8a);
}

.rk-rail::before {
  left: -2px;
}

.rk-rail::after {
  right: -2px;
}

/* Слот одного товара: двигается и меняет ширину по перекладине */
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
  transform-origin: 50% 8px;
  transition: left 0.7s cubic-bezier(0.65, 0, 0.35, 1),
    width 0.7s cubic-bezier(0.65, 0, 0.35, 1);
}

.rk-item:focus-visible {
  outline: 2px dotted #0a1f6b;
  outline-offset: 2px;
}

/* После разворота вешалка слегка покачивается */
.rk-item.is-active {
  animation: rk-swing 1.1s ease-out 0.35s;
}

@keyframes rk-swing {
  0% { transform: rotate(0deg); }
  25% { transform: rotate(2.2deg); }
  55% { transform: rotate(-1.4deg); }
  80% { transform: rotate(0.6deg); }
  100% { transform: rotate(0deg); }
}

/* Крючок и плечики вешалки */
.rk-hook {
  position: absolute;
  top: 2px;
  left: 50%;
  width: 9px;
  height: 9px;
  margin-left: -4.5px;
  border: 2px solid #6e6e6e;
  border-bottom-color: transparent;
  border-radius: 50%;
}

.rk-bar {
  position: absolute;
  top: 14px;
  left: 0;
  right: 0;
  height: 3px;
  border-radius: 2px;
  background: #6e6e6e;
}

/* Карточка товара: ширина всегда как у развёрнутого, до ширины слота сжимается scaleX */
.rk-card {
  position: absolute;
  top: 18px;
  bottom: 0;
  left: 50%;
  border: 2px solid #6b6b6b;
  border-radius: 2px;
  background-color: #c7c7c7;
  background-size: cover;
  background-position: center;
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.35);
  transform-origin: 50% 0;
  filter: brightness(0.7);
  transition: transform 0.7s cubic-bezier(0.65, 0, 0.35, 1), filter 0.7s ease;
}

.rk-item.is-active .rk-card {
  filter: none;
}

.rk-item:not(.is-active):hover .rk-card {
  filter: brightness(0.9);
}

.rk-caption {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  margin-top: 12px;
  min-height: 38px;
  font-family: var(--font-main);
  text-align: center;
  color: #1a1a1a;
  text-decoration: none;
}

.rk-caption-name {
  font-size: 12px;
  letter-spacing: 0.02em;
  line-height: 1.5;
}

.rk-caption-price {
  display: flex;
  gap: 8px;
  align-items: baseline;
  font-size: 12px;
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

/* Без анимации: при изменении размера окна и если в системе включено «уменьшить движение» */
.rk-stage.is-instant .rk-item,
.rk-stage.is-instant .rk-card {
  transition: none;
}

@media (prefers-reduced-motion: reduce) {
  .rk-item,
  .rk-card {
    transition: none;
  }
  .rk-item.is-active {
    animation: none;
  }
}

/* Те же ширины, что у сеток товаров на страницах коллекций */
@media (max-width: 1024px) {
  .rk { max-width: 520px; }
}

@media (max-width: 768px) {
  .rk { max-width: 420px; }
}

@media (max-width: 480px) {
  .rk { max-width: 100%; }
  .rk-caption-name,
  .rk-caption-price { font-size: 11px; }
}
`;

if (typeof document !== 'undefined' && !document.getElementById(STYLE_ID)) {
  const styleTag = document.createElement('style');
  styleTag.id = STYLE_ID;
  styleTag.textContent = CSS;
  document.head.appendChild(styleTag);
}

// Как часто вешалки сменяют друг друга, мс (сама смена занимает ~0.7 с).
const AUTOPLAY_MS = 2600;
// Сколько после ручного выбора автопрокрутка не трогает стойку, мс.
const PAUSE_AFTER_TOUCH_MS = 7000;
// Ширина «ребра» одного товара не больше этого значения, px — чтобы при 3–4 товарах не разъезжались.
const MAX_NARROW_PX = 44;
// Высота зоны над карточкой (перекладина, крючок, плечики), px — совпадает с .rk-card { top }.
const HANGER_PX = 18;

// Размеры по ширине блока (width) и числу товаров: высота карточки, ширина развёрнутого товара
// и узкого, отступ слева, чтобы группа стояла по центру перекладины.
function computeLayout(width, count) {
  const height = Math.round(Math.min(340, Math.max(200, width * 0.62)));
  const activeW = Math.round(Math.min(height * 0.8, width * 0.6));
  const narrow = count > 1 ? Math.min(MAX_NARROW_PX, (width - activeW) / (count - 1)) : 0;
  const total = activeW + narrow * (count - 1);
  return { height, activeW, narrow, startX: (width - total) / 2 };
}

// Позиция и ширина слота i, когда развёрнут товар с индексом active.
function slotRect(layout, index, active) {
  const { activeW, narrow, startX } = layout;
  const isActive = index === active;
  const x = startX + index * narrow + (index > active ? activeW - narrow : 0);
  return { x, w: isActive ? activeW : narrow, isActive };
}

/**
 * @param {Array} products — товары коллекции из API (id, name, price, discountPercent, images)
 */
export default function ProductRack({ products = [] }) {
  const count = products.length;
  const hasRack = count > 1; // блок отрисовывается только для 2+ товаров — от этого зависят эффекты
  const [active, setActive] = useState(0);
  const [width, setWidth] = useState(0);
  const [instant, setInstant] = useState(false);

  const rootRef = useRef(null);
  const stageRef = useRef(null);
  const hoverRef = useRef(false);
  const visibleRef = useRef(true);
  const lastTouchRef = useRef(0);
  const instantTimerRef = useRef(null);

  const reduceMotion =
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Ширина блока: от неё зависят все размеры. При изменении окна на миг отключаем transition,
  // чтобы слоты не «плыли» за размером окна.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const measure = (animate) => {
      const next = Math.round(el.getBoundingClientRect().width);
      setWidth((prev) => {
        if (prev !== next && animate) {
          setInstant(true);
          clearTimeout(instantTimerRef.current);
          instantTimerRef.current = setTimeout(() => setInstant(false), 120);
        }
        return next;
      });
    };
    measure(false);
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => measure(true));
    observer.observe(el);
    return () => {
      observer.disconnect();
      clearTimeout(instantTimerRef.current);
    };
  }, [hasRack]);

  // Стойку листаем, только пока она на экране (иначе анимация крутится впустую).
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(([entry]) => {
      visibleRef.current = entry.isIntersecting;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasRack]);

  // Автопрокрутка по кругу. Стоит на паузе: при наведении мыши, после ручного выбора,
  // когда вкладка в фоне и при «уменьшить движение» в системе.
  useEffect(() => {
    if (count < 2 || reduceMotion) return undefined;
    const id = setInterval(() => {
      if (hoverRef.current || !visibleRef.current || document.hidden) return;
      if (Date.now() - lastTouchRef.current < PAUSE_AFTER_TOUCH_MS) return;
      setActive((a) => (a + 1) % count);
    }, AUTOPLAY_MS);
    return () => clearInterval(id);
  }, [count, reduceMotion]);

  // Из одного товара стойки не получится — для него обычной карточки в сетке достаточно.
  if (count < 2) return null;

  const current = Math.min(active, count - 1);
  const layout = computeLayout(width, count);
  const activeProduct = products[current];
  const activePrice = getDiscountedPrice(activeProduct.price, activeProduct.discountPercent ?? 0);
  const hasDiscount = (activeProduct.discountPercent ?? 0) > 0;

  const pick = (index) => {
    lastTouchRef.current = Date.now();
    setActive(index);
  };

  return (
    <section
      ref={rootRef}
      className="rk"
      aria-label="Витрина коллекции"
      onMouseEnter={() => {
        hoverRef.current = true;
      }}
      onMouseLeave={() => {
        hoverRef.current = false;
      }}
      onPointerDown={() => {
        lastTouchRef.current = Date.now();
      }}
    >
      <div
        ref={stageRef}
        className={`rk-stage${instant || reduceMotion ? ' is-instant' : ''}`}
        style={{ height: layout.height + HANGER_PX }}
      >
        <div className="rk-rail" aria-hidden="true" />

        {width > 0 &&
          products.map((product, index) => {
            const { x, w, isActive } = slotRect(layout, index, current);
            const image = product.images?.[0];
            const slotStyle = { left: x, width: w };
            const inner = (
              <>
                <span className="rk-hook" aria-hidden="true" />
                <span className="rk-bar" aria-hidden="true" />
                <span
                  className="rk-card"
                  style={{
                    width: layout.activeW,
                    transform: `translateX(-50%) scaleX(${w / layout.activeW})`,
                    backgroundImage: image ? `url(${image})` : undefined,
                  }}
                />
              </>
            );

            // Развёрнутый товар — ссылка на карточку, узкие — кнопки «выдвинуть вперёд»
            return isActive ? (
              <Link
                key={product.id}
                className="rk-item is-active"
                style={slotStyle}
                to={`/product/${product.id}`}
                aria-label={product.name}
              >
                {inner}
              </Link>
            ) : (
              <button
                key={product.id}
                type="button"
                className="rk-item"
                style={slotStyle}
                aria-label={`Показать: ${product.name}`}
                onClick={() => pick(index)}
              >
                {inner}
              </button>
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
    </section>
  );
}
