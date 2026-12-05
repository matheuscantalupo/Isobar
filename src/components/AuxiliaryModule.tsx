import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { REFRIGERANT_LIST } from '../thermo/refrigerants';
import {
  ChargeEstimateInput,
  ExpansionValveInput,
  UnitCategory,
  convertEngineeringUnits,
  estimateRefrigerantCharge,
  sizeExpansionValve,
} from '../thermo/evaluation';
import { useEngineering } from '../context/EngineeringContext';
import {
  convertDeltaPFromBar,
  convertMassFlowFromKgH,
  convertMassFromKg,
  convertPressureFromBar,
} from '../thermo/units';
import { Sym } from './MathText';
import {
  AdwBanner,
  AdwComboRow,
  AdwInfoRow,
  AdwMetricTile,
  AdwPreferencesGroup,
  AdwSpinRow,
  AdwUnitSpinRow,
  AdwViewSwitcher,
} from './AdwWidgets';

const UNIT_OPTIONS: Record<UnitCategory, Array<{ value: string; label: string }>> = {
  power: [
    { value: 'kW', label: 'kW (Quilowatt)' },
    { value: 'TR', label: 'TR (Ton. Refrigeração)' },
    { value: 'kcal_h', label: 'kcal/h' },
    { value: 'BTU_h', label: 'BTU/h' },
    { value: 'hp', label: 'HP' },
  ],
  pressure: [
    { value: 'bar', label: 'bar (abs)' },
    { value: 'kPa', label: 'kPa' },
    { value: 'MPa', label: 'MPa' },
    { value: 'psi', label: 'psia' },
    { value: 'atm', label: 'atm' },
  ],
  temperature: [
    { value: 'C', label: '°C (Celsius)' },
    { value: 'K', label: 'K (Kelvin)' },
    { value: 'F', label: '°F (Fahrenheit)' },
  ],
  enthalpy: [
    { value: 'kJ_kg', label: 'kJ/kg' },
    { value: 'kcal_kg', label: 'kcal/kg' },
    { value: 'BTU_lb', label: 'BTU/lb' },
  ],
  mass_flow: [
    { value: 'kg_s', label: 'kg/s' },
    { value: 'kg_h', label: 'kg/h' },
    { value: 'lb_min', label: 'lb/min' },
    { value: 'lb_h', label: 'lb/h' },
  ],
};

export const AuxiliaryModule: React.FC = () => {
  const { unitSystem, siPressureUnit, pressureBasis, valveSeed, coolpropTick } = useEngineering();
  const [subTab, setSubTab] = useState<'valve' | 'charge' | 'units'>('valve');

  const [valveInput, setValveInput] = useState<ExpansionValveInput>({
    refrigerantId: 'R449A',
    coolingCapacityKW: 35,
    tEvapC: -10,
    tCondC: 40,
    subcoolK: 4,
    superheatK: 6,
    liquidLineDropBar: 0.25,
    evapDistributorDropBar: 0.7,
  });

  useEffect(() => {
    if (!valveSeed) return;
    setSubTab('valve');
    setValveInput((prev) => ({
      ...prev,
      refrigerantId: valveSeed.refrigerantId,
      coolingCapacityKW: Number(Math.max(0.5, valveSeed.coolingCapacityKW).toFixed(2)),
      tEvapC: Math.max(-50, Math.min(20, Math.round(valveSeed.tEvapC * 10) / 10)),
      tCondC: Math.max(10, Math.min(65, Math.round(valveSeed.tCondC * 10) / 10)),
      subcoolK: valveSeed.subcoolK,
      superheatK: valveSeed.superheatK,
    }));
  }, [valveSeed]);

  const [chargeInput, setChargeInput] = useState<ChargeEstimateInput>({
    refrigerantId: 'R448A',
    tEvapC: -10,
    tCondC: 40,
    evapVolumeLiters: 45,
    evapLiquidFillPct: 35,
    condVolumeLiters: 38,
    condLiquidFillPct: 30,
    receiverVolumeLiters: 60,
    receiverFillPct: 30,
    liquidLineLengthM: 25,
    liquidLineIdMm: 16.92,
    suctionLineLengthM: 25,
    suctionLineIdMm: 38.23,
  });

  const [unitCat, setUnitCat] = useState<UnitCategory>('power');
  const [fromUnit, setFromUnit] = useState('TR');
  const [unitValue, setUnitValue] = useState(10);

  const dValve = useDeferredValue(valveInput);
  const dCharge = useDeferredValue(chargeInput);

  const valveOut = useMemo(
    () => (subTab === 'valve' ? sizeExpansionValve(dValve) : null),
    [subTab, dValve, coolpropTick]
  );
  const chargeOut = useMemo(
    () => (subTab === 'charge' ? estimateRefrigerantCharge(dCharge) : null),
    [subTab, dCharge, coolpropTick]
  );
  const convRows = useMemo(
    () => (subTab === 'units' ? convertEngineeringUnits(unitCat, fromUnit, unitValue) : []),
    [subTab, unitCat, fromUnit, unitValue]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 adw-no-print">
        <AdwViewSwitcher
          value={subTab}
          onChange={(v) => setSubTab(v as 'valve' | 'charge' | 'units')}
          items={[
            { id: 'valve', label: 'Válvula de Expansão (Kv / Cv)' },
            { id: 'charge', label: 'Carga de Refrigerante (kg)' },
            { id: 'units', label: 'Conversor Técnico HVAC/R' },
          ]}
        />
      </div>

      {subTab === 'valve' && valveOut && (
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
          <aside className="w-full shrink-0 space-y-4 lg:w-[360px] adw-no-print">
            <AdwPreferencesGroup title="Condições da Válvula de Expansão">
              <AdwComboRow
                id="val-ref"
                label="Fluido Refrigerante"
                value={valveInput.refrigerantId}
                onChange={(v) => setValveInput((p) => ({ ...p, refrigerantId: v }))}
                options={REFRIGERANT_LIST.map((r) => ({ value: r.id, label: `${r.id} (${r.safetyClass}, GWP ${r.gwp})` }))}
              />
              <AdwUnitSpinRow
                id="val-q0"
                quantity="power"
                ariaLabel="Capacidade Q0"
                label={
                  <span>
                    Capacidade <Sym base="Q" sub="0" />
                  </span>
                }
                step={2}
                min={0.5}
                max={1500}
                value={valveInput.coolingCapacityKW}
                onChange={(v) => setValveInput((p) => ({ ...p, coolingCapacityKW: v }))}
              />
              <AdwUnitSpinRow
                id="val-te"
                quantity="temp"
                ariaLabel="Temperatura de Evaporação"
                label={
                  <span>
                    <Sym base="T" sub="evap" /> (Evaporação)
                  </span>
                }
                step={1}
                min={-50}
                max={20}
                value={valveInput.tEvapC}
                onChange={(v) => setValveInput((p) => ({ ...p, tEvapC: v }))}
              />
              <AdwUnitSpinRow
                id="val-tc"
                quantity="temp"
                ariaLabel="Temperatura de Condensação"
                label={
                  <span>
                    <Sym base="T" sub="cond" /> (Condensação)
                  </span>
                }
                step={1}
                min={10}
                max={65}
                value={valveInput.tCondC}
                onChange={(v) => setValveInput((p) => ({ ...p, tCondC: v }))}
              />
              <AdwUnitSpinRow
                id="val-sc"
                quantity="deltaT"
                label="Subresfriamento"
                hint={{
                  title: 'Subresfriamento na entrada do orifício',
                  body: 'Garante coluna 100% líquida antes da válvula. Sem subresfriamento suficiente ocorre flash gas prévio, derrubando a vazão mássica da válvula.',
                }}
                step={1}
                min={0}
                max={25}
                value={valveInput.subcoolK}
                onChange={(v) => setValveInput((p) => ({ ...p, subcoolK: v }))}
              />
              <AdwUnitSpinRow
                id="val-dpliq"
                quantity="deltaP"
                label="Perda Linha Líquido"
                step={0.05}
                min={0}
                max={4}
                value={valveInput.liquidLineDropBar}
                onChange={(v) => setValveInput((p) => ({ ...p, liquidLineDropBar: v }))}
              />
              <AdwUnitSpinRow
                id="val-dpdist"
                quantity="deltaP"
                label="Perda Distribuidor"
                step={0.1}
                min={0}
                max={3}
                value={valveInput.evapDistributorDropBar}
                onChange={(v) => setValveInput((p) => ({ ...p, evapDistributorDropBar: v }))}
              />
            </AdwPreferencesGroup>
          </aside>

          <div className="min-w-0 flex-1 space-y-4">
            {valveOut.warnings.length > 0 && (
              <AdwBanner tone="warning">{valveOut.warnings.join(' ')}</AdwBanner>
            )}

            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              <AdwMetricTile
                highlight
                label={
                  <span>
                    Coeficiente <Sym base="K" sub="v" /> Requerido
                  </span>
                }
                value={valveOut.kvFactorM3H.toFixed(3)}
                unit="m³/h"
                detail={
                  <span>
                    <Sym base="C" sub="v" /> = {valveOut.cvFactorGPM.toFixed(3)} GPM
                  </span>
                }
              />
              <AdwMetricTile
                label="ΔP Líquido na Válvula"
                value={convertDeltaPFromBar(valveOut.netDeltaPBar, unitSystem, siPressureUnit).value.toFixed(
                  unitSystem === 'SI' && siPressureUnit === 'kPa' ? 0 : 2
                )}
                unit={convertDeltaPFromBar(valveOut.netDeltaPBar, unitSystem, siPressureUnit).unit}
                detail={
                  <span>
                    <Sym base="P" sub="cond" />{' '}
                    {convertPressureFromBar(valveOut.pCondBar, unitSystem, pressureBasis, siPressureUnit).value.toFixed(
                      unitSystem === 'SI' && siPressureUnit === 'kPa' ? 0 : 2
                    )}{' '}
                    → <Sym base="P" sub="evap" />{' '}
                    {convertPressureFromBar(valveOut.pEvapBar, unitSystem, pressureBasis, siPressureUnit).value.toFixed(
                      unitSystem === 'SI' && siPressureUnit === 'kPa' ? 0 : 2
                    )}{' '}
                    {convertPressureFromBar(valveOut.pEvapBar, unitSystem, pressureBasis, siPressureUnit).unit}
                  </span>
                }
              />
              <AdwMetricTile
                label="Vazão Mássica"
                value={convertMassFlowFromKgH(valveOut.massFlowKgH, unitSystem).value.toFixed(1)}
                unit={unitSystem === 'IP' ? 'lb/h' : 'kg/h'}
                detail={
                  <span>
                    <Sym base="ρ" sub="líq" /> = {(unitSystem === 'IP' ? valveOut.liquidDensityKgM3 * 0.062428 : valveOut.liquidDensityKgM3).toFixed(unitSystem === 'IP' ? 1 : 0)}{' '}
                    {unitSystem === 'IP' ? 'lb/ft³' : 'kg/m³'}
                  </span>
                }
              />
              <AdwMetricTile
                label="Flash Gas Após Orifício"
                value={`${valveOut.inletQualityAfterExpansionPct.toFixed(1)}%`}
                detail={valveOut.flashGasRisk ? 'Atenção: flash prévio' : 'Coluna líquida íntegra'}
              />
            </div>
          </div>
        </div>
      )}

      {subTab === 'charge' && chargeOut && (
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
          <aside className="w-full shrink-0 space-y-4 lg:w-[360px] adw-no-print">
            <AdwPreferencesGroup title="Inventário de Trocadores &amp; Vaso">
              <AdwComboRow
                id="chg-ref"
                label="Fluido Refrigerante"
                value={chargeInput.refrigerantId}
                onChange={(v) => setChargeInput((p) => ({ ...p, refrigerantId: v }))}
                options={REFRIGERANT_LIST.map((r) => ({ value: r.id, label: `${r.id} (${r.safetyClass}, GWP ${r.gwp})` }))}
              />
              <AdwSpinRow
                id="chg-evap"
                label="Vol. Interno Evaporador"
                unit="L"
                step={5}
                min={1}
                max={2000}
                value={chargeInput.evapVolumeLiters}
                onChange={(v) => setChargeInput((p) => ({ ...p, evapVolumeLiters: v }))}
              />
              <AdwSpinRow
                id="chg-cond"
                label="Vol. Interno Condensador"
                unit="L"
                step={5}
                min={1}
                max={2000}
                value={chargeInput.condVolumeLiters}
                onChange={(v) => setChargeInput((p) => ({ ...p, condVolumeLiters: v }))}
              />
              <AdwSpinRow
                id="chg-rec"
                label="Reservatório de Líquido"
                hint={{
                  title: 'Critério de segurança de 80%',
                  body: 'Por norma (EN 378 / ASHRAE 15), um reservatório deve comportar toda a carga em pump-down sem ultrapassar 80% do volume interno à temperatura máxima ambiente.',
                }}
                unit="L"
                step={5}
                min={0}
                max={5000}
                value={chargeInput.receiverVolumeLiters}
                onChange={(v) => setChargeInput((p) => ({ ...p, receiverVolumeLiters: v }))}
              />
            </AdwPreferencesGroup>

            <AdwPreferencesGroup title="Redes de Interligação">
              <AdwUnitSpinRow
                id="chg-llen"
                quantity="length"
                label="Comp. Linha de Líquido"
                step={2}
                min={0}
                max={500}
                value={chargeInput.liquidLineLengthM}
                onChange={(v) => setChargeInput((p) => ({ ...p, liquidLineLengthM: v }))}
              />
              <AdwUnitSpinRow
                id="chg-lid"
                quantity="diameter"
                label="DI Linha de Líquido"
                step={1}
                min={5}
                max={120}
                value={chargeInput.liquidLineIdMm}
                onChange={(v) => setChargeInput((p) => ({ ...p, liquidLineIdMm: v }))}
              />
              <AdwUnitSpinRow
                id="chg-slen"
                quantity="length"
                label="Comp. Linha de Sucção"
                step={2}
                min={0}
                max={500}
                value={chargeInput.suctionLineLengthM}
                onChange={(v) => setChargeInput((p) => ({ ...p, suctionLineLengthM: v }))}
              />
              <AdwUnitSpinRow
                id="chg-sid"
                quantity="diameter"
                label="DI Linha de Sucção"
                step={2}
                min={8}
                max={200}
                value={chargeInput.suctionLineIdMm}
                onChange={(v) => setChargeInput((p) => ({ ...p, suctionLineIdMm: v }))}
              />
            </AdwPreferencesGroup>
          </aside>

          <div className="min-w-0 flex-1 space-y-4">
            <AdwBanner tone={chargeOut.receiverCanHoldPumpdown ? 'success' : 'warning'}>
              {chargeOut.receiverCanHoldPumpdown
                ? `Reservatório comporta recolhimento total (pump-down) dentro do limite de 80% (${convertMassFromKg(chargeOut.maxSafeReceiverCapacityKg, unitSystem).value.toFixed(1)} ${unitSystem === 'IP' ? 'lb' : 'kg'} máx).`
                : `Atenção: carga total (${convertMassFromKg(chargeOut.totalChargeKg, unitSystem).value.toFixed(1)} ${unitSystem === 'IP' ? 'lb' : 'kg'}) excede a capacidade segura de 80% do reservatório (${convertMassFromKg(chargeOut.maxSafeReceiverCapacityKg, unitSystem).value.toFixed(1)} ${unitSystem === 'IP' ? 'lb' : 'kg'}).`}
            </AdwBanner>

            <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
              <AdwMetricTile
                highlight
                label="Carga Total Estimada"
                value={convertMassFromKg(chargeOut.totalChargeKg, unitSystem).value.toFixed(2)}
                unit={unitSystem === 'IP' ? 'lb' : 'kg'}
                detail={`Capac. segura reservatório: ${convertMassFromKg(chargeOut.maxSafeReceiverCapacityKg, unitSystem).value.toFixed(1)} ${unitSystem === 'IP' ? 'lb' : 'kg'}`}
              />
              <AdwMetricTile
                label="Trocadores (Evap + Cond)"
                value={convertMassFromKg(chargeOut.evapChargeKg + chargeOut.condChargeKg, unitSystem).value.toFixed(2)}
                unit={unitSystem === 'IP' ? 'lb' : 'kg'}
                detail={`Evap ${convertMassFromKg(chargeOut.evapChargeKg, unitSystem).value.toFixed(1)} · Cond ${convertMassFromKg(chargeOut.condChargeKg, unitSystem).value.toFixed(1)} ${unitSystem === 'IP' ? 'lb' : 'kg'}`}
              />
              <AdwMetricTile
                label="Linhas + Reservatório"
                value={convertMassFromKg(
                  chargeOut.receiverChargeKg +
                    chargeOut.liquidLineChargeKg +
                    chargeOut.suctionLineChargeKg,
                  unitSystem
                ).value.toFixed(2)}
                unit={unitSystem === 'IP' ? 'lb' : 'kg'}
                detail={`Líq. ${convertMassFromKg(chargeOut.liquidLineChargeKg, unitSystem).value.toFixed(1)} · Rec. ${convertMassFromKg(chargeOut.receiverChargeKg, unitSystem).value.toFixed(1)} ${unitSystem === 'IP' ? 'lb' : 'kg'}`}
              />
            </div>

            <AdwPreferencesGroup title="Detalhamento de Massa por Componente">
              <AdwInfoRow label="Evaporador" value={`${convertMassFromKg(chargeOut.evapChargeKg, unitSystem).value.toFixed(2)} ${unitSystem === 'IP' ? 'lb' : 'kg'}`} />
              <AdwInfoRow label="Condensador" value={`${convertMassFromKg(chargeOut.condChargeKg, unitSystem).value.toFixed(2)} ${unitSystem === 'IP' ? 'lb' : 'kg'}`} />
              <AdwInfoRow label="Reservatório de Líquido (operação)" value={`${convertMassFromKg(chargeOut.receiverChargeKg, unitSystem).value.toFixed(2)} ${unitSystem === 'IP' ? 'lb' : 'kg'}`} />
              <AdwInfoRow label="Linha de Líquido" value={`${convertMassFromKg(chargeOut.liquidLineChargeKg, unitSystem).value.toFixed(2)} ${unitSystem === 'IP' ? 'lb' : 'kg'}`} />
              <AdwInfoRow label="Linha de Sucção" value={`${convertMassFromKg(chargeOut.suctionLineChargeKg, unitSystem).value.toFixed(2)} ${unitSystem === 'IP' ? 'lb' : 'kg'}`} />
              <AdwInfoRow label="Total do Sistema" value={`${convertMassFromKg(chargeOut.totalChargeKg, unitSystem).value.toFixed(2)} ${unitSystem === 'IP' ? 'lb' : 'kg'}`} accent />
            </AdwPreferencesGroup>
          </div>
        </div>
      )}

      {subTab === 'units' && (
        <div className="mx-auto max-w-3xl space-y-4">
          <AdwPreferencesGroup title="Conversor de Grandezas de Refrigeração">
            <AdwComboRow
              id="unit-cat"
              label="Grandeza Física"
              value={unitCat}
              onChange={(v) => {
                const cat = v as UnitCategory;
                setUnitCat(cat);
                setFromUnit(UNIT_OPTIONS[cat][0].value);
              }}
              options={[
                { value: 'power', label: 'Capacidade / Potência Térmica' },
                { value: 'pressure', label: 'Pressão Absoluta' },
                { value: 'temperature', label: 'Temperatura' },
                { value: 'enthalpy', label: 'Entalpia Específica' },
                { value: 'mass_flow', label: 'Vazão Mássica' },
              ]}
            />
            <AdwComboRow
              id="unit-from"
              label="Unidade de Origem"
              value={fromUnit}
              onChange={setFromUnit}
              options={UNIT_OPTIONS[unitCat]}
            />
            <AdwSpinRow
              id="unit-val"
              label="Valor de Entrada"
              step={1}
              min={-500}
              max={1000000}
              value={unitValue}
              onChange={setUnitValue}
            />
          </AdwPreferencesGroup>

          <AdwPreferencesGroup title="Equivalências Convertidas">
            {convRows.map((row) => (
              <AdwInfoRow
                key={row.unit}
                label={row.label}
                value={Math.abs(row.value) >= 1000 ? row.value.toFixed(1) : row.value.toFixed(4)}
                accent={row.unit === fromUnit}
              />
            ))}
          </AdwPreferencesGroup>
        </div>
      )}
    </div>
  );
};
