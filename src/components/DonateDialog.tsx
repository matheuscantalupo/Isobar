import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, HeartHandshake, ShieldCheck, X } from 'lucide-react';
import { PIX_DONATION_CONFIG } from '../config/donations';
import { buildPixBrCode, generatePixQrDataUrl } from '../utils/pixBrCode';

interface DonateDialogProps {
  open: boolean;
  onClose: () => void;
}

export const DonateDialog: React.FC<DonateDialogProps> = ({ open, onClose }) => {
  const brCode = useMemo(() => buildPixBrCode(PIX_DONATION_CONFIG), []);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const codeRef = useRef<HTMLTextAreaElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setCopied(false);
    setCopyFeedback(null);

    generatePixQrDataUrl(brCode)
      .then((url) => {
        if (!cancelled) {
          setQrDataUrl(url);
          setQrError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setQrError(err instanceof Error ? err.message : 'Falha ao gerar QR Code offline.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, brCode]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleCopyPix = async () => {
    let ok = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(brCode);
        ok = true;
      }
    } catch {
      ok = false;
    }

    if (!ok && codeRef.current) {
      try {
        codeRef.current.focus();
        codeRef.current.select();
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      }
    }

    if (ok) {
      setCopied(true);
      setCopyFeedback('Código Pix copiado para a área de transferência.');
      window.setTimeout(() => setCopied(false), 3200);
    } else {
      codeRef.current?.focus();
      codeRef.current?.select();
      setCopyFeedback('Selecione o código acima e pressione Ctrl+C para copiar.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="donate-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl"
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
              <HeartHandshake className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 id="donate-dialog-title" className="truncate text-sm font-bold">
                Apoie o Isobar
              </h2>
              <p className="truncate text-[11px]" style={{ color: 'var(--adw-fg-muted)' }}>
                Contribuição voluntária via Pix · Operação 100% offline
              </p>
            </div>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Fechar janela Apoie o Isobar"
            className="adw-icon-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
            style={{ color: 'var(--adw-fg-muted)' }}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Content */}
        <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto px-5 py-4 text-[12.5px]">
          <p className="leading-relaxed" style={{ color: 'var(--adw-fg-muted)' }}>
            O <strong style={{ color: 'var(--adw-fg)' }}>Isobar</strong> é um software livre,
            independente e 100% offline, mantido sem anúncios, sem rastreamento e sem funções
            bloqueadas. Se a suíte contribui para seus estudos ou projetos em refrigeração, considere
            apoiar voluntariamente seu desenvolvimento.
          </p>

          {/* Side-by-side QR Code + Beneficiary Identification */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[204px_1fr]">
            <div
              className="flex flex-col items-center justify-center rounded-xl p-3"
              style={{
                backgroundColor: 'var(--adw-card-alt)',
                border: '1px solid var(--adw-hairline)',
              }}
            >
              {qrDataUrl ? (
                <div
                  className="rounded-xl p-2 shadow-xs"
                  style={{ backgroundColor: '#ffffff', border: '1px solid rgba(0, 0, 6, 0.12)' }}
                >
                  <img
                    src={qrDataUrl}
                    alt="QR Code Pix estático para apoio voluntário ao Isobar"
                    width={160}
                    height={160}
                    data-testid="pix-qr-image"
                    className="block h-[160px] w-[160px]"
                  />
                </div>
              ) : qrError ? (
                <div className="py-6 text-center text-xs" style={{ color: 'var(--adw-error)' }}>
                  {qrError}
                </div>
              ) : (
                <div className="py-12 text-xs" style={{ color: 'var(--adw-fg-muted)' }}>
                  Gerando QR Code…
                </div>
              )}
              <p className="mt-2 text-center text-[11.5px] font-medium" style={{ color: 'var(--adw-fg)' }}>
                Escaneie no app do banco
              </p>
            </div>

            <div
              className="flex flex-col justify-between rounded-xl p-3.5 text-[12px]"
              style={{
                backgroundColor: 'var(--adw-card-alt)',
                border: '1px solid var(--adw-hairline)',
              }}
            >
              <div>
                <div className="flex items-center gap-1.5 font-semibold" style={{ color: 'var(--adw-fg)' }}>
                  <ShieldCheck className="h-4 w-4 shrink-0" style={{ color: 'var(--adw-success)' }} aria-hidden="true" />
                  <span>Identificação do recebedor</span>
                </div>
                <dl className="mt-2.5 space-y-2 text-[11.5px]">
                  <div>
                    <dt style={{ color: 'var(--adw-fg-subtle)' }}>Nome completo</dt>
                    <dd className="font-semibold" style={{ color: 'var(--adw-fg)' }}>
                      {PIX_DONATION_CONFIG.fullName}
                    </dd>
                  </div>
                  <div>
                    <dt style={{ color: 'var(--adw-fg-subtle)' }}>Localidade</dt>
                    <dd className="font-medium" style={{ color: 'var(--adw-fg)' }}>
                      {PIX_DONATION_CONFIG.merchantCity} — {PIX_DONATION_CONFIG.stateCode}
                    </dd>
                  </div>
                  <div>
                    <dt style={{ color: 'var(--adw-fg-subtle)' }}>Chave aleatória Pix</dt>
                    <dd className="break-all font-mono text-[11px]" style={{ color: 'var(--adw-fg)' }}>
                      {PIX_DONATION_CONFIG.pixKey}
                    </dd>
                  </div>
                </dl>
              </div>
              <p className="mt-3 text-[10.5px] leading-snug" style={{ color: 'var(--adw-fg-subtle)' }}>
                Pix estático sem valor predefinido. Confira os dados do recebedor exibidos pelo sistema
                DICT do seu banco antes de concluir.
              </p>
            </div>
          </div>

          {/* Copia e Cola */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="pix-copia-cola-field"
                className="text-[12px] font-semibold"
                style={{ color: 'var(--adw-fg)' }}
              >
                Pix Copia e Cola (BR Code estático)
              </label>
              <button
                type="button"
                onClick={handleCopyPix}
                className="adw-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-semibold text-white"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copiar código Pix</span>
                  </>
                )}
              </button>
            </div>
            <textarea
              ref={codeRef}
              id="pix-copia-cola-field"
              readOnly
              rows={3}
              value={brCode}
              onClick={(e) => (e.target as HTMLTextAreaElement).select()}
              className="adw-input min-h-[62px] w-full resize-none whitespace-pre-wrap break-all font-mono text-[11px] leading-snug select-all"
              aria-label="Código Pix Copia e Cola completo"
            />
            {copyFeedback && (
              <div
                role="status"
                aria-live="polite"
                className="text-[11.5px] font-medium"
                style={{ color: copied ? 'var(--adw-success)' : 'var(--adw-fg-muted)' }}
              >
                {copyFeedback}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div
          className="flex items-center justify-end px-5 py-3"
          style={{ borderTop: '1px solid var(--adw-hairline)' }}
        >
          <button
            type="button"
            onClick={onClose}
            className="adw-btn-secondary px-4 py-1.5 text-[12.5px] font-semibold"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
