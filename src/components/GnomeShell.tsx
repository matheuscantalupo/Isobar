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
  WifiOff,
  Wind,
  X,
} from 'lucide-react';
import { ModuleTab, useEngineering } from '../context/EngineeringContext';
import { getPressureUnitLabel } from '../thermo/units';
import { ISOBAR_RELEASES_LATEST_URL, ISOBAR_VERSION } from '../version';
import { AppImageBuildInfo, createPlatformAdapter, detectAppTarget } from '../platform';
import { usePWAInstall } from '../hooks/usePWAInstall';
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
    requestPersistentStorage,
    dismissPersistenceError,
    dismissMigratedNotice,
    coolpropStatus,
  } = useEngineering();

  const pwa = usePWAInstall();
  const isWebTarget = detectAppTarget() === 'web' || persistence.mode === 'indexeddb';
  const baseUrl =
    (import.meta as { env?: Record<string, string | undefined> }).env?.BASE_URL ?? '/';
  const iconSrc = `${baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`}icon.svg`;

  const [mobileOpen, setMobileOpen] = useState(false);
  const [desktopSidebarVisible, setDesktopSidebarVisible] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [unitsOpen, setUnitsOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [donateOpen, setDonateOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [refsOpen, setRefsOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [iosGuideOpen, setIosGuideOpen] = useState(false);
  const [distInfo, setDistInfo] = useState<AppImageBuildInfo | null>(null);

  useEffect(() => {
    if (!aboutOpen) return;
    let active = true;
    const adapter = createPlatformAdapter<Record<string, unknown>, { id: string }>((r) =>
      r && typeof r === 'object' ? (r as Record<string, unknown>) : {}
    );
    void adapter
      .getDistributionInfo()
      .then((info) => {
        if (active) setDistInfo(info);
      })
      .catch(() => {
        if (active) setDistInfo(null);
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
      data-testid="app-shell"
      className="flex min-h-screen lg:h-[100dvh] lg:min-h-0 lg:overflow-hidden"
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
        data-testid="sidebar-aside"
        className={`fixed inset-y-0 left-0 z-50 flex h-[100dvh] min-h-0 w-[256px] shrink-0 flex-col transition-all duration-150 lg:static lg:z-auto lg:h-full ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        } ${desktopSidebarVisible ? 'lg:translate-x-0' : 'lg:hidden'}`}
        style={{
          backgroundColor: 'var(--adw-sidebar-bg)',
          borderRight: '1px solid var(--adw-hairline)',
        }}
      >
        <div
          data-testid="sidebar-header"
          className="flex h-12 shrink-0 items-center justify-between px-3.5"
          style={{ borderBottom: '1px solid var(--adw-hairline)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={iconSrc}
              alt="Isobar"
              className="h-7 w-7 shrink-0 rounded-lg"
            />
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
                  {!pwa.isInstalled && (pwa.isInstallable || pwa.isIOS) && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        if (pwa.isInstallable) {
                          void pwa.install();
                        } else {
                          setIosGuideOpen(true);
                        }
                      }}
                      className="adw-menu-item flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium"
                      style={{ color: 'var(--adw-accent-text)' }}
                    >
                      <Download className="h-4 w-4 opacity-90" aria-hidden="true" />
                      <span>Instalar Isobar Web</span>
                    </button>
                  )}
                  {isWebTarget && (
                    <a
                      href={ISOBAR_RELEASES_LATEST_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                      className="adw-menu-item flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium no-underline"
                      style={{ color: 'var(--adw-fg)' }}
                    >
                      <Download className="h-4 w-4 opacity-75" aria-hidden="true" />
                      <span>Baixar Isobar para Linux</span>
                    </a>
                  )}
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
                    {pwa.offlineReady && ' · Offline pronto'}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        <nav
          data-testid="sidebar-nav"
          className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-y-contain px-2.5 py-3"
        >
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

      <div data-testid="main-pane" className="flex min-w-0 flex-1 flex-col lg:h-full lg:min-h-0">
        <header
          data-testid="header-bar"
          className="z-30 grid h-12 shrink-0 grid-cols-[auto_1fr_auto] items-center gap-3 px-3 sm:px-4"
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

          {/* Headerbar Right Actions: Install PWA, References, PDF Report & Global Units */}
          <div className="relative flex items-center justify-end gap-1.5">
            {!pwa.isInstalled && (pwa.isInstallable || pwa.isIOS) && (
              <button
                type="button"
                onClick={() => {
                  if (pwa.isInstallable) {
                    void pwa.install();
                  } else {
                    setIosGuideOpen(true);
                  }
                }}
                aria-label="Instalar aplicativo web Isobar"
                title="Instalar como aplicativo (PWA)"
                className="adw-btn-secondary flex items-center gap-1.5 px-2.5 py-1 text-[11.5px] font-semibold"
                style={{ color: 'var(--adw-accent-text)' }}
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden xl:inline">Instalar</span>
              </button>
            )}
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

        <main
          data-testid="main-scroll"
          className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain"
        >
          <div className="mx-auto w-full max-w-[1360px] px-4 py-5 sm:px-6">
          {(!pwa.isOnline || pwa.needRefresh || persistence.lastError || persistence.migratedNotice) && (
            <div className="mb-4 space-y-2 adw-no-print">
              {!pwa.isOnline && (
                <AdwBanner tone="warning">
                  <div className="flex items-center gap-2">
                    <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {pwa.offlineReady
                        ? 'Modo offline ativo — recursos e CoolProp WASM carregados do cache local.'
                        : 'Sem conexão de rede — cálculos já carregados continuam operando localmente.'}
                    </span>
                  </div>
                </AdwBanner>
              )}
              {pwa.needRefresh && (
                <AdwBanner tone="info">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span>Nova versão do Isobar disponível em cache.</span>
                    <button
                      type="button"
                      onClick={pwa.applyUpdate}
                      className="rounded px-2 py-0.5 text-[11px] font-semibold underline"
                    >
                      Atualizar agora
                    </button>
                  </div>
                </AdwBanner>
              )}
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
          </div>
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
            <img
              src={iconSrc}
              alt="Ícone do Isobar"
              className="mx-auto mb-3 h-16 w-16 rounded-2xl shadow-sm"
            />
            <h2 id="about-isobar-title" className="text-lg font-bold" style={{ color: 'var(--adw-fg)' }}>
              Isobar {ISOBAR_VERSION}
            </h2>
            <p className="mt-0.5 font-mono text-xs" style={{ color: 'var(--adw-fg-muted)' }}>
              Versão {ISOBAR_VERSION} · Motor CoolProp {coolpropStatus.version ?? '8.0'} Offline
            </p>
            <p className="mt-3 text-[13px] leading-relaxed" style={{ color: 'var(--adw-fg-muted)' }}>
              Suíte offline de engenharia de refrigeração com equações de estado Helmholtz (CoolProp HEOS/VLE
              para 22 fluidos e misturas zeotrópicas), tipografia científica offline (KaTeX), persistência
              {persistence.mode === 'xdg'
                ? ' atômica em diretórios XDG (~/.config/isobar/ e ~/.local/share/isobar/)'
                : persistence.mode === 'indexeddb'
                  ? ' local no navegador (IndexedDB)'
                  : persistence.mode === 'local_fallback'
                    ? ' local secundária no navegador (localStorage — fallback)'
                    : isWebTarget
                      ? ' local no navegador (inicializando)'
                      : ' local (inicializando)'},
              comparador de cenários, relatórios técnicos em PDF e fundamentação bibliográfica auditável.
            </p>

            {(persistence.mode === 'indexeddb' || persistence.mode === 'local_fallback') && (
              <div
                className="mt-3 rounded-xl px-3 py-2 text-left text-[11.5px]"
                style={{
                  backgroundColor: 'var(--adw-card-alt)',
                  border: '1px solid var(--adw-hairline)',
                  color: 'var(--adw-fg-muted)',
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Armazenamento web:{' '}
                    <strong style={{ color: 'var(--adw-fg)' }}>
                      {persistence.mode === 'local_fallback'
                        ? 'localStorage (fallback secundário)'
                        : persistence.persistentStorageGranted
                          ? 'IndexedDB (Persistente)'
                          : 'IndexedDB (Padrão do navegador)'}
                    </strong>
                    {pwa.offlineReady && ' · Cache offline pronto'}
                  </span>
                  {persistence.mode === 'indexeddb' && !persistence.persistentStorageGranted && (
                    <button
                      type="button"
                      onClick={() => void requestPersistentStorage()}
                      className="font-semibold underline"
                      style={{ color: 'var(--adw-accent-text)' }}
                    >
                      Solicitar persistência
                    </button>
                  )}
                </div>
                {persistence.mode === 'local_fallback' && (
                  <div className="mt-1 text-[10.5px]" style={{ color: 'var(--adw-warning)' }}>
                    IndexedDB indisponível ou bloqueado neste ambiente. Exporte backups JSON regularmente.
                  </div>
                )}
              </div>
            )}

            {distInfo?.available && distInfo.downloadUrl ? (
              <div
                className="mt-4 rounded-xl p-3 text-left"
                style={{
                  backgroundColor: 'var(--adw-card-alt)',
                  border: '1px solid var(--adw-border)',
                }}
              >
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--adw-fg-muted)' }}>
                  Pacotes {distInfo.version} (Download Direto)
                </div>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={distInfo.downloadUrl}
                    download={distInfo.filename}
                    className="adw-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold no-underline"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>AppImage x86_64</span>
                  </a>
                  {distInfo.sourceUrl && (
                    <a
                      href={distInfo.sourceUrl}
                      download={`Isobar-${distInfo.version}-source.zip`}
                      className="adw-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold no-underline"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Código-Fonte (.zip)</span>
                    </a>
                  )}
                  {distInfo.checksumsUrl && (
                    <a
                      href={distInfo.checksumsUrl}
                      download={`Isobar-${distInfo.version}-SHA256SUMS.txt`}
                      className="adw-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold no-underline"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>SHA256SUMS.txt</span>
                    </a>
                  )}
                </div>
              </div>
            ) : (
              isWebTarget && (
                <div
                  className="mt-4 rounded-xl p-3 text-left"
                  style={{
                    backgroundColor: 'var(--adw-card-alt)',
                    border: '1px solid var(--adw-border)',
                  }}
                >
                  <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--adw-fg-muted)' }}>
                    Versão Nativa Linux (AppImage)
                  </div>
                  <p className="mb-2 text-[11.5px]" style={{ color: 'var(--adw-fg-muted)' }}>
                    Para persistência nativa XDG e integração com Gear Lever, utilize o pacote AppImage publicado nas Releases do GitHub (repositório atualmente privado até publicação oficial).
                  </p>
                  <a
                    href={ISOBAR_RELEASES_LATEST_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="adw-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold no-underline"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Baixar Isobar para Linux</span>
                  </a>
                </div>
              )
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

      {/* iOS Safari Add to Home Screen guide */}
      {iosGuideOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIosGuideOpen(false);
          }}
        >
          <div
            className="w-full max-w-sm rounded-2xl p-5"
            style={{
              backgroundColor: 'var(--adw-popover-bg)',
              boxShadow: 'var(--adw-shadow-popover)',
              border: '1px solid var(--adw-border)',
            }}
          >
            <h2 className="text-base font-bold">Instalar no iPhone / iPad</h2>
            <p className="mt-2 text-[13px] leading-relaxed" style={{ color: 'var(--adw-fg-muted)' }}>
              1. Toque no ícone <strong>Compartilhar</strong> na barra do Safari.<br />
              2. Selecione <strong>Adicionar à Tela de Início</strong>.<br />
              3. O Isobar abrirá em tela cheia com cache local.
            </p>
            <button
              type="button"
              onClick={() => setIosGuideOpen(false)}
              className="adw-btn-primary mt-4 w-full rounded-lg py-2 text-[13px] font-semibold text-white"
            >
              Fechar
            </button>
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
