'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

/** Silhouette d'une voiture ou d'une moto (static/app.js, `vehicleMark`). */
export function VehicleMark({ type }: { type: 'voiture' | 'moto' }) {
  return type === 'moto' ? (
    <svg viewBox="0 0 64 40" aria-hidden="true">
      <circle cx="13" cy="28" r="9" />
      <circle cx="51" cy="28" r="9" />
      <path d="m13 28 12-17 13 17H13m12-17h13l13 17M37 5h7l7 23M20 8h10M31 28l8-15" />
    </svg>
  ) : (
    <svg viewBox="0 0 64 40" aria-hidden="true">
      <path d="m7 20 7-12h34l8 12 3 3v10H5V23l2-3Zm0 0h49M18 8l-4 12m31-12 5 12M10 26h9m26 0h9M5 33v4h9v-4m36 0v4h9v-4M25 28h14" />
    </svg>
  );
}

const normalize = (value: string) =>
  value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('fr').trim();

/**
 * Champ « Modèle du véhicule » avec la liste du catalogue (static/vehicle-picker.js) : recherche
 * sans accents, flèches, Entrée et Échap.
 */
export function VehiclePicker({
  name,
  type,
  catalog,
  defaultValue = '',
  onChange,
}: {
  name: string;
  type: 'voiture' | 'moto';
  catalog: { voitures: string[]; motos: string[] };
  defaultValue?: string;
  onChange?(value: string): void;
}) {
  const id = `catalogue-${name}`;
  const listId = `${useId()}-options`;
  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState(-1);
  const wrapper = useRef<HTMLDivElement>(null);
  const control = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  const query = normalize(value);
  const source = type === 'moto' ? catalog.motos : catalog.voitures;
  const matches = [...new Set(source)]
    .filter((item) => normalize(item).includes(query))
    .sort(
      (a, b) =>
        Number(normalize(b).startsWith(query)) - Number(normalize(a).startsWith(query)) ||
        a.localeCompare(b, 'fr'),
    );
  const items = matches.slice(0, 60);

  const place = useCallback(() => {
    const element = menu.current;
    const box = control.current?.getBoundingClientRect();
    if (!element || !box || !element.hasAttribute('popover')) return;
    const below = innerHeight - box.bottom - 14;
    const above = box.top - 14;
    const up = below < 230 && above > below;
    const room = Math.max(120, up ? above : below);
    element.style.width = `${Math.min(box.width, innerWidth - 24)}px`;
    const list = element.querySelector<HTMLElement>('.vehicle-picker-options');
    if (list) list.style.maxHeight = `${Math.min(224, room - 90)}px`;
    element.style.left = `${Math.max(12, Math.min(box.left, innerWidth - box.width - 12))}px`;
    element.style.top = `${up ? Math.max(12, box.top - element.getBoundingClientRect().height - 7) : box.bottom + 7}px`;
  }, []);

  useLayoutEffect(() => {
    const element = menu.current;
    if (!element || typeof element.showPopover !== 'function') return;
    if (open && !element.matches(':popover-open')) element.showPopover();
    if (!open && element.matches(':popover-open')) element.hidePopover();
    if (open) place();
  }, [open, place, value, type]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    window.addEventListener('resize', place);
    document.addEventListener('scroll', place, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('resize', place);
      document.removeEventListener('scroll', place, true);
    };
  }, [open, place]);

  const choose = (index: number) => {
    const item = items[index];
    if (!item) return;
    setValue(item);
    onChange?.(item);
    setOpen(false);
    setPosition(-1);
    input.current?.focus({ preventScroll: true });
  };

  return (
    <div className="vehicle-picker" ref={wrapper}>
      <label className="field" htmlFor={id}>
        Modèle du véhicule
      </label>
      <div className="vehicle-picker-control" ref={control}>
        <input
          ref={input}
          id={id}
          name={name}
          value={value}
          required
          maxLength={100}
          placeholder="Rechercher dans le catalogue…"
          autoComplete="off"
          spellCheck={false}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open && position >= 0 ? `${listId}-${position}` : undefined}
          onFocus={() => setOpen(true)}
          onBlur={(event) => {
            if (!wrapper.current?.contains(event.relatedTarget as Node)) setOpen(false);
          }}
          onChange={(event) => {
            setValue(event.target.value);
            onChange?.(event.target.value);
            setOpen(true);
            setPosition(-1);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && open) {
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
            } else if (event.key === 'Tab') setOpen(false);
            else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && items.length) {
              event.preventDefault();
              setOpen(true);
              setPosition(
                (current) =>
                  (current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length,
              );
            } else if (event.key === 'Enter' && open && position >= 0) {
              event.preventDefault();
              choose(position);
            }
          }}
        />
        <button
          type="button"
          className="vehicle-picker-toggle"
          aria-label="Afficher les modèles"
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => {
            if (open) setOpen(false);
            else {
              input.current?.focus();
              setOpen(true);
            }
          }}
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="m6 8 4 4 4-4" />
          </svg>
        </button>
      </div>
      <div className="vehicle-picker-menu" ref={menu} hidden={!open} popover="manual">
        <div className="vehicle-picker-heading">
          {type === 'moto' ? 'CATALOGUE · MOTOS' : 'CATALOGUE · VOITURES'}
        </div>
        <div
          className="vehicle-picker-options"
          id={listId}
          role="listbox"
          aria-label="Modèles du catalogue"
        >
          {items.map((item, index) => (
            <button
              key={item}
              type="button"
              tabIndex={-1}
              className="vehicle-picker-option"
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === position}
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => choose(index)}
            >
              <span className="vehicle-picker-option-mark">
                <VehicleMark type={type} />
              </span>
              <span>{item}</span>
              <span className="vehicle-picker-option-arrow" aria-hidden="true">
                ↗
              </span>
            </button>
          ))}
        </div>
        <div className="vehicle-picker-status" role="status">
          {matches.length === 0
            ? 'Aucun modèle trouvé. Essaie un autre nom.'
            : matches.length > 60
              ? `${matches.length} modèles · affine ta recherche`
              : `${matches.length} modèle${matches.length > 1 ? 's' : ''} disponible${matches.length > 1 ? 's' : ''}`}
        </div>
      </div>
    </div>
  );
}
