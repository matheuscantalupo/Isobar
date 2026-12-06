import React, { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Download,
  Droplets,
  FileDown,
  Flame,
  Gauge,
  GitCompare,
  HeartHandshake,
  Info,
  Keyboard,
  MoreVertical,
  PanelLeft,
  Pipette,
  SlidersHorizontal,
  Snowflake,
  Thermometer,
  Wind,
  X,
} from 'lucide-react';
import { ModuleTab, useEngineering } from '../context/EngineeringContext';
import { getPressureUnitLabel } from '../thermo/units';
import { AdwBanner, AdwViewSwitcher } from './AdwWidgets';
import { DonateDialog } from './DonateDialog';
import { ReferencesDialog } from './ReferencesDialog';
import { ReportDialog } from './ReportDialog';

export type { ModuleTab };

export interface NavGroup {
  title: string;
  items: Array<{
    id: ModuleTab;
    label: string;
    shortcut: string;
    icon: React.FC<{ className?: string }>;
  }>;
}

export const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Termodinâmica',
    items: [
      { id: 'cycles', label: 'Ciclos Frigoríficos', shortcut: '1', icon: Gauge },
      { id: 'compare', label: 'Comparador de Cenários', shortcut: 'c', icon: GitCompare },
      { id: 'diagrams', label: 'Diagramas & Tabelas', shortcut: '2', icon: BarChart3 },
      { id: 'brines', label: 'Fluidos Secundários', shortcut: '3', icon: Droplets },
      { id: 'psychro', label: 'Psicrometria', shortcut: '4', icon: Wind },
    ],
  },
  {
    title: 'Componentes & Rede',
    items: [
      { id: 'piping', label: 'Tubulações & Óleo', shortcut: '5', icon: Pipette },
      { id: 'exchangers', label: 'Trocadores de Calor', shortcut: '6', icon: Flame },
      { id: 'aux', label: 'Válvulas, Carga & Unidades', shortcut: '7', icon: SlidersHorizontal },
    ],
  },
  {
    title: 'Operação & Energia',
    items: [
      { id: 'loads', label: 'Carga Térmica', shortcut: '8', icon: Snowflake },
      { id: 'transient', label: 'Simulação Transiente', shortcut: '9', icon: Thermometer },
      { id: 'system', label: 'Compressores & Sazonal', shortcut: '0', icon: Activity },
      { id: 'evaluation', label: 'Avaliação em Campo', shortcut: '-', icon: CheckCircle2 },
    ],
  },
];

const FLAT_MODULES = NAV_GROUPS.flatMap((g) => g.items);

interface GnomeShellProps {
  activeTab: ModuleTab;
  title: string;
  subtitle: string;
  onSelectTab: (tab: ModuleTab) => void;
  children: React.ReactNode;
}

export const GnomeShell: React.FC<GnomeShellProps> = ({
  activeTab,
  title,
  subtitle,
  onSelectTab,
  children,
}) => {
  const {
    unitSystem,
    siPressureUnit,
    pressureBasis,
    enthalpyDatum,
    setUnitSystem,
    setSiPressureUnit,
    setPressureBasis,
    setEnthalpyDatum,
    persistence,
    dismissPersistenceError,
    dismissMigratedNotice,
    coolpropStatus,
  } = useEngineering();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [desktopSidebarVisible, setDesktopSidebarVisible] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [unitsOpen, setUnitsOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [donateOpen, setDonateOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [refsOpen, setRefsOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [devArtifactsAvailable, setDevArtifactsAvailable] = useState(false);

  useEffect(() => {
    if (!aboutOpen) return;
    let active = true;
    fetch('/api/appimage/info', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { status?: { built?: boolean } } | null) => {
        if (active && data?.status?.built) {
          setDevArtifactsAvailable(true);
        }
      })
      .catch(() => {
        /* Standalone offline AppImage does not expose dev build routes */
      });
    return () => {
      active = false;
    };
  }, [aboutOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        setMenuOpen(false);
        setUnitsOpen(false);
        setAboutOpen(false);
        setDonateOpen(false);
        setShortcutsOpen(false);
        setRefsOpen(false);
        setReportOpen(false);
        setMobileOpen(false);
        return;
      }

      if (e.key === 'F9') {
        e.preventDefault();
        setDesktopSidebarVisible((v) => !v);
        return;
      }

      if (e.ctrlKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setReportOpen(true);
        return;
      }

      if (e.altKey && !e.ctrlKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        onSelectTab('compare');
        return;
      }

      if ((e.ctrlKey || e.altKey) && /^[0-9-]$/.test(e.key)) {
        e.preventDefault();
        const found = FLAT_MODULES.find((m) => m.shortcut === e.key);
        if (found) {
          onSelectTab(found.id);
        }
        return;
      }

      if ((e.ctrlKey && e.key === '/') || (!inEditable && e.key === '?')) {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onSelectTab]);

  const handleSelect = (tab: ModuleTab) => {
    onSelectTab(tab);
    setMobileOpen(false);
  };

  const pBadge = getPressureUnitLabel(unitSystem, pressureBasis, siPressureUnit);

  return (
    <div
      className="flex min-h-screen"
      style={{ backgroundColor: 'var(--adw-window-bg)', color: 'var(--adw-fg)' }}
    >
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/45 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* GNOME 51 AdwNavigationSplitView Sidebar */}
      <aside
        aria-label="Navegação de módulos"
        className={`fixed inset-y-0 left-0 z-50 flex w-[256px] shrink-0 flex-col transition-all duration-150 lg:static ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        } ${desktopSidebarVisible ? 'lg:translate-x-0' : 'lg:hidden'}`}
        style={{
          backgroundColor: 'var(--adw-sidebar-bg)',
          borderRight: '1px solid var(--adw-hairline)',
        }}
      >
        <div
          className="flex h-12 items-center justify-between px-3.5"
          style={{ borderBottom: '1px solid var(--adw-hairline)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
              style={{ backgroundColor: 'var(--adw-accent)', color: '#ffffff' }}
              aria-hidden="true"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M4 18 C7 8, 17 8, 20 18" strokeLinecap="round" />
                <path d="M6 14 L18 14" strokeLinecap="round" />
                <circle cx="9" cy="14" r="1.4" fill="currentColor" stroke="none" />
                <circle cx="15" cy="14" r="1.4" fill="currentColor" stroke="none" />
              </svg>
            </span>
            <span className="truncate text-[14px] font-bold tracking-tight" style={{ color: 'var(--adw-fg)' }}>
              Isobar
            </span>
          </div>

          <div className="relative flex items-center gap-1">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Menu principal"
              aria-expanded={menuOpen}
              className="adw-icon-btn flex h-8 w-8 items-center justify-center rounded-lg"
              style={{ color: 'var(--adw-fg-muted)' }}
            >
              <MoreVertical className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Fechar barra lateral"
              className="adw-icon-btn flex h-8 w-8 items-center justify-center rounded-lg lg:hidden"
              style={{ color: 'var(--adw-fg-muted)' }}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>

            {menuOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setMenuOpen(false)}
                  aria-hidden="true"
                />
                <div
                  role="menu"
                  className="absolute right-0 top-10 z-50 w-60 rounded-xl p-1.5"
                  style={{
                    backgroundColor: 'var(--adw-popover-bg)',
                    boxShadow: 'var(--adw-shadow-popover)',
                    border: '1px solid var(--adw-border)',
                  }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      setRefsOpen(true);
                    }}
                    className="adw-menu-item flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium"
                    style={{ color: 'var(--adw-fg)' }}
                  >
                    <BookOpen className="h-4 w-4 opacity-75" aria-hidden="true" />
                    <span>Fundamentos &amp; Referências</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      setReportOpen(true);
                    }}
                    className="adw-menu-item flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium"
                    style={{ color: 'var(--adw-fg)' }}
                  >
                    <FileDown className="h-4 w-4 opacity-75" aria-hidden="true" />
                    <span>Exportar Relatório (PDF)</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      setShortcutsOpen(true);
                    }}
                    className="adw-menu-item flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium"
                    style={{ color: 'var(--adw-fg)' }}
                  >
                    <Keyboard className="h-4 w-4 opacity-75" aria-hidden="true" />
                    <span>Atalhos de Teclado</span>
                  </button>
                  <div className="my-1" style={{ borderTop: '1px solid var(--adw-hairline)' }} />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      setDonateOpen(true);
                    }}
                    className="adw-menu-item flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium"
                    style={{ color: 'var(--adw-fg)' }}
                  >
                    <HeartHandshake className="h-4 w-4 opacity-80" style={{ color: 'var(--adw-accent-text)' }} aria-hidden="true" />
                    <span>Apoie o Isobar</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      setAboutOpen(true);
                    }}
                    className="adw-menu-item flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium"
                    style={{ color: 'var(--adw-fg)' }}
                  >
                    <Info className="h-4 w-4 opacity-75" aria-hidden="true" />
                    <span>Sobre o Isobar</span>
                  </button>
                  <div className="my-1" style={{ borderTop: '1px solid var(--adw-hairline)' }} />
                  <div className="px-2.5 py-1 text-[11px]" style={{ color: 'var(--adw-fg-muted)' }}>
                    Tema segue automaticamente o sistema
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        <nav className="flex-1 space-y-4 overflow-y-auto px-2.5 py-3">
          {NAV_GROUPS.map((group) => (
            <div key={group.title}>
              <div
                className="mb-1 px-2.5 text-[11px] font-semibold tracking-wide"
                style={{ color: 'var(--adw-fg-subtle)' }}
              >
                {group.title}
              </div>
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => handleSelect(item.id)}
                        aria-current={active ? 'page' : undefined}
                        data-active={active ? 'true' : 'false'}
                        className="adw-nav-item flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-[13px] whitespace-nowrap shrink-0"
                        style={{
                          backgroundColor: active ? 'var(--adw-accent-soft)' : undefined,
                          color: active ? 'var(--adw-accent-text)' : 'var(--adw-fg)',
                          fontWeight: active ? 600 : 500,
                        }}
                      >
                        <Icon className="h-4 w-4 shrink-0 opacity-85" aria-hidden="true" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header
          className="sticky top-0 z-30 grid h-12 grid-cols-[auto_1fr_auto] items-center gap-3 px-3 sm:px-4"
          style={{
            backgroundColor: 'var(--adw-headerbar-bg)',
            borderBottom: '1px solid var(--adw-hairline)',
          }}
        >
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Mostrar painel de navegação"
              className="adw-icon-btn flex h-8 w-8 items-center justify-center rounded-lg lg:hidden"
              style={{ color: 'var(--adw-fg)' }}
            >
              <PanelLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setDesktopSidebarVisible((v) => !v)}
              aria-label={desktopSidebarVisible ? 'Recolher barra lateral' : 'Expandir barra lateral'}
              className="adw-icon-btn hidden h-8 w-8 items-center justify-center rounded-lg lg:flex"
              style={{
                color: 'var(--adw-fg-muted)',
                backgroundColor: desktopSidebarVisible ? undefined : 'var(--adw-accent-soft)',
              }}
            >
              <PanelLeft className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="min-w-0 text-center">
            <h1 className="truncate text-[13.5px] font-bold leading-tight" style={{ color: 'var(--adw-fg)' }}>
              {title}
            </h1>
            <p className="hidden truncate text-[11px] leading-tight sm:block" style={{ color: 'var(--adw-fg-muted)' }}>
              {subtitle}
            </p>
          </div>

          {/* Headerbar Right Actions: References, PDF Report & Global Units */}
          <div className="relative flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setRefsOpen(true)}
              aria-label="Abrir fundamentos físicos e referências bibliográficas"
              title="Fundamentos & Referências"
              className="adw-btn-secondary flex items-center gap-1.5 px-2.5 py-1 text-[11.5px] font-medium"
            >
              <BookOpen className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
              <span className="hidden md:inline">Referências</span>
            </button>

            <button
              type="button"
              onClick={() => setReportOpen(true)}
              aria-label="Exportar relatório técnico em PDF"
              title="Relatório Técnico em PDF (Ctrl+P)"
              className="adw-btn-secondary flex items-center gap-1.5 px-2.5 py-1 text-[11.5px] font-medium"
            >
              <FileDown className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
              <span className="hidden sm:inline">Relatório PDF</span>
            </button>

            <button
              type="button"
              onClick={() => setUnitsOpen((v) => !v)}
              aria-label="Configurar unidades e referência termodinâmica"
              aria-expanded={unitsOpen}
              className="adw-btn-secondary px-2.5 py-1 font-mono text-[11px] font-medium"
              style={
                unitsOpen
                  ? {
                      backgroundColor: 'var(--adw-accent-soft)',
                      color: 'var(--adw-accent-text)',
                    }
                  : { color: 'var(--adw-fg-muted)' }
              }
            >
              {unitSystem} · {enthalpyDatum} · {pBadge}
            </button>

            {unitsOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setUnitsOpen(false)}
                  aria-hidden="true"
                />
                <div
                  role="dialog"
                  aria-label="Preferências de unidades"
                  className="absolute right-0 top-10 z-50 w-80 space-y-3 rounded-xl p-3.5"
                  style={{
                    backgroundColor: 'var(--adw-popover-bg)',
                    boxShadow: 'var(--adw-shadow-popover)',
                    border: '1px solid var(--adw-border)',
                  }}
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>Unidades &amp; Referência</span>
                    <button
                      type="button"
                      onClick={() => setUnitsOpen(false)}
                      aria-label="Fechar preferências"
                      className="adw-icon-btn rounded p-1"
                      style={{ color: 'var(--adw-fg-muted)' }}
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-medium" style={{ color: 'var(--adw-fg-muted)' }}>
                      <span>Sistema &amp; Pressão</span>
                      <span className="font-mono text-[10px] opacity-80">
                        {unitSystem === 'IP' ? '°F · TR · BTU/lb' : '°C · kW · kJ/kg'}
                      </span>
                    </div>
                    <AdwViewSwitcher
                      value={unitSystem === 'IP' ? 'IP' : `SI_${siPressureUnit}`}
                      onChange={(v) => {
                        if (v === 'IP') {
                          setUnitSystem('IP');
                        } else if (v === 'SI_kPa') {
                          setUnitSystem('SI');
                          setSiPressureUnit('kPa');
                        } else {
                          setUnitSystem('SI');
                          setSiPressureUnit('bar');
                        }
                      }}
                      items={[
                        { id: 'SI_bar', label: 'SI (bar)' },
                        { id: 'SI_kPa', label: 'SI (kPa)' },
                        { id: 'IP', label: 'IP (psi)' },
                      ]}
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="text-[11px] font-medium" style={{ color: 'var(--adw-fg-muted)' }}>
                      Base de Pressão
                    </div>
                    <AdwViewSwitcher
                      value={pressureBasis}
                      onChange={(v) => setPressureBasis(v as 'abs' | 'gauge')}
                      items={[
                        { id: 'abs', label: 'Absoluta (a)' },
                        { id: 'gauge', label: 'Manométrica (g)' },
                      ]}
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="text-[11px] font-medium" style={{ color: 'var(--adw-fg-muted)' }}>
                      Datum Entalpia / Entropia
                    </div>
                    <AdwViewSwitcher
                      value={enthalpyDatum}
                      onChange={(v) => setEnthalpyDatum(v as 'IIR' | 'ASHRAE')}
                      items={[
                        { id: 'IIR', label: 'IIR (0 °C)' },
                        { id: 'ASHRAE', label: 'ASHRAE (-40 °C)' },
                      ]}
                    />
                  </div>
                </div>
              </>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-5 sm:px-6">
          {(persistence.lastError || persistence.migratedNotice) && (
            <div className="mb-4 space-y-2 adw-no-print">
              {persistence.lastError && (
                <AdwBanner tone="error">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span>{persistence.lastError}</span>
                    <button
                      type="button"
                      onClick={dismissPersistenceError}
                      className="rounded px-2 py-0.5 text-[11px] font-semibold underline"
                    >
                      Fechar
                    </button>
                  </div>
                </AdwBanner>
              )}
              {persistence.migratedNotice && (
                <AdwBanner tone="success">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span>{persistence.migratedNotice}</span>
                    <button
                      type="button"
                      onClick={dismissMigratedNotice}
                      className="rounded px-2 py-0.5 text-[11px] font-semibold underline"
                    >
                      Fechar
                    </button>
                  </div>
                </AdwBanner>
              )}
            </div>
          )}
          {children}
        </main>
      </div>

      {/* GNOME AdwShortcutsDialog */}
      {shortcutsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="shortcuts-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShortcutsOpen(false);
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl p-5"
            style={{
              backgroundColor: 'var(--adw-popover-bg)',
              boxShadow: 'var(--adw-shadow-popover)',
              border: '1px solid var(--adw-border)',
            }}
          >
            <div className="flex items-center justify-between">
              <h2 id="shortcuts-title" className="text-base font-bold">
                Atalhos de Teclado
              </h2>
              <button
                type="button"
                onClick={() => setShortcutsOpen(false)}
                aria-label="Fechar atalhos"
                className="adw-icon-btn rounded-lg p-1"
                style={{ color: 'var(--adw-fg-muted)' }}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-3 space-y-2 text-xs">
              <div className="flex items-center justify-between py-1">
                <span style={{ color: 'var(--adw-fg-muted)' }}>Alternar entre módulos</span>
                <kbd className="rounded px-2 py-0.5 font-mono" style={{ backgroundColor: 'var(--adw-card-alt)' }}>
                  Alt + 1..9, 0, -, C
                </kbd>
              </div>
              <div className="flex items-center justify-between py-1">
                <span style={{ color: 'var(--adw-fg-muted)' }}>Recolher / expandir barra lateral</span>
                <kbd className="rounded px-2 py-0.5 font-mono" style={{ backgroundColor: 'var(--adw-card-alt)' }}>
                  F9
                </kbd>
              </div>
              <div className="flex items-center justify-between py-1">
                <span style={{ color: 'var(--adw-fg-muted)' }}>Exportar relatório técnico (PDF)</span>
                <kbd className="rounded px-2 py-0.5 font-mono" style={{ backgroundColor: 'var(--adw-card-alt)' }}>
                  Ctrl + P
                </kbd>
              </div>
              <div className="flex items-center justify-between py-1">
                <span style={{ color: 'var(--adw-fg-muted)' }}>Exibir esta janela</span>
                <kbd className="rounded px-2 py-0.5 font-mono" style={{ backgroundColor: 'var(--adw-card-alt)' }}>
                  ? ou Ctrl + /
                </kbd>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* GNOME AdwAboutDialog */}
      {aboutOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="about-isobar-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAboutOpen(false);
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl p-6 text-center"
            style={{
              backgroundColor: 'var(--adw-popover-bg)',
              boxShadow: 'var(--adw-shadow-popover)',
              border: '1px solid var(--adw-border)',
            }}
          >
            <div
              className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl"
              style={{ backgroundColor: 'var(--adw-accent)', color: '#ffffff' }}
            >
              <svg viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden="true">
                <path d="M4 18 C7 8, 17 8, 20 18" strokeLinecap="round" />
                <path d="M6 14 L18 14" strokeLinecap="round" />
                <circle cx="9" cy="14" r="1.4" fill="currentColor" stroke="none" />
                <circle cx="15" cy="14" r="1.4" fill="currentColor" stroke="none" />
              </svg>
            </div>
            <h2 id="about-isobar-title" className="text-lg font-bold" style={{ color: 'var(--adw-fg)' }}>
              Isobar 2.1.2-rc.1
            </h2>
            <p className="mt-0.5 font-mono text-xs" style={{ color: 'var(--adw-fg-muted)' }}>
              Versão 2.1.2-rc.1 · Motor CoolProp {coolpropStatus.version ?? '8.0.1dev'} Offline
            </p>
            <p className="mt-3 text-[13px] leading-relaxed" style={{ color: 'var(--adw-fg-muted)' }}>
              Suíte offline de engenharia de refrigeração com equações de estado Helmholtz (CoolProp HEOS/VLE
              para 22 fluidos e misturas zeotrópicas), tipografia científica offline (KaTeX), persistência
              atômica em diretórios XDG (~/.config/isobar/ e ~/.local/share/isobar/), comparador de cenários,
              relatórios técnicos em PDF e fundamentação bibliográfica auditável.
            </p>
            {devArtifactsAvailable && (
              <div
                className="mt-4 rounded-xl p-3 text-left"
                style={{
                  backgroundColor: 'var(--adw-card-alt)',
                  border: '1px solid var(--adw-border)',
                }}
              >
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--adw-fg-muted)' }}>
                  Pacotes 2.1.2-rc.1 (Download Direto)
                </div>
                <div className="flex flex-wrap gap-2">
                  <a
                    href="/api/appimage/download"
                    download="Isobar-2.1.2-rc.1-x86_64.AppImage"
                    className="adw-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold no-underline"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>AppImage x86_64</span>
                  </a>
                  <a
                    href="/api/source/download"
                    download="Isobar-2.1.2-rc.1-source.zip"
                    className="adw-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold no-underline"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Código-Fonte (.zip)</span>
                  </a>
                  <a
                    href="/api/checksums/download"
                    download="Isobar-2.1.2-rc.1-SHA256SUMS.txt"
                    className="adw-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold no-underline"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>SHA256SUMS.txt</span>
                  </a>
                </div>
              </div>
            )}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setAboutOpen(false);
                  setDonateOpen(true);
                }}
                className="adw-btn-secondary inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-semibold"
              >
                <HeartHandshake className="h-4 w-4" style={{ color: 'var(--adw-accent-text)' }} aria-hidden="true" />
                <span>Apoie o Isobar</span>
              </button>
              <button
                type="button"
                onClick={() => setAboutOpen(false)}
                className="adw-btn-primary rounded-lg px-5 py-2 text-[13px] font-semibold text-white"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      <DonateDialog open={donateOpen} onClose={() => setDonateOpen(false)} />

      <ReferencesDialog
        open={refsOpen}
        initialModule={activeTab}
        onClose={() => setRefsOpen(false)}
      />

      <ReportDialog
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        activeTab={activeTab}
        moduleTitle={title}
        moduleSubtitle={subtitle}
      />
    </div>
  );
};
