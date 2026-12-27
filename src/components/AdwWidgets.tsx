import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Check, CheckCircle2, ChevronDown, Info, Minus, Plus, XCircle } from 'lucide-react';
import { AdwHintButton, DidacticHint, SciText } from './MathText';
import { useEngineering } from '../context/EngineeringContext';
import {
  convertDeltaPFromBar,
  convertDeltaTFromK,
  convertDiameterFromMm,
  convertLengthFromM,
  convertMassFromKg,
  convertPowerFromKW,
  convertPressureFromBar,
  convertTempFromC,
  convertUFromWm2K,
  convertVolFlowFromM3H,
  toSiDeltaPBar,
  toSiDeltaTK,
  toSiDiameterMm,
  toSiLengthM,
  toSiMassKg,
  toSiPowerKW,
  toSiPressureBar,
  toSiTempC,
  toSiUFromWm2K,
  toSiVolFlowM3H,
} from '../thermo/units';

export const AdwPreferencesGroup: React.FC<{
  title?: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  collapsible?: boolean;
  defaultOpen?: boolean;
  children: React.ReactNode;
}> = ({ title, description, action, collapsible = false, defaultOpen = true, children }) => {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <section className="space-y-1.5">
      {(title || action) && (
        <div className="flex items-center justify-between gap-2 px-1">
          {collapsible ? (
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              className="flex cursor-pointer items-center gap-1.5 rounded-md px-1 py-0.5 text-[12px] font-semibold tracking-tight transition-colors hover:bg-[var(--adw-card-hover)]"
              style={{ color: 'var(--adw-fg)' }}
            >
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform duration-150 ${open ? 'rotate-0' : '-rotate-90'}`}
                aria-hidden="true"
              />
              <span>{title}</span>
            </button>
          ) : title ? (
            <h2
              className="text-[12px] font-semibold tracking-tight"
              style={{ color: 'var(--adw-fg)' }}
            >
              {title}
            </h2>
          ) : (
            <span />
          )}
          {action}
        </div>
      )}
      {(!collapsible || open) && <div className="adw-boxed-list">{children}</div>}
      {description && (!collapsible || open) && (
        <p className="px-1 text-[11px] leading-snug" style={{ color: 'var(--adw-fg-muted)' }}>
          {description}
        </p>
      )}
    </section>
  );
};

export interface AdwSelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export const AdwSelect: React.FC<{
  id?: string;
  ariaLabel?: string;
  value: string;
  onChange: (value: string) => void;
  options: AdwSelectOption[];
  maxWidthClass?: string;
  align?: 'left' | 'right';
}> = ({ id, ariaLabel, value, onChange, options, maxWidthClass = '', align = 'left' }) => {
  const [open, setOpen] = useState(false);
  const [hoveredIdx, setHoveredIdx] = useState<number>(-1);
  const [kbdActiveIdx, setKbdActiveIdx] = useState<number>(-1);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    minWidth: number;
    maxHeight: number;
  }>({ top: 0, left: 0, minWidth: 200, maxHeight: 300 });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const wasOpenRef = useRef(false);
  const activeIdxRef = useRef<number>(-1);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const selectedIdx = options.findIndex((o) => o.value === value);
  const selectedOption = selectedIdx >= 0 ? options[selectedIdx] : options[0];

  const findNextEnabled = useCallback(
    (start: number, step: 1 | -1): number => {
      const count = options.length;
      if (count === 0) return -1;
      for (let i = 0; i < count; i++) {
        const idx = (start + step * i + count * 2) % count;
        if (!options[idx]?.disabled) return idx;
      }
      return -1;
    },
    [options]
  );

  const findFirstEnabled = useCallback((): number => {
    return options.findIndex((o) => !o.disabled);
  }, [options]);

  const findLastEnabled = useCallback((): number => {
    for (let i = options.length - 1; i >= 0; i--) {
      if (!options[i]?.disabled) return i;
    }
    return -1;
  }, [options]);

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const minW = Math.min(Math.max(rect.width, 210), window.innerWidth - 16);
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const estHeight = Math.min(options.length * 34 + 12, 300);

    let top = rect.bottom + 4;
    let maxHeight = Math.max(140, Math.min(300, spaceBelow));
    if (spaceBelow < Math.min(estHeight, 190) && spaceAbove > spaceBelow) {
      maxHeight = Math.max(140, Math.min(300, spaceAbove));
      top = Math.max(8, rect.top - Math.min(estHeight, maxHeight) - 4);
    }

    let left = align === 'right' ? rect.right - minW : rect.left;
    if (left + minW > window.innerWidth - 8) {
      left = Math.max(8, window.innerWidth - minW - 8);
    }
    if (left < 8) left = 8;

    setCoords({ top, left, minWidth: minW, maxHeight });
  }, [align, options.length]);

  useEffect(() => {
    activeIdxRef.current = kbdActiveIdx >= 0 ? kbdActiveIdx : hoveredIdx;
  }, [hoveredIdx, kbdActiveIdx]);

  // Reset position and initial highlighted item strictly on closed -> open transition
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      updatePosition();
      const initial =
        selectedIdx >= 0 && !options[selectedIdx]?.disabled ? selectedIdx : findFirstEnabled();
      setHoveredIdx(-1);
      setKbdActiveIdx(initial);
      activeIdxRef.current = initial;
      requestAnimationFrame(() => {
        if (initial >= 0) {
          optionRefs.current[initial]?.scrollIntoView({ block: 'nearest' });
        }
      });
    } else if (!open && wasOpenRef.current) {
      setHoveredIdx(-1);
      setKbdActiveIdx(-1);
    }
    wasOpenRef.current = open;
  }, [open, selectedIdx, options, findFirstEnabled, updatePosition]);

  useEffect(() => {
    if (!open || kbdActiveIdx < 0) return;
    optionRefs.current[kbdActiveIdx]?.scrollIntoView({ block: 'nearest' });
  }, [open, kbdActiveIdx]);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const count = options.length;
      if (count === 0) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        const base = activeIdxRef.current >= 0 ? (activeIdxRef.current + 1) % count : 0;
        const next = findNextEnabled(base, 1);
        setKbdActiveIdx(next);
        setHoveredIdx(-1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const base =
          activeIdxRef.current >= 0 ? (activeIdxRef.current - 1 + count) % count : count - 1;
        const next = findNextEnabled(base, -1);
        setKbdActiveIdx(next);
        setHoveredIdx(-1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        setKbdActiveIdx(findFirstEnabled());
        setHoveredIdx(-1);
      } else if (e.key === 'End') {
        e.preventDefault();
        setKbdActiveIdx(findLastEnabled());
        setHoveredIdx(-1);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const idx = activeIdxRef.current >= 0 ? activeIdxRef.current : selectedIdx;
        const chosen = options[idx];
        if (chosen && !chosen.disabled) {
          onChange(chosen.value);
          setOpen(false);
          triggerRef.current?.focus();
        }
      }
    };
    const onScrollOrResize = (e: Event) => {
      if (e.type === 'scroll' && menuRef.current?.contains(e.target as Node)) return;
      updatePosition();
    };

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
    };
  }, [open, options, selectedIdx, onChange, findNextEnabled, findFirstEnabled, findLastEnabled, updatePosition]);

  const activeOptionId =
    open && kbdActiveIdx >= 0 && id ? `${id}-opt-${kbdActiveIdx}` : undefined;

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-activedescendant={activeOptionId}
        onClick={() => setOpen((v) => !v)}
        className={`adw-input-inline inline-flex items-center justify-between gap-2 text-left font-medium cursor-pointer ${maxWidthClass}`}
        style={{
          borderColor: open ? 'var(--adw-accent)' : undefined,
        }}
      >
        <span className="min-w-0 truncate">{selectedOption?.label ?? ''}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
          style={{ color: 'var(--adw-fg-muted)' }}
          aria-hidden="true"
        />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            aria-label={ariaLabel}
            className="fixed z-[9999] overflow-y-auto rounded-xl p-1"
            onMouseLeave={() => setHoveredIdx(-1)}
            style={{
              top: coords.top,
              left: coords.left,
              minWidth: coords.minWidth,
              maxWidth: 'calc(100vw - 16px)',
              maxHeight: coords.maxHeight,
              backgroundColor: 'var(--adw-popover-bg)',
              boxShadow: 'var(--adw-shadow-popover)',
              border: '1px solid var(--adw-border)',
            }}
          >
            {options.map((opt, idx) => {
              const isSelected = opt.value === value;
              const isHovered = idx === hoveredIdx;
              const isKbdActive = idx === kbdActiveIdx;
              const isDisabled = Boolean(opt.disabled);
              return (
                <button
                  key={opt.value}
                  id={id ? `${id}-opt-${idx}` : undefined}
                  ref={(el) => {
                    optionRefs.current[idx] = el;
                  }}
                  type="button"
                  role="option"
                  disabled={isDisabled}
                  aria-selected={isSelected}
                  aria-disabled={isDisabled ? 'true' : undefined}
                  data-selected={isSelected ? 'true' : 'false'}
                  data-hovered={isHovered ? 'true' : 'false'}
                  data-kbd-active={isKbdActive ? 'true' : 'false'}
                  onPointerMove={() => {
                    if (isDisabled) return;
                    if (hoveredIdx !== idx) setHoveredIdx(idx);
                    if (kbdActiveIdx !== -1) setKbdActiveIdx(-1);
                  }}
                  onMouseEnter={() => {
                    if (isDisabled) return;
                    setHoveredIdx(idx);
                    setKbdActiveIdx(-1);
                  }}
                  onClick={() => {
                    if (isDisabled) return;
                    onChange(opt.value);
                    setOpen(false);
                    triggerRef.current?.focus();
                  }}
                  className="adw-select-option flex w-full items-center justify-between gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] cursor-pointer"
                >
                  <span className="truncate">{opt.label}</span>
                  {isSelected && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
};

export const AdwComboRow: React.FC<{
  id: string;
  label: React.ReactNode;
  subtitle?: React.ReactNode;
  hint?: DidacticHint;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
}> = ({ id, label, subtitle, hint, value, onChange, options }) => (
  <div className="adw-row">
    <div className="flex min-w-0 flex-1 items-start gap-1.5">
      <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
        <div className="text-[13px] font-medium leading-tight" style={{ color: 'var(--adw-fg)' }}>
          {label}
        </div>
        {subtitle && (
          <div className="mt-0.5 truncate text-[11px]" style={{ color: 'var(--adw-fg-muted)' }}>
            {subtitle}
          </div>
        )}
      </label>
      {hint && <AdwHintButton hint={hint} />}
    </div>
    <AdwSelect
      id={id}
      value={value}
      onChange={onChange}
      options={options}
      maxWidthClass="max-w-[195px]"
      align="right"
    />
  </div>
);

export type QuantityKind =
  | 'temp'
  | 'deltaT'
  | 'pressure'
  | 'deltaP'
  | 'power'
  | 'volFlow'
  | 'length'
  | 'diameter'
  | 'mass'
  | 'uValue';

export const AdwUnitSpinRow: React.FC<{
  id: string;
  quantity: QuantityKind;
  label: React.ReactNode;
  ariaLabel?: string;
  subtitle?: React.ReactNode;
  hint?: DidacticHint;
  value: number; // Always SI internally
  min?: number; // SI min
  max?: number; // SI max
  step?: number; // SI step
  onChange: (siValue: number) => void;
}> = ({
  id,
  quantity,
  label,
  ariaLabel,
  subtitle,
  hint,
  value,
  min = -9999,
  max = 999999,
  step = 1,
  onChange,
}) => {
  const { unitSystem, siPressureUnit, pressureBasis } = useEngineering();

  const toDisp = (si: number): { value: number; unit: string } => {
    switch (quantity) {
      case 'temp':
        return convertTempFromC(si, unitSystem);
      case 'deltaT':
        return convertDeltaTFromK(si, unitSystem);
      case 'pressure':
        return convertPressureFromBar(si, unitSystem, pressureBasis, siPressureUnit);
      case 'deltaP':
        return convertDeltaPFromBar(si, unitSystem, siPressureUnit);
      case 'power':
        return convertPowerFromKW(si, unitSystem);
      case 'volFlow':
        return convertVolFlowFromM3H(si, unitSystem);
      case 'length':
        return convertLengthFromM(si, unitSystem);
      case 'diameter':
        return convertDiameterFromMm(si, unitSystem);
      case 'mass':
        return convertMassFromKg(si, unitSystem);
      case 'uValue':
        return convertUFromWm2K(si, unitSystem);
    }
  };

  const fromDisp = (disp: number): number => {
    switch (quantity) {
      case 'temp':
        return toSiTempC(disp, unitSystem);
      case 'deltaT':
        return toSiDeltaTK(disp, unitSystem);
      case 'pressure':
        return toSiPressureBar(disp, unitSystem, pressureBasis, siPressureUnit);
      case 'deltaP':
        return toSiDeltaPBar(disp, unitSystem, siPressureUnit);
      case 'power':
        return toSiPowerKW(disp, unitSystem);
      case 'volFlow':
        return toSiVolFlowM3H(disp, unitSystem);
      case 'length':
        return toSiLengthM(disp, unitSystem);
      case 'diameter':
        return toSiDiameterMm(disp, unitSystem);
      case 'mass':
        return toSiMassKg(disp, unitSystem);
      case 'uValue':
        return toSiUFromWm2K(disp, unitSystem);
    }
  };

  const disp = toDisp(value);
  const dispMin = toDisp(min).value;
  const dispMax = toDisp(max).value;

  let dispStep = step;
  if (unitSystem === 'IP') {
    if (quantity === 'temp' || quantity === 'deltaT') dispStep = step >= 1 ? 1 : 0.5;
    else if (quantity === 'pressure') dispStep = step >= 0.5 ? 5 : 2;
    else if (quantity === 'deltaP') dispStep = step >= 0.2 ? 2 : 0.5;
    else if (quantity === 'power') dispStep = step >= 5 ? 1 : 0.5;
    else if (quantity === 'diameter') dispStep = 0.05;
    else if (quantity === 'uValue') dispStep = Math.max(1, Math.round(step * 0.176));
    else dispStep = Math.max(0.1, Number(Math.abs(toDisp(step).value - toDisp(0).value).toFixed(2)) || step);
  } else if (siPressureUnit === 'kPa') {
    if (quantity === 'pressure') dispStep = Math.max(5, Math.round(step * 100));
    else if (quantity === 'deltaP') dispStep = Math.max(1, Number((step * 100).toFixed(1)));
  }

  const decimals =
    dispStep < 0.1
      ? 2
      : dispStep < 1
        ? 1
        : Math.abs(disp.value - Math.round(disp.value)) > 0.04
          ? 1
          : 0;
  const roundedDisp = Number(disp.value.toFixed(decimals));

  return (
    <AdwSpinRow
      id={id}
      label={label}
      ariaLabel={ariaLabel}
      subtitle={subtitle}
      hint={hint}
      unit={disp.unit}
      min={Number(dispMin.toFixed(2))}
      max={Number(dispMax.toFixed(2))}
      step={dispStep}
      value={roundedDisp}
      onChange={(nextDisp) => {
        const siNext = fromDisp(nextDisp);
        const clamped = Math.min(max, Math.max(min, Number(siNext.toFixed(4))));
        onChange(clamped);
      }}
    />
  );
};

export const AdwSpinRow: React.FC<{
  id: string;
  label: React.ReactNode;
  ariaLabel?: string;
  subtitle?: React.ReactNode;
  hint?: DidacticHint;
  unit?: React.ReactNode;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}> = ({
  id,
  label,
  ariaLabel,
  subtitle,
  hint,
  unit,
  value,
  min = -9999,
  max = 9999,
  step = 1,
  disabled = false,
  onChange,
}) => {
  const clamp = (v: number) => {
    const rounded = Number((Math.round(v / step) * step).toFixed(4));
    return Math.min(max, Math.max(min, rounded));
  };

  const labelText = ariaLabel ?? (typeof label === 'string' ? label : id);
  const atMin = disabled || value <= min;
  const atMax = disabled || value >= max;

  return (
    <div className="adw-row">
      <div className="flex min-w-0 flex-1 items-start gap-1.5">
        <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
          <div className="text-[13px] font-medium leading-tight" style={{ color: 'var(--adw-fg)' }}>
            {label}
          </div>
          {subtitle && (
            <div className="mt-0.5 truncate text-[11px]" style={{ color: 'var(--adw-fg-muted)' }}>
              {subtitle}
            </div>
          )}
        </label>
        {hint && <AdwHintButton hint={hint} />}
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <div
          className={`adw-spin-wrapper inline-flex h-8 items-center overflow-hidden ${
            disabled ? 'opacity-55' : ''
          }`}
        >
          <button
            type="button"
            disabled={atMin}
            onClick={() => onChange(clamp(value - step))}
            aria-label={`Diminuir ${labelText}`}
            className="adw-spin-btn flex h-full w-8 items-center justify-center"
            style={{ borderRight: '1px solid var(--adw-hairline)' }}
          >
            <Minus className="h-3 w-3" aria-hidden="true" />
          </button>
          <input
            id={id}
            type="number"
            disabled={disabled}
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={(e) => {
              const num = Number(e.target.value);
              if (!Number.isNaN(num)) {
                onChange(Math.min(max, Math.max(min, num)));
              }
            }}
            className="h-full w-16 bg-transparent px-1.5 text-center font-mono text-[13px] font-medium tabular-nums focus:outline-none"
            style={{ color: 'var(--adw-fg)' }}
          />
          <button
            type="button"
            disabled={atMax}
            onClick={() => onChange(clamp(value + step))}
            aria-label={`Aumentar ${labelText}`}
            className="adw-spin-btn flex h-full w-8 items-center justify-center"
            style={{ borderLeft: '1px solid var(--adw-hairline)' }}
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
        {unit && (
          <span
            className="min-w-[34px] text-right font-mono text-[11px]"
            style={{ color: 'var(--adw-fg-muted)' }}
          >
            {unit}
          </span>
        )}
      </div>
    </div>
  );
};

export const AdwSliderRow: React.FC<{
  id: string;
  label: React.ReactNode;
  hint?: DidacticHint;
  valueLabel: React.ReactNode;
  value: number;
  min: number;
  max: number;
  step?: number;
  disabled?: boolean;
  allowNumericInput?: boolean;
  unit?: string;
  onChange: (value: number) => void;
}> = ({
  id,
  label,
  hint,
  valueLabel,
  value,
  min,
  max,
  step = 1,
  disabled = false,
  allowNumericInput = false,
  unit,
  onChange,
}) => {
  const span = max - min;
  const pct = span > 0 ? Math.max(0, Math.min(100, ((value - min) / span) * 100)) : 0;

  return (
    <div className={`px-3.5 py-2.5 ${disabled ? 'opacity-55' : ''}`}>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <label
            htmlFor={id}
            className="text-[13px] font-medium leading-tight"
            style={{ color: 'var(--adw-fg)' }}
          >
            {label}
          </label>
          {hint && <AdwHintButton hint={hint} />}
        </div>
        {allowNumericInput && !disabled ? (
          <div className="flex items-center gap-1">
            <input
              type="number"
              aria-label={typeof label === 'string' ? `${label} (valor)` : 'Valor numérico'}
              min={min}
              max={max}
              step={step}
              value={Number.isFinite(value) ? value : min}
              onChange={(e) => {
                const next = Number(e.target.value);
                if (Number.isFinite(next)) {
                  onChange(Math.max(min, Math.min(max, next)));
                }
              }}
              className="adw-input-inline w-16 px-1.5 py-0.5 text-right font-mono text-[11.5px] font-semibold tabular-nums"
              style={{ color: 'var(--adw-accent-text)' }}
            />
            {unit && (
              <span className="font-mono text-[11px]" style={{ color: 'var(--adw-fg-muted)' }}>
                {unit}
              </span>
            )}
          </div>
        ) : (
          <span
            className="font-mono text-[12px] font-semibold tabular-nums"
            style={{ color: 'var(--adw-accent-text)' }}
          >
            {valueLabel}
          </span>
        )}
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="adw-scale w-full"
        style={{ ['--slider-pct' as string]: `${pct}%` }}
      />
    </div>
  );
};

export const AdwSwitchRow: React.FC<{
  id: string;
  label: React.ReactNode;
  subtitle?: React.ReactNode;
  hint?: DidacticHint;
  checked: boolean;
  onChange: (checked: boolean) => void;
}> = ({ id, label, subtitle, hint, checked, onChange }) => (
  <div className="adw-row">
    <div className="flex min-w-0 flex-1 items-start gap-1.5">
      <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
        <div className="text-[13px] font-medium leading-tight" style={{ color: 'var(--adw-fg)' }}>
          {label}
        </div>
        {subtitle && (
          <div className="mt-0.5 text-[11px]" style={{ color: 'var(--adw-fg-muted)' }}>
            {subtitle}
          </div>
        )}
      </label>
      {hint && <AdwHintButton hint={hint} />}
    </div>
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-150"
      style={{
        backgroundColor: checked ? 'var(--adw-accent)' : 'var(--adw-switch-track)',
      }}
    >
      <span
        className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-xs transition-transform duration-150 ${
          checked ? 'translate-x-5.5' : 'translate-x-0.5'
        }`}
      />
    </button>
  </div>
);

export const AdwInfoRow: React.FC<{
  label: React.ReactNode;
  value: React.ReactNode;
  accent?: boolean;
}> = ({ label, value, accent }) => (
  <div className="adw-row min-h-[38px]">
    <span className="text-[12.5px]" style={{ color: 'var(--adw-fg-muted)' }}>
      {label}
    </span>
    <span
      className="font-mono text-[13px] font-semibold tabular-nums"
      style={{ color: accent ? 'var(--adw-accent-text)' : 'var(--adw-fg)' }}
    >
      {value}
    </span>
  </div>
);

export const AdwActionRow: React.FC<{
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  suffix?: React.ReactNode;
}> = ({ title, subtitle, suffix }) => (
  <div className="adw-row min-h-[42px]">
    <div className="min-w-0 flex-1 py-0.5">
      <div className="text-[12.5px] leading-snug" style={{ color: 'var(--adw-fg)' }}>
        {title}
      </div>
      {subtitle && (
        <div className="mt-0.5 text-[11px] leading-snug" style={{ color: 'var(--adw-fg-muted)' }}>
          {subtitle}
        </div>
      )}
    </div>
    {suffix}
  </div>
);

export const AdwViewSwitcher: React.FC<{
  value: string;
  onChange: (value: string) => void;
  items: Array<{ id: string; label: React.ReactNode }>;
}> = ({ value, onChange, items }) => (
  <div
    className="inline-flex flex-wrap items-center gap-0.5 rounded-[10px] p-1"
    style={{
      backgroundColor: 'var(--adw-card-alt)',
      border: '1px solid var(--adw-hairline)',
    }}
    role="tablist"
  >
    {items.map((item) => {
      const active = value === item.id;
      return (
        <button
          key={item.id}
          type="button"
          role="tab"
          aria-selected={active}
          onClick={() => onChange(item.id)}
          className="adw-tab-btn rounded-[7px] px-3 py-1 text-[12.5px] font-medium whitespace-nowrap shrink-0"
          style={{
            backgroundColor: active ? 'var(--adw-card-bg)' : 'transparent',
            color: active ? 'var(--adw-fg)' : 'var(--adw-fg-muted)',
            boxShadow: active ? '0 1px 2px rgba(0,0,0,0.08)' : 'none',
          }}
        >
          {item.label}
        </button>
      );
    })}
  </div>
);

export const AdwBanner: React.FC<{
  tone?: 'warning' | 'error' | 'success' | 'info';
  children: React.ReactNode;
}> = ({ tone = 'warning', children }) => {
  const styles =
    tone === 'error'
      ? { bg: 'var(--adw-error-soft)', color: 'var(--adw-error)', Icon: XCircle }
      : tone === 'success'
        ? { bg: 'var(--adw-success-soft)', color: 'var(--adw-success)', Icon: CheckCircle2 }
        : tone === 'info'
          ? { bg: 'var(--adw-accent-soft)', color: 'var(--adw-accent-text)', Icon: Info }
          : { bg: 'var(--adw-warning-soft)', color: 'var(--adw-warning)', Icon: AlertTriangle };

  const Icon = styles.Icon;
  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-xl px-3.5 py-2.5 text-[12.5px] font-medium"
      style={{
        backgroundColor: styles.bg,
        color: styles.color,
        border: '1px solid var(--adw-hairline)',
      }}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div>{typeof children === 'string' ? <SciText text={children} /> : children}</div>
    </div>
  );
};

export const AdwMetricTile: React.FC<{
  label: React.ReactNode;
  value: React.ReactNode;
  unit?: React.ReactNode;
  detail?: React.ReactNode;
  highlight?: boolean;
  testId?: string;
}> = ({ label, value, unit, detail, highlight, testId }) => (
  <div
    className="adw-card p-3.5"
    style={
      highlight
        ? {
            boxShadow: '0 1px 2px rgba(0,0,0,0.04), 0 0 0 1.5px var(--adw-accent)',
          }
        : undefined
    }
  >
    <div
      className="text-[11px] font-semibold tracking-tight"
      style={{ color: highlight ? 'var(--adw-accent-text)' : 'var(--adw-fg-muted)' }}
    >
      {label}
    </div>
    <div className="mt-1 flex items-baseline gap-1.5">
      <span
        data-testid={testId}
        className="font-mono text-[22px] font-semibold leading-none tabular-nums"
        style={{ color: 'var(--adw-fg)' }}
      >
        {value}
      </span>
      {unit && (
        <span className="font-mono text-[11.5px]" style={{ color: 'var(--adw-fg-muted)' }}>
          {unit}
        </span>
      )}
    </div>
    {detail && (
      <div
        className="mt-1.5 font-mono text-[11px] leading-snug tabular-nums"
        style={{ color: highlight ? 'var(--adw-accent-text)' : 'var(--adw-fg-muted)' }}
      >
        {detail}
      </div>
    )}
  </div>
);
