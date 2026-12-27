import React, { useDeferredValue, useMemo, useState } from 'react';
import { ArrowRight, Download } from 'lucide-react';
import {
  ColdRoomInput,
  INSULATION_MATERIALS,
  InsulationMaterialId,
  PRODUCT_CATALOG,
  calculateColdRoomLoad,
} from '../thermo/coldRoomLoad';
import { useEngineering } from '../context/EngineeringContext';
import {
  convertAreaFromM2,
  convertPowerFromKW,
  convertUFromWm2K,
  downloadCsvFile,
} from '../thermo/units';
import { SciText, Sym } from './MathText';
import {
  AdwBanner,
  AdwComboRow,
  AdwMetricTile,
  AdwPreferencesGroup,
  AdwSpinRow,
  AdwUnitSpinRow,
} from './AdwWidgets';

export const ColdRoomModule: React.FC = () => {
  const { unitSystem, sendToCycles, coolpropTick } = useEngineering();
  const [input, setInput] = useState<ColdRoomInput>({
    lengthM: 8,
    widthM: 6,
    heightM: 3.5,
    ambientTempC: 32,
    ambientRhPct: 65,
    roomTempC: -18,
    floorGroundTempC: 18,
    insulationId: 'pur',
    wallThicknessMm: 150,
    productId: 'beef',
    dailyIntakeKg: 2500,
    storedMassKg: 14000,
    productInletTempC: 4,
    productTargetTempC: -18,
    airChangesPerDay: 4,
    lightingWM2: 10,
    fanPowerKW: 1.6,
    peopleCount: 2,
    operatingHoursPerDay: 18,
    safetyFactorPct: 10,
    altitudeM: 0,
    roomRhPct: 85,
    surfaceResistanceM2KW: 0.17,
    lightingHoursPerDay: 8,
    peopleHoursPerDay: 4,
    personHeatKW: 0.27,
  });

  const deferredInput = useDeferredValue(input);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- coolpropTick triggers recalculation after CoolProp WASM loads
  const out = useMemo(() => calculateColdRoomLoad(deferredInput), [deferredInput, coolpropTick]);
  const update = <K extends keyof ColdRoomInput>(k: K, v: ColdRoomInput[K]) =>
    setInput((p) => ({ ...p, [k]: v }));

  const breakdown = [
    { label: 'Transmissão (Paredes, Teto, Piso)', kw: out.transmissionKW, color: 'var(--adw-accent)' },
    { label: 'Resfriamento / Congelamento do Produto', kw: out.productCoolingKW, color: 'var(--adw-orange)' },
    { label: 'Calor de Respiração', kw: out.respirationKW, color: 'var(--adw-success)' },
    { label: 'Infiltração (Abertura de Portas)', kw: out.infiltrationKW, color: 'var(--adw-purple)' },
    { label: 'Cargas Internas (Luzes, Forçadores, Pessoas)', kw: out.internalKW, color: 'var(--adw-warning)' },
  ];

  const qUnit = unitSystem === 'IP' ? 'TR' : 'kW';

  const handleExportCsv = () => {
    downloadCsvFile(
      'isobar-carga-termica-camara.csv',
      ['Parcela de Carga', `Potência 24h [${qUnit}]`, 'Participação [%]'],
      [
        ...breakdown.map((b) => [
          b.label,
          convertPowerFromKW(b.kw, unitSystem).value.toFixed(3),
          out.baseLoad24hKW > 0 ? ((b.kw / out.baseLoad24hKW) * 100).toFixed(1) : '0.0',
        ]),
        ['Total Base 24h', convertPowerFromKW(out.baseLoad24hKW, unitSystem).value.toFixed(3), '100.0'],
        [`Capacidade Evaporador (${deferredInput.operatingHoursPerDay} h/d + seg.)`, convertPowerFromKW(out.peakEvaporatorKW, unitSystem).value.toFixed(3), '-'],
      ]
    );
  };

  return (
    <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
      <aside className="w-full shrink-0 space-y-4 lg:w-[360px] adw-no-print">
        <AdwPreferencesGroup
          title="Geometria &amp; Isolamento"
          description={
            unitSystem === 'IP'
              ? `Vol. ${(out.volumeM3 * 35.3147).toFixed(0)} ft³ · Área ${convertAreaFromM2(out.surfaceAreaM2, unitSystem).value.toFixed(0)} ft² · U = ${convertUFromWm2K(out.uValueWallWM2K, unitSystem).value.toFixed(3)} ${convertUFromWm2K(out.uValueWallWM2K, unitSystem).unit} (parede/teto/piso)`
              : `Volume ${out.volumeM3.toFixed(1)} m³ · Área ${out.surfaceAreaM2.toFixed(1)} m² · U_par/teto = ${out.uValueWallWM2K.toFixed(3)} · U_piso = ${out.uValueFloorWM2K.toFixed(3)} W/m²·K`
          }
        >
          <AdwUnitSpinRow id="cr-l" quantity="length" label="Comprimento" step={0.5} min={1} max={100} value={input.lengthM} onChange={(v) => update('lengthM', v)} />
          <AdwUnitSpinRow id="cr-w" quantity="length" label="Largura" step={0.5} min={1} max={100} value={input.widthM} onChange={(v) => update('widthM', v)} />
          <AdwUnitSpinRow id="cr-h" quantity="length" label="Altura Interna" step={0.5} min={2} max={20} value={input.heightM} onChange={(v) => update('heightM', v)} />
          <AdwComboRow
            id="cr-ins"
            label="Isolante Térmico"
            value={input.insulationId}
            onChange={(v) => update('insulationId', v as InsulationMaterialId)}
            options={Object.values(INSULATION_MATERIALS).map((m) => ({ value: m.id, label: m.name }))}
          />
          <AdwUnitSpinRow id="cr-thick" quantity="diameter" label="Espessura Painel" step={10} min={40} max={300} value={input.wallThicknessMm} onChange={(v) => update('wallThicknessMm', v)} />
          <AdwUnitSpinRow id="cr-tamb" quantity="temp" label="Temperatura Externa" step={1} min={-10} max={50} value={input.ambientTempC} onChange={(v) => update('ambientTempC', v)} />
          <AdwUnitSpinRow id="cr-troom" quantity="temp" label="Temperatura Câmara" step={1} min={-45} max={20} value={input.roomTempC} onChange={(v) => update('roomTempC', v)} />
        </AdwPreferencesGroup>

        <AdwPreferencesGroup title="Movimentação de Produto &amp; Regime">
          <AdwComboRow
            id="cr-prod"
            label="Produto"
            value={input.productId}
            onChange={(v) => update('productId', v)}
            options={PRODUCT_CATALOG.map((p) => ({ value: p.id, label: p.name }))}
          />
          <AdwUnitSpinRow id="cr-kg" quantity="mass" label="Entrada Diária (24h)" step={100} min={0} max={200000} value={input.dailyIntakeKg} onChange={(v) => update('dailyIntakeKg', v)} />
          <AdwUnitSpinRow id="cr-pin" quantity="temp" label="T Entrada Produto" step={1} min={-30} max={45} value={input.productInletTempC} onChange={(v) => update('productInletTempC', v)} />
          <AdwUnitSpinRow id="cr-pout" quantity="temp" label="T Final Produto" step={1} min={-40} max={20} value={input.productTargetTempC} onChange={(v) => update('productTargetTempC', v)} />
          <AdwSpinRow id="cr-ach" label="Trocas de Ar" unit="/dia" step={0.5} min={0} max={40} value={input.airChangesPerDay} onChange={(v) => update('airChangesPerDay', v)} />
          <AdwSpinRow
            id="cr-oph"
            label="Operação Compressor"
            hint={{
              title: 'Regime diário de operação',
              body: 'Câmaras de congelados usam tipicamente 16–18 h/dia para compensar ciclos de degelo elétrico ou a gás quente sem subdimensionar os evaporadores.',
            }}
            unit="h/d"
            step={1}
            min={4}
            max={24}
            value={input.operatingHoursPerDay}
            onChange={(v) => update('operatingHoursPerDay', v)}
          />
          <AdwSpinRow id="cr-sf" label="Fator de Segurança" unit="%" step={2} min={0} max={30} value={input.safetyFactorPct} onChange={(v) => update('safetyFactorPct', v)} />
        </AdwPreferencesGroup>

        <AdwPreferencesGroup title="Premissas Configuráveis" collapsible defaultOpen={false}>
          <AdwUnitSpinRow
            id="cr-alt"
            quantity="length"
            label="Altitude Local"
            step={50}
            min={0}
            max={4000}
            value={input.altitudeM ?? 0}
            onChange={(v) => update('altitudeM', v)}
          />
          <AdwSpinRow
            id="cr-roomrh"
            label="UR Interna Câmara"
            unit="%"
            step={5}
            min={45}
            max={98}
            value={input.roomRhPct ?? 85}
            onChange={(v) => update('roomRhPct', v)}
          />
          <AdwSpinRow
            id="cr-surfres"
            ariaLabel="Resistência Superficial (Rsi + Rse)"
            label={
              <span>
                Resistência Superficial (<Sym base="R" sub="si" /> + <Sym base="R" sub="se" />)
              </span>
            }
            unit="m²·K/W"
            step={0.02}
            min={0.05}
            max={0.4}
            value={input.surfaceResistanceM2KW ?? 0.17}
            onChange={(v) => update('surfaceResistanceM2KW', v)}
          />
          <AdwSpinRow
            id="cr-lighth"
            label="Iluminação Ativa"
            unit="h/d"
            step={1}
            min={0}
            max={24}
            value={input.lightingHoursPerDay ?? 8}
            onChange={(v) => update('lightingHoursPerDay', v)}
          />
          <AdwSpinRow
            id="cr-peoph"
            label="Ocupação Equipe"
            unit="h/d"
            step={1}
            min={0}
            max={24}
            value={input.peopleHoursPerDay ?? 4}
            onChange={(v) => update('peopleHoursPerDay', v)}
          />
          <AdwSpinRow
            id="cr-personkw"
            label="Calor por Pessoa"
            unit="kW"
            step={0.02}
            min={0.1}
            max={0.6}
            value={input.personHeatKW ?? 0.27}
            onChange={(v) => update('personHeatKW', v)}
          />
        </AdwPreferencesGroup>
      </aside>

      <div className="min-w-0 flex-1 space-y-4">
        {out.warnings.length > 0 && (
          <AdwBanner tone="warning">
            <SciText text={out.warnings.join(' ')} />
          </AdwBanner>
        )}

        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <AdwMetricTile
            highlight
            label="Capacidade Requerida"
            value={convertPowerFromKW(out.peakEvaporatorKW, unitSystem).value.toFixed(2)}
            unit={qUnit}
            detail={`Regime ${deferredInput.operatingHoursPerDay} h/dia`}
          />
          <AdwMetricTile
            label="Média 24h (+Segurança)"
            value={convertPowerFromKW(out.safetyLoad24hKW, unitSystem).value.toFixed(2)}
            unit={qUnit}
            detail={`Base líquida ${convertPowerFromKW(out.baseLoad24hKW, unitSystem).value.toFixed(2)} ${qUnit}`}
          />
          <AdwMetricTile
            label="Energia Diária"
            value={out.totalDailyKWh.toFixed(0)}
            unit="kWh/d"
            detail={
              unitSystem === 'IP'
                ? `${(out.peakEvaporatorKW * 3412.14).toFixed(0)} BTU/h`
                : `${(out.peakEvaporatorKW * 859.8).toFixed(0)} kcal/h`
            }
          />
          <AdwMetricTile
            label="Carga Específica"
            value={
              unitSystem === 'IP'
                ? ((out.peakEvaporatorKW * 3412.14) / (out.volumeM3 * 35.3147)).toFixed(1)
                : ((out.peakEvaporatorKW * 1000) / out.volumeM3).toFixed(1)
            }
            unit={unitSystem === 'IP' ? 'BTU/h·ft³' : 'W/m³'}
            detail={`Infiltração ${convertPowerFromKW(out.infiltrationKW, unitSystem).value.toFixed(2)} ${qUnit}`}
          />
        </div>

        <div
          className="adw-no-print flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-2 text-xs"
          style={{
            backgroundColor: 'var(--adw-card-bg)',
            border: '1px solid var(--adw-hairline)',
          }}
        >
          <span style={{ color: 'var(--adw-fg-muted)' }}>
            Deseja simular a planta com esta capacidade calculada?
          </span>
          <button
            type="button"
            onClick={() =>
              sendToCycles({
                coolingCapacityKW: Number(out.peakEvaporatorKW.toFixed(2)),
                tEvapC: Math.max(-50, input.roomTempC - 8),
                tCondC: Math.max(25, input.ambientTempC + 10),
              })
            }
            className="adw-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px]"
          >
            <span>Enviar para Ciclos</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="adw-card overflow-hidden">
          <div
            className="flex items-center justify-between gap-2 px-4 py-3"
            style={{ borderBottom: '1px solid var(--adw-hairline)' }}
          >
            <h3 className="text-[12px] font-semibold" style={{ color: 'var(--adw-fg)' }}>
              Composição da Carga Térmica (Base 24 h)
            </h3>
            <button
              type="button"
              onClick={handleExportCsv}
              className="adw-no-print adw-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px]"
            >
              <Download className="h-3 w-3" aria-hidden="true" />
              <span>CSV</span>
            </button>
          </div>
          <div>
            {breakdown.map((row, idx) => {
              const pct = out.baseLoad24hKW > 0 ? (row.kw / out.baseLoad24hKW) * 100 : 0;
              return (
                <div
                  key={row.label}
                  className="px-4 py-3"
                  style={idx > 0 ? { borderTop: '1px solid var(--adw-hairline)' } : undefined}
                >
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="font-medium" style={{ color: 'var(--adw-fg)' }}>
                      {row.label}
                    </span>
                    <span className="font-mono tabular-nums" style={{ color: 'var(--adw-fg-muted)' }}>
                      {convertPowerFromKW(row.kw, unitSystem).value.toFixed(2)} {qUnit} ({pct.toFixed(1)}%)
                    </span>
                  </div>
                  <div
                    className="h-2 w-full overflow-hidden rounded-full"
                    style={{ backgroundColor: 'var(--adw-card-alt)' }}
                  >
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.min(100, pct)}%`,
                        backgroundColor: row.color,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <AdwPreferencesGroup title="Premissas &amp; Limitações do Modelo" collapsible defaultOpen={false}>
          <div className="p-3.5 space-y-1.5 text-[11.5px]" style={{ color: 'var(--adw-fg-muted)' }}>
            {out.assumptions.map((a) => (
              <div key={a}>
                • <SciText text={a} />
              </div>
            ))}
          </div>
        </AdwPreferencesGroup>
      </div>
    </div>
  );
};
