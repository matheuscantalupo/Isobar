import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import katex from 'katex';
import { HelpCircle } from 'lucide-react';

export const Sub: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <sub className="ml-[0.5px] text-[0.72em] font-medium leading-none">{children}</sub>
);

export const Sup: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <sup className="ml-[0.5px] text-[0.72em] font-medium leading-none">{children}</sup>
);

export const Sym: React.FC<{
  base: React.ReactNode;
  sub?: React.ReactNode;
  sup?: React.ReactNode;
}> = ({ base, sub, sup }) => (
  <span className="inline-flex items-baseline whitespace-nowrap">
    <span>{base}</span>
    {sub !== undefined && <Sub>{sub}</Sub>}
    {sup !== undefined && <Sup>{sup}</Sup>}
  </span>
);

/**
 * Renders offline KaTeX expressions using locally bundled fonts (`katex/dist/katex.min.css`).
 */
export const MathFormula: React.FC<{
  latex: string;
  displayMode?: boolean;
  className?: string;
  ariaLabel?: string;
}> = ({ latex, displayMode = true, className = '', ariaLabel }) => {
  const html = useMemo(() => {
    return katex.renderToString(latex, {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      output: 'html',
    });
  }, [latex, displayMode]);

  if (displayMode) {
    return (
      <div
        className={`adw-math-block ${className}`}
        aria-label={ariaLabel}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  }

  return (
    <span
      className={`adw-math-inline ${className}`}
      aria-label={ariaLabel}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};

/**
 * Parses inline scientific subscript/superscript markup (`_{...}` and `^{...}`)
 * into semantic HTML `<sub>` and `<sup>` elements without altering regular underscores
 * in file paths or environment variables.
 */
export const SciText: React.FC<{ text: string; className?: string }> = ({ text, className }) => {
  const nodes = useMemo(() => {
    const parts: React.ReactNode[] = [];
    const tokenRe = /([_^])\{([^}]+)\}/g;
    let lastIdx = 0;
    let match: RegExpExecArray | null;
    let k = 0;

    while ((match = tokenRe.exec(text)) !== null) {
      if (match.index > lastIdx) {
        parts.push(text.slice(lastIdx, match.index));
      }
      const op = match[1];
      const content = match[2];
      if (op === '_') {
        parts.push(<Sub key={`sub-${k++}`}>{content}</Sub>);
      } else {
        parts.push(<Sup key={`sup-${k++}`}>{content}</Sup>);
      }
      lastIdx = match.index + match[0].length;
    }

    if (lastIdx < text.length) {
      parts.push(text.slice(lastIdx));
    }

    return parts;
  }, [text]);

  return <span className={className}>{nodes}</span>;
};

/**
 * Formats strings containing `_{...}` / `^{...}` into clean plain text without underscores
 * for PDF export (ISO-8859-1) or plain-text summaries.
 */
export function formatSciPlainText(text: string): string {
  return text
    .replace(/\^\{([^}]+)\}/g, '^$1')
    .replace(/_\{([^}]+)\}/g, (_m, sub: string) =>
      /[, ]/.test(sub) ? `(${sub})` : sub
    );
}

export interface DidacticHint {
  title: React.ReactNode;
  body: React.ReactNode;
  ariaLabel?: string;
}

export const AdwHintButton: React.FC<{ hint: DidacticHint }> = ({ hint }) => {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; placement: 'bottom' | 'top' } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<number | null>(null);
  const tooltipId = useId();

  const clearCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const scheduleClose = useCallback(() => {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setOpen(false);
      setPinned(false);
    }, 120);
  }, []);

  const updatePos = useCallback(() => {
    const rect = btnRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = 280;
    const estHeight = tooltipRef.current?.offsetHeight || 136;
    const margin = 12;

    let left = rect.left - 8;
    if (left + width > window.innerWidth - margin) {
      left = window.innerWidth - width - margin;
    }
    if (left < margin) left = margin;

    const spaceBelow = window.innerHeight - rect.bottom - margin;
    const spaceAbove = rect.top - margin;

    if (spaceBelow < estHeight && spaceAbove > spaceBelow) {
      setCoords({
        top: Math.max(margin, rect.top - estHeight - 8),
        left,
        placement: 'top',
      });
    } else {
      setCoords({
        top: Math.min(window.innerHeight - estHeight - margin, rect.bottom + 8),
        left,
        placement: 'bottom',
      });
    }
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePos();
  }, [open, updatePos]);

  useEffect(() => {
    if (!open) return;
    updatePos();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setPinned(false);
        btnRef.current?.focus();
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (btnRef.current?.contains(target) || tooltipRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
      setPinned(false);
    };

    window.addEventListener('resize', updatePos);
    window.addEventListener('scroll', updatePos, true);
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('resize', updatePos);
      window.removeEventListener('scroll', updatePos, true);
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open, updatePos]);

  useEffect(() => {
    return () => clearCloseTimer();
  }, []);

  const accessibleLabel =
    hint.ariaLabel ?? (typeof hint.title === 'string' ? `Explicação: ${hint.title}` : 'Explicação técnica');

  return (
    <span
      className="relative inline-flex items-center adw-no-print"
      onMouseEnter={() => {
        clearCloseTimer();
        setOpen(true);
      }}
      onMouseLeave={() => {
        if (!pinned) scheduleClose();
      }}
    >
      <button
        ref={btnRef}
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          clearCloseTimer();
          setPinned((prev) => {
            const next = !prev;
            setOpen(next);
            return next;
          });
        }}
        onFocus={() => {
          clearCloseTimer();
          setOpen(true);
        }}
        onBlur={(e) => {
          const next = e.relatedTarget as Node | null;
          if (tooltipRef.current?.contains(next)) return;
          if (!pinned) scheduleClose();
        }}
        aria-label={accessibleLabel}
        aria-expanded={open}
        aria-describedby={open ? tooltipId : undefined}
        className="inline-flex h-5 w-5 items-center justify-center rounded-full opacity-70 transition-all duration-150 hover:opacity-100 hover:bg-[var(--adw-accent-soft)] cursor-pointer"
        style={{ color: 'var(--adw-accent-text)' }}
      >
        <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      {open &&
        coords &&
        createPortal(
          <div
            ref={tooltipRef}
            id={tooltipId}
            role="tooltip"
            onMouseEnter={() => clearCloseTimer()}
            onMouseLeave={() => {
              if (!pinned) scheduleClose();
            }}
            onClick={(e) => e.stopPropagation()}
            className="fixed z-[9998] w-[280px] rounded-xl p-3 text-left transition-opacity duration-150"
            style={{
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              backgroundColor: 'var(--adw-popover-bg)',
              boxShadow: 'var(--adw-shadow-popover)',
              color: 'var(--adw-fg)',
              border: '1px solid var(--adw-border)',
            }}
          >
            <div className="text-[11.5px] font-semibold leading-snug" style={{ color: 'var(--adw-accent-text)' }}>
              {typeof hint.title === 'string' ? <SciText text={hint.title} /> : hint.title}
            </div>
            <div className="mt-1 text-[11.5px] leading-relaxed" style={{ color: 'var(--adw-fg-muted)' }}>
              {typeof hint.body === 'string' ? <SciText text={hint.body} /> : hint.body}
            </div>
          </div>,
          document.body
        )}
    </span>
  );
};
