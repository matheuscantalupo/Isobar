import React, { useEffect, useState } from 'react';
import { CheckCircle2, FileDown, Loader2, X } from 'lucide-react';
import { ModuleTab, useEngineering } from '../context/EngineeringContext';
import { generateTechnicalPdfReport, PdfReportSections } from '../reports/pdfReport';
import { AdwBanner } from './AdwWidgets';

interface ReportDialogProps {
  open: boolean;
  onClose: () => void;
  activeTab: ModuleTab;
  moduleTitle: string;
  moduleSubtitle: string;
}

export const ReportDialog: React.FC<ReportDialogProps> = ({
  open,
  onClose,
  activeTab,
  moduleTitle,
  moduleSubtitle,
}) => {
  const {
    unitSystem,
    siPressureUnit,
    pressureBasis,
    enthalpyDatum,
    coolpropStatus,
    savedScenarios,
  } = useEngineering();

  const [reportTitle, setReportTitle] = useState(`Relatório Técnico — ${moduleTitle}`);
  const [projectName, setProjectName] = useState('');
  const [authorName, setAuthorName] = useState('');
  const [notes, setNotes] = useState('');
  const [sections, setSections] = useState<PdfReportSections>({
    includeMetadataAndParams: true,
    includeResultsAndTables: true,
    includeCharts: true,
    includeAssumptionsAndLimits: true,
    includeReferences: true,
  });
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setReportTitle(`Relatório Técnico — ${moduleTitle}`);
      setErrorMsg(null);
      setSuccessMsg(null);
    }
  }, [open, moduleTitle]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const toggleSection = (key: keyof PdfReportSections) => {
    setSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await generateTechnicalPdfReport({
        reportTitle: reportTitle.trim() || `Relatório Técnico — ${moduleTitle}`,
        projectName: projectName.trim(),
        authorName: authorName.trim(),
        notes,
        activeTab,
        moduleTitle,
        moduleSubtitle,
        unitSystem,
        siPressureUnit,
        pressureBasis,
        enthalpyDatum,
        coolpropStatus,
        savedScenarios,
        sections,
      });
      setSuccessMsg(
        `PDF "${res.filename}" gerado com sucesso (${res.pageCount} página(s), ${res.chartsIncluded} gráfico(s) incorporado(s)).`
      );
    } catch (err) {
      setErrorMsg(
        `Falha ao gerar o relatório PDF: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-report-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !generating) onClose();
      }}
    >
      <form
        onSubmit={handleGenerate}
        className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl"
        style={{
          backgroundColor: 'var(--adw-popover-bg)',
          boxShadow: 'var(--adw-shadow-popover)',
          border: '1px solid var(--adw-border)',
          color: 'var(--adw-fg)',
        }}
      >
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
              <FileDown className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 id="pdf-report-dialog-title" className="truncate text-sm font-bold">
                Exportar Relatório Técnico em PDF
              </h2>
              <p className="truncate text-[11px]" style={{ color: 'var(--adw-fg-muted)' }}>
                Geração offline estruturada · {moduleTitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={generating}
            onClick={onClose}
            aria-label="Fechar janela de relatório PDF"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-[var(--adw-card-hover)]"
            style={{ color: 'var(--adw-fg-muted)' }}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {errorMsg && <AdwBanner tone="error">{errorMsg}</AdwBanner>}
          {successMsg && <AdwBanner tone="success">{successMsg}</AdwBanner>}

          <div className="space-y-3">
            <div>
              <label htmlFor="pdf-report-title" className="mb-1 block font-semibold">
                Título do Documento
              </label>
              <input
                id="pdf-report-title"
                type="text"
                value={reportTitle}
                onChange={(e) => setReportTitle(e.target.value)}
                className="adw-input w-full"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="pdf-project-name" className="mb-1 block font-semibold">
                  Projeto / Instalação
                </label>
                <input
                  id="pdf-project-name"
                  type="text"
                  placeholder="Ex.: Câmara Resfriados Ala B"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  className="adw-input w-full"
                />
              </div>
              <div>
                <label htmlFor="pdf-author-name" className="mb-1 block font-semibold">
                  Responsável Técnico / CREA
                </label>
                <input
                  id="pdf-author-name"
                  type="text"
                  placeholder="Opcional"
                  value={authorName}
                  onChange={(e) => setAuthorName(e.target.value)}
                  className="adw-input w-full"
                />
              </div>
            </div>

            <div>
              <label htmlFor="pdf-notes" className="mb-1 block font-semibold">
                Notas e Recomendações Técnicas
              </label>
              <textarea
                id="pdf-notes"
                rows={3}
                placeholder="Observações operacionais, considerações de campo ou justificativas de projeto…"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="adw-input w-full resize-y py-2"
              />
            </div>
          </div>

          <div
            className="space-y-2 rounded-xl p-3.5"
            style={{ backgroundColor: 'var(--adw-card-alt)', border: '1px solid var(--adw-hairline)' }}
          >
            <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--adw-fg-subtle)' }}>
              Seções Incluídas no PDF
            </div>
            {(
              [
                ['includeMetadataAndParams', 'Identificação, unidades ativas, motor CoolProp e parâmetros'],
                ['includeResultsAndTables', 'KPIs calculados e tabelas visíveis do módulo atual'],
                ['includeCharts', 'Gráficos e esquemáticos ativos (renderizados em PNG alta definição)'],
                ['includeAssumptionsAndLimits', 'Alertas de execução, hipóteses e limites de validade'],
                ['includeReferences', 'Equacionamento principal e referências bibliográficas'],
              ] as Array<[keyof PdfReportSections, string]>
            ).map(([key, label]) => (
              <label key={key} className="flex cursor-pointer items-center gap-2.5 py-0.5 text-[12px]">
                <input
                  type="checkbox"
                  checked={sections[key]}
                  onChange={() => toggleSection(key)}
                  className="h-4 w-4 rounded accent-[var(--adw-accent)]"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </div>

        <div
          className="flex items-center justify-end gap-2.5 px-5 py-3.5"
          style={{
            backgroundColor: 'var(--adw-headerbar-bg)',
            borderTop: '1px solid var(--adw-hairline)',
          }}
        >
          <button
            type="button"
            disabled={generating}
            onClick={onClose}
            className="adw-btn-secondary px-4 py-2 text-xs font-semibold"
          >
            Fechar
          </button>
          <button
            type="submit"
            disabled={generating}
            className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold text-white transition-opacity disabled:opacity-60"
            style={{ backgroundColor: 'var(--adw-accent)' }}
          >
            {generating ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>Gerando PDF…</span>
              </>
            ) : (
              <>
                {successMsg ? (
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>Gerar &amp; Baixar PDF</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
};
