import React, { useEffect, useState } from 'react';
import { AlertCircle, BookOpen, CheckCircle2, FileText, X } from 'lucide-react';
import { ModuleTab } from '../context/EngineeringContext';
import { ALL_MODULE_REFERENCE_DOCS, MODULE_FUNDAMENTALS } from '../thermo/references';
import { MathFormula, SciText } from './MathText';

interface ReferencesDialogProps {
  open: boolean;
  initialModule: ModuleTab;
  onClose: () => void;
}

export const ReferencesDialog: React.FC<ReferencesDialogProps> = ({
  open,
  initialModule,
  onClose,
}) => {
  const [selectedModule, setSelectedModule] = useState<ModuleTab>(initialModule);

  useEffect(() => {
    if (open) {
      setSelectedModule(initialModule);
    }
  }, [open, initialModule]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const doc = MODULE_FUNDAMENTALS[selectedModule] ?? MODULE_FUNDAMENTALS.cycles;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="fundamentos-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl"
        style={{
          backgroundColor: 'var(--adw-popover-bg)',
          boxShadow: 'var(--adw-shadow-popover)',
          border: '1px solid var(--adw-border)',
          color: 'var(--adw-fg)',
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between gap-3 px-5 py-3.5"
          style={{
            backgroundColor: 'var(--adw-headerbar-bg)',
            borderBottom: '1px solid var(--adw-hairline)',
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
              style={{ backgroundColor: 'var(--adw-accent-soft)', color: 'var(--adw-accent-text)' }}
            >
              <BookOpen className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 id="fundamentos-dialog-title" className="truncate text-sm font-bold">
                Fundamentos Físicos, Equações &amp; Referências
              </h2>
              <p className="truncate text-[11px]" style={{ color: 'var(--adw-fg-muted)' }}>
                Transparência metodológica, hipóteses e limites de validade por módulo
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar fundamentos e referências"
            className="adw-icon-btn flex h-8 w-8 shrink-0 items-center justify-center"
            style={{ color: 'var(--adw-fg-muted)' }}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body: module selector + document content */}
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          <aside
            className="flex shrink-0 gap-1 overflow-x-auto p-2.5 md:w-64 md:flex-col md:overflow-y-auto"
            style={{
              backgroundColor: 'var(--adw-sidebar-bg)',
              borderBottom: '1px solid var(--adw-hairline)',
              borderRight: '1px solid var(--adw-hairline)',
            }}
            aria-label="Selecionar módulo para consulta"
          >
            {ALL_MODULE_REFERENCE_DOCS.map((item) => {
              const active = item.moduleId === doc.moduleId;
              return (
                <button
                  key={item.moduleId}
                  type="button"
                  onClick={() => setSelectedModule(item.moduleId)}
                  data-active={active ? 'true' : 'false'}
                  className="adw-nav-item shrink-0 rounded-lg px-2.5 py-2 text-left text-[12px] md:w-full"
                  style={{
                    backgroundColor: active ? 'var(--adw-accent-soft)' : 'transparent',
                    color: active ? 'var(--adw-accent-text)' : 'var(--adw-fg)',
                    fontWeight: active ? 600 : 500,
                  }}
                >
                  {item.title.split('(')[0].trim()}
                </button>
              );
            })}
          </aside>

          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5 text-[13px]">
            <div>
              <h3 className="text-base font-bold" style={{ color: 'var(--adw-fg)' }}>
                <SciText text={doc.title} />
              </h3>
              <div
                className="mt-2 rounded-xl px-3.5 py-2.5 text-[12px]"
                style={{
                  backgroundColor: 'var(--adw-accent-soft)',
                  color: 'var(--adw-accent-text)',
                  border: '1px solid var(--adw-hairline)',
                }}
              >
                <span className="font-semibold">Motor &amp; Escopo: </span>
                <SciText text={doc.engineScope} />
              </div>
              <p className="mt-3 leading-relaxed" style={{ color: 'var(--adw-fg-muted)' }}>
                <SciText text={doc.methodSummary} />
              </p>
            </div>

            {/* Equations rendered via offline KaTeX */}
            <section className="space-y-2">
              <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--adw-fg-subtle)' }}>
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                Equacionamento Principal
              </h4>
              <div className="space-y-2.5">
                {doc.equations.map((eq, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl px-3.5 py-3"
                    style={{
                      backgroundColor: 'var(--adw-card-alt)',
                      border: '1px solid var(--adw-hairline)',
                    }}
                  >
                    <div className="text-xs font-semibold" style={{ color: 'var(--adw-fg)' }}>
                      {eq.name}
                    </div>
                    <div className="mt-1.5 overflow-x-auto">
                      <MathFormula latex={eq.latex} displayMode ariaLabel={eq.formula} />
                    </div>
                    {eq.notes && (
                      <div className="mt-1.5 text-[11.5px] leading-snug" style={{ color: 'var(--adw-fg-muted)' }}>
                        <SciText text={eq.notes} />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>

            {/* Variables */}
            <section className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--adw-fg-subtle)' }}>
                Variáveis &amp; Unidades
              </h4>
              <div
                className="overflow-hidden rounded-xl"
                style={{ border: '1px solid var(--adw-hairline)' }}
              >
                <table className="w-full text-left text-[12px]">
                  <thead style={{ backgroundColor: 'var(--adw-card-alt)', color: 'var(--adw-fg-muted)' }}>
                    <tr>
                      <th className="px-3 py-2 font-semibold">Símbolo</th>
                      <th className="px-3 py-2 font-semibold">Significado</th>
                      <th className="px-3 py-2 font-semibold">Unidades</th>
                    </tr>
                  </thead>
                  <tbody>
                    {doc.variables.map((v, i) => (
                      <tr key={i} style={{ borderTop: '1px solid var(--adw-hairline)' }}>
                        <td className="px-3 py-2 font-semibold whitespace-nowrap" style={{ color: 'var(--adw-accent-text)' }}>
                          {v.latex ? (
                            <MathFormula latex={v.latex} displayMode={false} ariaLabel={v.symbol} />
                          ) : (
                            <SciText text={v.symbol} />
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <SciText text={v.meaning} />
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px]" style={{ color: 'var(--adw-fg-muted)' }}>
                          <SciText text={v.unit} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Hypotheses & Validity */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <section
                className="rounded-xl p-3.5"
                style={{ backgroundColor: 'var(--adw-card-alt)', border: '1px solid var(--adw-hairline)' }}
              >
                <h4 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--adw-fg-subtle)' }}>
                  Hipóteses Adotadas
                </h4>
                <ul className="mt-2 list-disc space-y-1.5 pl-4 text-[12px]" style={{ color: 'var(--adw-fg-muted)' }}>
                  {doc.hypotheses.map((h, i) => (
                    <li key={i}>
                      <SciText text={h} />
                    </li>
                  ))}
                </ul>
              </section>

              <section
                className="rounded-xl p-3.5"
                style={{ backgroundColor: 'var(--adw-card-alt)', border: '1px solid var(--adw-hairline)' }}
              >
                <h4 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--adw-fg-subtle)' }}>
                  Limites de Validade
                </h4>
                <ul className="mt-2 list-disc space-y-1.5 pl-4 text-[12px]" style={{ color: 'var(--adw-fg-muted)' }}>
                  {doc.validityLimits.map((v, i) => (
                    <li key={i}>
                      <SciText text={v} />
                    </li>
                  ))}
                </ul>
              </section>
            </div>

            {/* Bibliography */}
            <section className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--adw-fg-subtle)' }}>
                Referências Bibliográficas &amp; Status de Validação
              </h4>
              <div className="space-y-2">
                {doc.references.map((ref, idx) => {
                  const isPending = ref.status === 'pendente_validacao';
                  return (
                    <div
                      key={idx}
                      className="rounded-xl p-3"
                      style={{
                        backgroundColor: isPending ? 'var(--adw-warning-soft)' : 'var(--adw-card-alt)',
                        border: '1px solid var(--adw-hairline)',
                      }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[12px] font-bold" style={{ color: 'var(--adw-fg)' }}>
                          <SciText text={ref.authorOrOrg} /> — <SciText text={ref.work} />
                        </span>
                        <span
                          className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10.5px] font-semibold"
                          style={{
                            backgroundColor: isPending
                              ? 'var(--adw-warning-soft)'
                              : 'var(--adw-success-soft)',
                            color: isPending ? 'var(--adw-warning)' : 'var(--adw-success)',
                            border: '1px solid var(--adw-hairline)',
                          }}
                        >
                          {isPending ? (
                            <AlertCircle className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          )}
                          {isPending ? 'Pendente de validação' : 'Referência validada'}
                        </span>
                      </div>
                      <p className="mt-1 text-[11.5px]" style={{ color: 'var(--adw-fg-muted)' }}>
                        <SciText text={ref.details} />
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
};
