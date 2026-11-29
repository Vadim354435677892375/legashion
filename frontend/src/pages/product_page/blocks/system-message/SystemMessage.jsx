import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatPrice } from '../../../../utils/pricing';
import { pickSize, chartSizes, HEIGHT_RANGE, WEIGHT_RANGE } from '../../../../utils/sizeAdvisor';
import './SystemMessage.css';

// Окно выбора размера в стиле классического Windows.
// Вместо системного <select> (на телефоне он открывает неоформленный нативный список)
// показываем своё окно с крупными кнопками-плитками — удобно нажимать пальцем.
// Рендерится через портал в <body>, чтобы `overflow: hidden` родителя его не обрезал.
// sizes — размеры конкретного товара (product.sizes с бэкенда), а не фиксированный список.
// stock — { S: 3, M: 0 }: размер с 0 остатком недоступен (серая плитка).
// sizeChart — { S: { heightMin, heightMax, weightMin, weightMax } }: диапазоны из админки для подбора по росту и весу.
function SizePicker({ sizes, stock, sizeChart, value, onSelect, onClose }) {
  // Кнопка «подобрать размер» есть, только если админ заполнил таблицу размеров у товара
  const canFind = chartSizes(sizeChart, sizes).length > 0;
  const activeRef = useRef(null);
  const heightRef = useRef(null);
  // Два режима окна: плитки размеров и форма «подобрать размер по росту и весу»
  const [finderOpen, setFinderOpen] = useState(false);
  const [height, setHeight] = useState('');
  const [weight, setWeight] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState(null); // { recommended, pick }

  useEffect(() => {
    if (finderOpen) heightRef.current?.focus();
    else activeRef.current?.focus();
  }, [finderOpen]);

  const onFind = (e) => {
    e.preventDefault();
    const h = Number(height.replace(',', '.'));
    const w = Number(weight.replace(',', '.'));
    if (!(h >= HEIGHT_RANGE.min && h <= HEIGHT_RANGE.max)) {
      setError(`Рост — от ${HEIGHT_RANGE.min} до ${HEIGHT_RANGE.max} см`);
      setResult(null);
      return;
    }
    if (!(w >= WEIGHT_RANGE.min && w <= WEIGHT_RANGE.max)) {
      setError(`Вес — от ${WEIGHT_RANGE.min} до ${WEIGHT_RANGE.max} кг`);
      setResult(null);
      return;
    }
    setError('');
    setResult(pickSize(h, w, sizeChart, sizes, stock));
  };

  useEffect(() => {

    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);

    // Блокируем прокрутку страницы под открытым окном
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  return createPortal(
    <div className="sizepicker-overlay" onMouseDown={onClose}>
      <div
        className="sizepicker"
        role="dialog"
        aria-modal="true"
        aria-label="Выбор размера"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="sysmsg-titlebar">
          <span className="sysmsg-title">{finderOpen && canFind ? 'Подобрать размер' : 'Выберите размер'}</span>
          <button type="button" className="sysmsg-close" aria-label="Закрыть" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="sizepicker-body">
          {finderOpen && canFind ? (
            <form className="sizefinder" onSubmit={onFind} noValidate>
              <div className="sizefinder-fields">
                <label className="sizefinder-field">
                  <span>рост, см</span>
                  <input
                    ref={heightRef}
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={3}
                    placeholder="175"
                    value={height}
                    onChange={(e) => {
                      setHeight(e.target.value.replace(/[^\d]/g, ''));
                      setResult(null);
                    }}
                  />
                </label>
                <label className="sizefinder-field">
                  <span>вес, кг</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    maxLength={5}
                    placeholder="70"
                    value={weight}
                    onChange={(e) => {
                      setWeight(e.target.value.replace(/[^\d.,]/g, ''));
                      setResult(null);
                    }}
                  />
                </label>
              </div>

              {error && <p className="sizefinder-error" role="alert">{error}</p>}

              {result && (
                <div className="sizefinder-result" role="status">
                  <p>
                    {result.exact ? 'Вам подойдёт размер ' : 'Ближе всего к вашим параметрам — размер '}
                    <b>{result.recommended}</b>
                  </p>
                  {result.pick === null ? (
                    <p className="sizefinder-note">Подходящих размеров сейчас нет в наличии</p>
                  ) : (
                    <>
                      {result.pick !== result.recommended && (
                        <p className="sizefinder-note">
                          Размера {result.recommended} сейчас нет в наличии, ближайший — <b>{result.pick}</b>
                        </p>
                      )}
                      <button
                        type="button"
                        className="sizefinder-pick"
                        onClick={() => onSelect(result.pick)}
                      >
                        выбрать {result.pick}
                      </button>
                    </>
                  )}
                </div>
              )}

              <p className="sizefinder-hint">
                Подбор ориентировочный: если сомневаетесь между двумя размерами, берите больший.
              </p>

              <button type="submit" className="sizefinder-submit">
                подобрать
              </button>
              <button type="button" className="sizepicker-cancel" onClick={() => setFinderOpen(false)}>
                назад
              </button>
            </form>
          ) : (
          <>
          <div className="sizepicker-grid" role="radiogroup" aria-label="Размер">
            {sizes.map((s) => {
              const left = stock[s] ?? 0;
              return (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={s === value}
                  ref={s === value ? activeRef : null}
                  className={`sizepicker-tile${s === value ? ' is-active' : ''}${left === 0 ? ' is-soldout' : ''}`}
                  disabled={left === 0}
                  onClick={() => onSelect(s)}
                >
                  <span className="sizepicker-tile-size">{s}</span>
                </button>
              );
            })}
          </div>
          {canFind && (
            <button type="button" className="sizepicker-find" onClick={() => setFinderOpen(true)}>
              подобрать размер
            </button>
          )}
          <button type="button" className="sizepicker-cancel" onClick={onClose}>
            отмена
          </button>
          </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

// Блок «System message» — окно в стиле классического Windows с характеристиками товара.
// description: string — описание товара из админки; если пусто — в окне ничего не выводится.
// sizes: string[] — размеры этого товара (product.sizes с бэкенда). Пустой массив —
// товар без размера (аксессуары и т.п.): выбор размера не показывается вовсе,
// в корзину добавляется с size: null.
// onAddToCart(size, buttonEl): вызывается при клике на кнопку «в корзину» — наверх уходит
// выбранный размер и сама кнопка (откуда стартует анимация полёта в корзину).
// Выбор размера и кнопка «в корзину» находятся внутри этого же окна.
// Закрывается по крестику; повторно открыть можно кнопкой-заглушкой снизу.
// sizeChart — таблица размеров из админки (подбор по росту и весу в окне выбора размера).
// stock: { S: 3, M: 0 } — остаток по размерам; quantity — остаток товара без размеров.
// cartQty(size) — сколько штук этого размера уже в корзине (чтобы не дать добавить больше остатка).
// price — цена к показу (уже со скидкой), oldPrice — зачёркнутая цена до скидки, если она есть.
// Цена стоит справа от кнопки выбора размера.
export default function SystemMessage({
  description = '',
  price = null,
  oldPrice = null,
  sizes = [],
  stock = {},
  sizeChart = {},
  quantity = null,
  cartQty = () => 0,
  onAddToCart,
}) {
  const [closed, setClosed] = useState(false);
  const [size, setSize] = useState(sizes[0] ?? null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const hasSizes = sizes.length > 0;

  // Товар загружается асинхронно (GET /api/products/:id) — в момент первого рендера
  // sizes ещё пустой массив. Как только список размеров приходит, выставляем первый
  // по умолчанию; если он уже выбран (например, при повторном рендере) — не трогаем.
  // По умолчанию выбираем первый размер, который есть в наличии (иначе — первый вообще).
  useEffect(() => {
    if (sizes.length === 0) {
      setSize(null);
    } else {
      setSize((prev) => {
        if (prev && sizes.includes(prev) && (stock[prev] ?? 0) > 0) return prev;
        return sizes.find((s) => (stock[s] ?? 0) > 0) ?? sizes[0];
      });
    }
  }, [sizes, stock]);

  // Сколько осталось именно для выбранного варианта и сколько ещё можно положить в корзину.
  const available = hasSizes ? (stock[size] ?? 0) : (quantity ?? 0);
  const canAdd = available - cartQty(size) > 0;
  const allSoldOut = hasSizes
    ? sizes.every((s) => (stock[s] ?? 0) === 0)
    : (quantity ?? 0) === 0;

  if (closed) {
    return (
      <button type="button" className="sysmsg-reopen" onClick={() => setClosed(false)}>
        Показать характеристики товара
      </button>
    );
  }

  return (
    <div className="sysmsg">
      <div className="sysmsg-titlebar">
        <span className="sysmsg-title">System message</span>
        <button
          type="button"
          className="sysmsg-close"
          aria-label="Закрыть"
          onClick={() => setClosed(true)}
        >
          ×
        </button>
      </div>
      <div className="sysmsg-body">
        {description.trim() && <p style={{ whiteSpace: 'pre-line' }}>{description}</p>}

        <div className="sysmsg-order">
          {(hasSizes || price != null) && (
            <div className="sysmsg-order-row">
              {hasSizes && (
                <button
                  type="button"
                  className="sysmsg-order-size"
                  aria-haspopup="dialog"
                  onClick={() => setPickerOpen(true)}
                >
                  <span className="sysmsg-order-size-label">размер</span>
                  <span className="sysmsg-order-size-value">{size}</span>
                  <span className="sysmsg-order-size-arrow" aria-hidden="true">▾</span>
                </button>
              )}

              {price != null && (
                <div className="sysmsg-order-price">
                  {oldPrice != null && (
                    <span className="sysmsg-order-price-old">{formatPrice(oldPrice)}</span>
                  )}
                  <span
                    className={
                      oldPrice != null
                        ? 'sysmsg-order-price-value sysmsg-order-price-new'
                        : 'sysmsg-order-price-value'
                    }
                  >
                    {formatPrice(price)}
                  </span>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            className="sysmsg-order-add-btn"
            disabled={!canAdd}
            onClick={(e) => onAddToCart?.(size, e.currentTarget)}
          >
            {allSoldOut
              ? 'нет в наличии'
              : available === 0
                ? 'выберите другой размер'
                : canAdd
                  ? 'в корзину'
                  : 'всё уже в корзине'}
          </button>
        </div>
      </div>

      {pickerOpen && hasSizes && (
        <SizePicker
          sizes={sizes}
          stock={stock}
          sizeChart={sizeChart}
          value={size}
          onClose={() => setPickerOpen(false)}
          onSelect={(s) => {
            setSize(s);
            setPickerOpen(false);
          }}
        />
      )}
    </div>
  );
}