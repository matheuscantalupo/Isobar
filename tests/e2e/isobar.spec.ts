import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const EVIDENCE_DIR = path.resolve('.playwright-cli/evidence');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

const ARCH_OPTIONS = [
  { id: 'single', label: '1 Estágio (Simples)' },
  { id: 'ihx', label: '1 Estágio + Trocador Interno (IHX)' },
  { id: 'two_stage', label: '2 Estágios (Flash Tank)' },
  { id: 'two_stage_subcooler', label: '2 Estágios (Subresfriador / Economizer)' },
  { id: 'cascade', label: 'Ciclo em Cascata (BT / AT)' },
  { id: 'flooded', label: 'Evaporador Inundado (Bomba)' },
  { id: 'transcritical', label: 'Transcrítico (Gas Cooler)' },
] as const;

async function setTheme(page: Page, theme: 'light' | 'dark') {
  await page.evaluate((t) => {
    document.documentElement.setAttribute('data-theme', t);
  }, theme);
  await page.waitForTimeout(120);
}

async function selectArchitecture(page: Page, optionLabel: string) {
  const trigger = page.locator('#cycle-arch');
  await trigger.click();
  const listbox = page.locator('[role="listbox"]');
  await expect(listbox).toBeVisible();
  const opt = listbox.locator('[role="option"]', { hasText: optionLabel }).first();
  await opt.click();
  await expect(listbox).toBeHidden();
  await page.waitForTimeout(180);
}

test.describe('Isobar 2.2.0-rc.9 E2E', () => {
  test('CoolProp WASM loads and home screen renders cleanly without console errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (!text.includes('WebSocket') && !text.includes('favicon')) errors.push(text);
      }
    });

    await page.goto('/');
    await expect(page.getByTestId('kpi-cop')).toBeVisible();
    await expect(page.getByTestId('cycle-schematic')).toBeVisible();

    await page.waitForTimeout(1500);
    const copText = await page.getByTestId('kpi-cop').innerText();
    expect(copText).toMatch(/[0-9]+\.[0-9]+/);
    expect(errors, `Console/page errors: ${errors.join('; ')}`).toHaveLength(0);
  });

  test('AdwSelect hover contrast, keyboard navigation, and click selection in light and dark themes', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('cycle-schematic')).toBeVisible();

    for (const theme of ['light', 'dark'] as const) {
      await setTheme(page, theme);
      const trigger = page.locator('#cycle-arch');
      const initialValueText = (await trigger.innerText()).trim();
      await trigger.click();
      const listbox = page.locator('[role="listbox"]');
      await expect(listbox).toBeVisible();

      const targetOpt = listbox.locator('[role="option"]').nth(2);
      const targetLabel = (await targetOpt.innerText()).trim();
      const beforeBg = await targetOpt.evaluate((el) => getComputedStyle(el).backgroundColor);
      await targetOpt.hover();
      await page.waitForTimeout(120);
      const afterBg = await targetOpt.evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(await targetOpt.getAttribute('data-hovered')).toBe('true');
      expect(afterBg, `Hover bg must differ from rest bg in ${theme} mode`).not.toBe(beforeBg);
      expect((await trigger.innerText()).trim()).toBe(initialValueText);

      await page.screenshot({
        path: path.join(EVIDENCE_DIR, `adwselect-hover-${theme}.png`),
        fullPage: false,
      });

      await page.keyboard.press('ArrowDown');
      expect(await trigger.getAttribute('aria-activedescendant')).toBeTruthy();
      await page.keyboard.press('Escape');
      await expect(listbox).toBeHidden();
      expect((await trigger.innerText()).trim()).toBe(initialValueText);

      // Actual click selects option
      await trigger.click();
      await expect(listbox).toBeVisible();
      await listbox.locator('[role="option"]', { hasText: targetLabel }).first().click();
      await expect(listbox).toBeHidden();
      expect((await trigger.innerText()).trim()).toContain(targetLabel);

      // Restore initial option before next theme loop
      await selectArchitecture(page, '1 Estágio (Simples)');
    }
  });

  test('Pin Reference and Saved Scenarios buttons provide hover, active/open, and hover-when-active visual feedback', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('btn-pin-reference')).toBeVisible();

    const pinBtn = page.getByTestId('btn-pin-reference');
    const savedBtn = page.getByTestId('btn-saved-scenarios');

    for (const theme of ['light', 'dark'] as const) {
      await setTheme(page, theme);

      // Pin button: idle -> hover (must not activate!) -> click (active) -> hover-when-active -> reset
      await page.mouse.move(10, 10);
      await page.waitForTimeout(100);
      const pinRest = await pinBtn.evaluate((el) => ({
        bg: getComputedStyle(el).backgroundColor,
        border: getComputedStyle(el).borderColor,
      }));
      await pinBtn.hover();
      await page.waitForTimeout(160);
      const pinHover = await pinBtn.evaluate((el) => ({
        bg: getComputedStyle(el).backgroundColor,
        border: getComputedStyle(el).borderColor,
      }));
      expect(pinHover.bg, `Pin idle hover bg must differ (${theme})`).not.toBe(pinRest.bg);
      expect(await pinBtn.getAttribute('data-state')).toBe('idle');

      await pinBtn.screenshot({
        path: path.join(EVIDENCE_DIR, `btn-pin-hover-${theme}.png`),
      });

      await pinBtn.click();
      await expect(pinBtn).toHaveAttribute('data-state', 'active');
      await page.mouse.move(10, 10);
      await page.waitForTimeout(160);
      const pinActive = await pinBtn.evaluate((el) => ({
        bg: getComputedStyle(el).backgroundColor,
        border: getComputedStyle(el).borderColor,
      }));
      await pinBtn.hover();
      await page.waitForTimeout(160);
      const pinActiveHover = await pinBtn.evaluate((el) => ({
        bg: getComputedStyle(el).backgroundColor,
        border: getComputedStyle(el).borderColor,
      }));
      expect(pinActiveHover.bg, `Pin active hover bg must differ (${theme})`).not.toBe(pinActive.bg);
      await pinBtn.screenshot({
        path: path.join(EVIDENCE_DIR, `btn-pin-active-hover-${theme}.png`),
      });
      await pinBtn.click();
      await expect(pinBtn).toHaveAttribute('data-state', 'idle');

      // Saved button: idle -> hover (must not open!) -> click (open) -> hover-when-open -> close
      await page.mouse.move(10, 10);
      await page.waitForTimeout(100);
      const savedRest = await savedBtn.evaluate((el) => getComputedStyle(el).backgroundColor);
      await savedBtn.hover();
      await page.waitForTimeout(160);
      const savedHover = await savedBtn.evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(savedHover, `Saved idle hover bg must differ (${theme})`).not.toBe(savedRest);
      expect(await savedBtn.getAttribute('data-state')).toBe('idle');
      await savedBtn.screenshot({
        path: path.join(EVIDENCE_DIR, `btn-saved-hover-${theme}.png`),
      });

      await savedBtn.click();
      await expect(savedBtn).toHaveAttribute('data-state', 'open');
      await page.mouse.move(10, 10);
      await page.waitForTimeout(160);
      const savedOpen = await savedBtn.evaluate((el) => getComputedStyle(el).backgroundColor);
      await savedBtn.hover();
      await page.waitForTimeout(160);
      const savedOpenHover = await savedBtn.evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(savedOpenHover, `Saved open hover bg must differ (${theme})`).not.toBe(savedOpen);
      await savedBtn.screenshot({
        path: path.join(EVIDENCE_DIR, `btn-saved-open-hover-${theme}.png`),
      });

      // Capture toolbar strip for quick visual review
      await page.screenshot({
        path: path.join(EVIDENCE_DIR, `controls-strip-${theme}.png`),
        fullPage: false,
      });

      await page.mouse.click(10, 200);
      await expect(savedBtn).toHaveAttribute('data-state', 'idle');
    }
  });

  test('Independent scrolling for sidebar and main pane at 1440x900 and drawer scroll at 390x844', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 600 });
    await page.goto('/');
    await expect(page.getByTestId('sidebar-nav')).toBeVisible();
    await expect(page.getByTestId('main-scroll')).toBeVisible();

    const sidebar = page.getByTestId('sidebar-nav');
    const main = page.getByTestId('main-scroll');
    const sidebarHeader = page.getByTestId('sidebar-header');
    const headerBar = page.getByTestId('header-bar');

    // A: Wheel over sidebar scrolls only sidebar (when overflowing)
    const sbMetrics = await sidebar.evaluate((el) => ({
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
    }));
    const mainBeforeA = await main.evaluate((el) => el.scrollTop);
    const sbBox = (await sidebar.boundingBox())!;
    await page.mouse.move(sbBox.x + sbBox.width / 2, sbBox.y + sbBox.height / 2);
    await page.mouse.wheel(0, 320);
    await page.waitForTimeout(200);
    const sbAfterA = await sidebar.evaluate((el) => el.scrollTop);
    const mainAfterA = await main.evaluate((el) => el.scrollTop);
    if (sbMetrics.scrollHeight > sbMetrics.clientHeight) {
      expect(sbAfterA).toBeGreaterThan(0);
    }
    expect(mainAfterA).toBe(mainBeforeA);

    // B: Wheel over main scrolls only main
    const mainBox = (await main.boundingBox())!;
    await page.mouse.move(mainBox.x + mainBox.width / 2, mainBox.y + 120);
    await page.mouse.wheel(0, 480);
    await page.waitForTimeout(200);
    const sbAfterB = await sidebar.evaluate((el) => el.scrollTop);
    const mainAfterB = await main.evaluate((el) => el.scrollTop);
    expect(mainAfterB).toBeGreaterThan(0);
    expect(sbAfterB).toBe(sbAfterA);

    // C: Overscroll at sidebar bottom does NOT leak into main
    await sidebar.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await page.mouse.move(sbBox.x + sbBox.width / 2, sbBox.y + sbBox.height / 2);
    await page.mouse.wheel(0, 400);
    await page.waitForTimeout(160);
    expect(await main.evaluate((el) => el.scrollTop)).toBe(mainAfterB);

    // D: Headers stay pinned inside viewport
    const sbhBox = (await sidebarHeader.boundingBox())!;
    const hbBox = (await headerBar.boundingBox())!;
    expect(sbhBox.y).toBeGreaterThanOrEqual(-1);
    expect(sbhBox.y).toBeLessThan(10);
    expect(hbBox.y).toBeGreaterThanOrEqual(-1);
    expect(hbBox.y).toBeLessThan(10);

    // Also capture 1440x900 desktop scrolled state
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(150);
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, 'layout-independent-scroll-1440x900.png'),
      fullPage: false,
    });

    // E: Mobile 390x844 drawer opens, scrolls internally, closes, and restores main interaction
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.getByRole('button', { name: 'Mostrar painel de navegação' }).click();
    const drawerNav = page.getByTestId('sidebar-nav');
    await expect(drawerNav).toBeVisible();
    await page.waitForTimeout(180);
    await drawerNav.evaluate((el) => {
      el.scrollTop = 100;
    });
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, 'layout-mobile-drawer-390x844.png'),
      fullPage: false,
    });
    await page.getByRole('button', { name: 'Fechar barra lateral' }).click();
    await page.waitForTimeout(180);
    await expect(page.getByTestId('kpi-cop')).toBeVisible();
  });

  test('All 7 architectures render with zero missing states and valid overview/detailed schematics', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('cycle-schematic')).toBeVisible();

    for (const arch of ARCH_OPTIONS) {
      await selectArchitecture(page, arch.label);
      const schematic = page.getByTestId('cycle-schematic');
      await expect(schematic).toHaveAttribute('data-architecture', arch.id);

      await page.getByTestId('schematic-mode-detailed').click();
      await expect(schematic).toHaveAttribute('data-detail-mode', 'detailed');
      await expect(page.getByTestId('schematic-legend')).toBeVisible();

      // Zero missing states allowed anywhere
      await expect(schematic.locator('[data-missing-state="true"]')).toHaveCount(0);

      // Every visible pipe MUST have a strictly safe flow direction arrow with zero diagnostics & zero DOM collisions
      const arrowCheck = await schematic.evaluate((el) => {
        const svg = el.querySelector('svg[data-arrow-diagnostics-failed]');
        const failed = Number(svg?.getAttribute('data-arrow-diagnostics-failed') ?? '99');
        const failedIds = svg?.getAttribute('data-arrow-diagnostics-ids') ?? '';
        const pipeIds = Array.from(el.querySelectorAll('svg[data-arrow-diagnostics-failed] [data-pipe-id]'))
          .filter((p) => !p.hasAttribute('data-flow-arrow'))
          .map((p) => p.getAttribute('data-pipe-id')!);
        const arrowEls = Array.from(el.querySelectorAll<SVGGElement>('svg [data-flow-arrow]'));
        const arrowIds = new Set(arrowEls.map((a) => a.getAttribute('data-flow-arrow')!));
        const missing = pipeIds.filter((id) => !arrowIds.has(id));
        const allSvgEls = Array.from(el.querySelectorAll('svg *'));
        const lastEqIdx = allSvgEls.reduce(
          (max, node, i) => (node.hasAttribute('data-equipment-id') ? i : max),
          -1
        );
        const lastNodeIdx = allSvgEls.reduce(
          (max, node, i) => (node.hasAttribute('data-state-node') ? i : max),
          -1
        );
        const firstArrowIdx = allSvgEls.findIndex((node) => node.hasAttribute('data-flow-arrow'));

        // Real DOM bounding box collision verification (arrow polygons vs nodes, badges, equipment labels, circuit labels, other arrows)
        const hits = (r1: DOMRect, r2: DOMRect, tol = 1.0) =>
          !(r1.right - tol <= r2.left || r2.right - tol <= r1.left || r1.bottom - tol <= r2.top || r2.bottom - tol <= r1.top);
        const domCollisions: string[] = [];
        const arrowRects = arrowEls.map((a) => ({
          id: a.getAttribute('data-flow-arrow') || '?',
          rect: (a.querySelector('polygon') ?? a).getBoundingClientRect(),
        }));
        const targets: Array<{ kind: string; id: string; rect: DOMRect }> = [];
        for (const n of Array.from(el.querySelectorAll('svg [data-state-node] circle'))) {
          if (n.hasAttribute('data-hitbox')) continue;
          targets.push({ kind: 'node', id: n.closest('[data-state-node]')?.getAttribute('data-state-node') || '?', rect: n.getBoundingClientRect() });
        }
        for (const b of Array.from(el.querySelectorAll('svg [data-state-badge]'))) {
          targets.push({ kind: 'badge', id: b.getAttribute('data-state-badge') || '?', rect: b.getBoundingClientRect() });
        }
        for (const lbl of Array.from(el.querySelectorAll('svg [data-equipment-label]'))) {
          targets.push({ kind: 'eq-label', id: lbl.getAttribute('data-equipment-label') || '?', rect: lbl.getBoundingClientRect() });
        }
        for (const cl of Array.from(el.querySelectorAll('svg [data-circuit-label]'))) {
          targets.push({ kind: 'circuit-label', id: cl.getAttribute('data-circuit-label') || '?', rect: cl.getBoundingClientRect() });
        }
        for (const a of arrowRects) {
          for (const t of targets) {
            if (hits(a.rect, t.rect, 0.5)) {
              domCollisions.push(`arrow:${a.id}↔${t.kind}:${t.id}`);
            }
          }
        }
        for (let i = 0; i < arrowRects.length; i++) {
          for (let j = i + 1; j < arrowRects.length; j++) {
            if (hits(arrowRects[i].rect, arrowRects[j].rect, 0.5)) {
              domCollisions.push(`arrow:${arrowRects[i].id}↔arrow:${arrowRects[j].id}`);
            }
          }
        }

        return {
          failed,
          failedIds,
          pipeCount: pipeIds.length,
          arrowCount: arrowEls.length,
          missing,
          domCollisions,
          arrowsAboveNodesAndEq: firstArrowIdx > lastEqIdx && firstArrowIdx > lastNodeIdx,
        };
      });
      expect(arrowCheck.failed, `${arch.id} detailed failed diagnostics: ${arrowCheck.failedIds}`).toBe(0);
      expect(arrowCheck.missing, `${arch.id} missing flow arrows on pipes`).toEqual([]);
      expect(arrowCheck.arrowCount).toBeGreaterThanOrEqual(arrowCheck.pipeCount);
      expect(arrowCheck.arrowsAboveNodesAndEq, `${arch.id} arrows must render above equipment & nodes`).toBe(true);
      expect(arrowCheck.domCollisions, `${arch.id} DOM arrow collisions: ${arrowCheck.domCollisions.join(', ')}`).toEqual([]);

      // Cascade MUST render all 8 nodes (1L..4L and 1H..4H)
      if (arch.id === 'cascade') {
        for (const nid of ['1L', '2L', '3L', '4L', '1H', '2H', '3H', '4H']) {
          await expect(
            schematic.locator(`[data-state-node="${nid}"]`),
            `Cascade must render node ${nid}`
          ).toBeVisible();
        }
      }

      const detailedCount = await schematic
        .locator('svg [data-pipe-id]:not([data-flow-arrow]), svg [data-equipment-id], svg [data-state-node]')
        .count();

      await setTheme(page, 'light');
      await schematic.scrollIntoViewIfNeeded();
      await schematic.screenshot({
        path: path.join(EVIDENCE_DIR, `schematic-${arch.id}-detailed-light.png`),
      });

      await setTheme(page, 'dark');
      await schematic.screenshot({
        path: path.join(EVIDENCE_DIR, `schematic-${arch.id}-detailed-dark.png`),
      });

      await page.getByTestId('schematic-mode-overview').click();
      await expect(schematic).toHaveAttribute('data-detail-mode', 'overview');
      await expect(page.getByTestId('schematic-legend')).toBeHidden();
      await expect(page.getByTestId('schematic-overview-badge')).toBeVisible();
      await expect(page.getByTestId('flow-step-panel')).toBeHidden();

      const overviewCount = await schematic
        .locator('svg [data-pipe-id]:not([data-flow-arrow]), svg [data-equipment-id], svg [data-state-node]')
        .count();

      // Only IHX (1a, 3b) and Economizer (2) omit secondary markers in Overview;
      // all other architectures keep every pipe, equipment, and essential node visible.
      if (['ihx', 'two_stage_subcooler'].includes(arch.id)) {
        expect(overviewCount).toBeLessThan(detailedCount);
      } else {
        expect(overviewCount).toBe(detailedCount);
      }

      // Thermal coupling indicator must remain visible in Overview for IHX, Economizer, and Cascade
      if (['ihx', 'two_stage_subcooler', 'cascade'].includes(arch.id)) {
        await expect(
          schematic.locator('[data-thermal-link]').first(),
          `${arch.id} must show thermal link in neutral Overview`
        ).toBeVisible();
      }

      // Cascade MUST keep all 8 nodes (1L..4L and 1H..4H) visible in neutral Overview
      if (arch.id === 'cascade') {
        for (const nid of ['1L', '2L', '3L', '4L', '1H', '2H', '3H', '4H']) {
          await expect(schematic.locator(`[data-state-node="${nid}"]`)).toBeVisible();
        }
      }

      // IHX hides only secondary markers 1a and 3b in neutral Overview
      if (arch.id === 'ihx') {
        await expect(schematic.locator('[data-state-node="1a"]')).toHaveCount(0);
        await expect(schematic.locator('[data-state-node="3b"]')).toHaveCount(0);
        for (const nid of ['1', '2', '3', '4']) {
          await expect(schematic.locator(`[data-state-node="${nid}"]`)).toBeVisible();
        }
      }

      // Neutral Overview screenshots for ALL 7 architectures (light)
      await setTheme(page, 'light');
      await schematic.screenshot({
        path: path.join(EVIDENCE_DIR, `schematic-${arch.id}-overview-light.png`),
      });

      // Flooded neutral Overview (NO step selected): recirculation loop 5->6->7 MUST be visible in light & dark
      if (arch.id === 'flooded') {
        for (const pid of ['p_sep_pump', 'p_pump_evap', 'p_evap_sep']) {
          await expect(schematic.locator(`[data-pipe-id="${pid}"]:not([data-flow-arrow])`)).toBeAttached();
          await expect(schematic.locator(`[data-flow-arrow="${pid}"]`).first()).toBeVisible();
        }
        for (const nid of ['5', '6', '7']) {
          await expect(schematic.locator(`[data-state-node="${nid}"]`)).toBeVisible();
        }
        await setTheme(page, 'dark');
        await schematic.screenshot({
          path: path.join(EVIDENCE_DIR, 'schematic-flooded-overview-dark.png'),
        });
        // Selecting step 6->7 Evap. must also highlight cleanly
        await page.getByTestId('flow-chip-step_evap').click();
        await expect(schematic.locator('[data-pipe-id="p_evap_sep"]:not([data-flow-arrow])')).toBeVisible();
        await expect(schematic.locator('[data-state-node="7"]')).toBeVisible();
        await setTheme(page, 'light');
        await schematic.screenshot({
          path: path.join(EVIDENCE_DIR, 'schematic-flooded-overview-step-evap.png'),
        });
        await page.getByRole('button', { name: 'Resetar seleção' }).click();
      }

      // Two-Stage neutral Overview (NO step selected): intermediate discharge & flash liquid outlet MUST be visible
      if (arch.id === 'two_stage') {
        for (const pid of ['p_clt_ic', 'p_ic_vlp']) {
          await expect(schematic.locator(`[data-pipe-id="${pid}"]:not([data-flow-arrow])`)).toBeVisible();
        }
        for (const nid of ['2', '6', '7']) {
          await expect(schematic.locator(`[data-state-node="${nid}"]`)).toBeVisible();
        }
        await setTheme(page, 'dark');
        await schematic.screenshot({
          path: path.join(EVIDENCE_DIR, 'schematic-two_stage-overview-dark.png'),
        });
      }

      // Economizer neutral Overview (NO step selected): bleed valve, tap, expansion, injection & 6,7 MUST be visible
      if (arch.id === 'two_stage_subcooler') {
        await expect(schematic.locator('[data-equipment-id="valve_bleed"]')).toBeVisible();
        for (const pid of ['p_eco_tap', 'p_eco_bleed_in', 'p_eco_inj']) {
          const pipeLoc = schematic.locator(`[data-pipe-id="${pid}"]:not([data-flow-arrow])`);
          await expect(pipeLoc).toBeAttached();
          await expect(
            schematic.locator(`[data-flow-arrow="${pid}"]`).first(),
            `Economizer pipe ${pid} must show a direction arrow in Overview`
          ).toBeVisible();
        }
        for (const nid of ['6', '7']) {
          await expect(schematic.locator(`[data-state-node="${nid}"]`)).toBeVisible();
        }
        await expect(schematic.locator('[data-state-node="2"]')).toHaveCount(0);
        await setTheme(page, 'dark');
        await schematic.screenshot({
          path: path.join(EVIDENCE_DIR, 'schematic-two_stage_subcooler-overview-dark.png'),
        });
        // Verify selecting step 5->7 Subresf. highlights the subcooling loop
        await page.getByTestId('flow-chip-step_eco').click();
        await expect(page.getByTestId('flow-step-panel')).toBeVisible();
        await expect(schematic.locator('[data-pipe-id="p_eco_inj"]:not([data-flow-arrow])')).toBeAttached();
        await expect(schematic.locator('[data-flow-arrow="p_eco_inj"]').first()).toBeVisible();
        await page.getByRole('button', { name: 'Resetar seleção' }).click();
      }
    }
  });

  test('Process-based Seguir o fluxo syncs schematic, P-h chart, and table rows', async ({ page }) => {
    await page.goto('/');
    await selectArchitecture(page, '1 Estágio (Simples)');
    await page.getByTestId('schematic-mode-detailed').click();

    await page.getByRole('button', { name: 'Próxima etapa' }).click();
    await expect(page.getByTestId('flow-step-panel')).toBeVisible();
    await expect(page.getByTestId('flow-step-panel')).toContainText('ΔT');
    await expect(page.getByTestId('flow-step-panel')).toContainText('ΔP');
    await expect(page.getByTestId('flow-step-panel')).toContainText('Δh');

    await expect(page.locator('[data-chart-point="1"]')).toHaveAttribute('data-selected', 'true');
    await expect(page.locator('[data-chart-point="2"]')).toHaveAttribute('data-selected', 'true');
    await expect(page.locator('[data-table-point="1"]')).toHaveAttribute('data-selected', 'true');
    await expect(page.locator('[data-table-point="2"]')).toHaveAttribute('data-selected', 'true');

    await setTheme(page, 'light');
    await page.getByTestId('cycle-schematic').screenshot({
      path: path.join(EVIDENCE_DIR, 'schematic-single-flow-step.png'),
    });

    await page.getByRole('button', { name: 'Resetar seleção' }).click();
    await expect(page.getByTestId('flow-step-panel')).toBeHidden();
  });

  test('Slider changes COP live, CSV downloads cleanly, and PDF exports succeed for Cycles and Psychrometrics', async ({ page }) => {
    await page.goto('/');
    await page.waitForTimeout(600);
    const copBefore = await page.getByTestId('kpi-cop').innerText();

    const evapSlider = page.locator('input[type="range"]').first();
    await evapSlider.fill('-20');
    await evapSlider.dispatchEvent('input');
    await page.waitForTimeout(300);
    const copAfter = await page.getByTestId('kpi-cop').innerText();
    expect(copAfter).not.toBe(copBefore);

    // CSV download check
    const csvPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'CSV' }).click();
    const csvDownload = await csvPromise;
    expect(csvDownload.suggestedFilename()).toMatch(/\.csv$/i);
    const csvPath = await csvDownload.path();
    expect(fs.readFileSync(csvPath!, 'utf8').length).toBeGreaterThan(80);

    // PDF 1: Ciclos Frigoríficos
    await page.getByRole('button', { name: /Exportar relatório técnico em PDF/i }).click();
    const reportDialog = page.locator('[role="dialog"]').first();
    await expect(reportDialog).toBeVisible();
    const pdf1Promise = page.waitForEvent('download', { timeout: 25_000 });
    await reportDialog.getByRole('button', { name: /Gerar & Baixar PDF/i }).click();
    const pdf1Download = await pdf1Promise;
    const pdf1Buf = fs.readFileSync((await pdf1Download.path())!);
    expect(pdf1Buf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(pdf1Buf.toString('latin1')).toContain('DejaVuSans');
    fs.writeFileSync(path.join(EVIDENCE_DIR, 'sample-report-cycles.pdf'), pdf1Buf);
    await page.keyboard.press('Escape');
    await expect(reportDialog).toBeHidden();

    // PDF 2: Psicrometria
    await page.getByRole('button', { name: 'Psicrometria' }).click();
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: /Exportar relatório técnico em PDF/i }).click();
    await expect(reportDialog).toBeVisible();
    const pdf2Promise = page.waitForEvent('download', { timeout: 25_000 });
    await reportDialog.getByRole('button', { name: /Gerar & Baixar PDF/i }).click();
    const pdf2Download = await pdf2Promise;
    const pdf2Buf = fs.readFileSync((await pdf2Download.path())!);
    expect(pdf2Buf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(pdf2Buf.toString('latin1')).toContain('DejaVuSans');
    fs.writeFileSync(path.join(EVIDENCE_DIR, 'sample-report-psychro.pdf'), pdf2Buf);
  });

  test('localStorage fallback persists saved scenario across reload and About dialog shows 2.2.0-rc.9 honestly', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'indexedDB', {
        configurable: true,
        get() {
          return undefined;
        },
      });
    });

    await page.route('**/api/persistence/**', (route) => route.abort());
    await page.route('**/api/state**', (route) => route.abort());

    await page.goto('/');
    await page.waitForTimeout(700);

    // Save a scenario under localStorage fallback
    const savedBtn = page.getByTestId('btn-saved-scenarios');
    await savedBtn.click();
    await page.locator('input[type="text"]').first().fill('Cenario E2E RC9');
    await page.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(savedBtn).toContainText('Salvos (1)');

    // Reload and confirm scenario survived
    await page.reload();
    await page.waitForTimeout(700);
    await expect(page.getByTestId('btn-saved-scenarios')).toContainText('Salvos (1)');

    // Open About dialog and verify honest fallback + version
    const menuBtn = page.getByRole('button', { name: /Menu principal/i }).first();
    await menuBtn.click();
    await page.getByRole('menuitem', { name: /Sobre o Isobar/i }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('2.2.0-rc.9');
    await expect(dialog).toContainText('localStorage (fallback secundário)');
    await expect(dialog).not.toContainText('~/.config/isobar');
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, 'about-dialog-fallback.png'),
    });
  });

  test('P-h auxiliary paths, economizer 6v, flooded recirculation, and cascade BT/AT 4-state separation', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.getByTestId('kpi-cop')).toBeVisible();
    await page.waitForTimeout(1200);

    // Select R717 for flash/economizer/flooded subcritical runs
    const refTrigger = page.locator('#cycle-refrigerant');
    await refTrigger.click();
    await page.locator('[role="listbox"] [role="option"]', { hasText: 'R717' }).first().click();
    await page.waitForTimeout(300);

    // 1) Two-stage Flash Tank
    await selectArchitecture(page, '2 Estágios (Flash Tank)');
    await page.waitForTimeout(500);
    await expect(page.locator('[data-aux-path]').first()).toBeVisible();
    const flashPaths = await page.locator('[data-aux-path]').count();
    expect(flashPaths).toBeGreaterThanOrEqual(6);
    const chartCard = page.locator('svg').filter({ has: page.locator('[data-aux-path]') }).first();
    await chartCard.scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    await chartCard.screenshot({ path: path.join(EVIDENCE_DIR, 'ph-two-stage-flash.png') });

    // 2) Two-stage Economizer (Subcooler) with explicit 6 and 6v
    await selectArchitecture(page, '2 Estágios (Subresfriador / Economizer)');
    await page.waitForTimeout(500);
    await expect(page.locator('[data-chart-point="6"]')).toBeVisible();
    await expect(page.locator('[data-chart-point="6v"]')).toBeVisible();
    await expect(page.locator('[data-table-point="6v"]')).toBeVisible();
    const ecoChart = page.locator('svg').filter({ has: page.locator('[data-chart-point="6v"]') }).first();
    await ecoChart.scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    await ecoChart.screenshot({ path: path.join(EVIDENCE_DIR, 'ph-economizer-6v.png') });

    // 3) Flooded Evaporator
    await selectArchitecture(page, 'Evaporador Inundado (Bomba)');
    await page.waitForTimeout(500);
    const floodedPaths = await page.locator('[data-aux-path]').count();
    expect(floodedPaths).toBeGreaterThanOrEqual(4);
    const floodedChart = page.locator('svg').filter({ has: page.locator('[data-aux-path]') }).first();
    await floodedChart.scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    await floodedChart.screenshot({ path: path.join(EVIDENCE_DIR, 'ph-flooded.png') });

    // 4) Cascade BT and AT (4 states each, explicit titles)
    await selectArchitecture(page, 'Ciclo em Cascata (BT / AT)');
    await page.waitForTimeout(600);
    await expect(page.locator('[data-table-point="1L"]')).toBeVisible();
    await expect(page.locator('text=/P-h — Circuito BT .*[45] estados/')).toBeVisible();
    const cascBtChart = page.locator('svg').filter({ has: page.locator('[data-chart-point="1L"]') }).first();
    await cascBtChart.scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    await cascBtChart.screenshot({ path: path.join(EVIDENCE_DIR, 'ph-cascade-bt.png') });

    // Switch to AT loop
    await page.getByRole('tab', { name: /Ciclo AT/i }).click();
    await page.waitForTimeout(450);
    await expect(page.locator('[data-table-point="1H"]')).toBeVisible();
    await expect(page.locator('text=/P-h — Circuito AT .*[45] estados/')).toBeVisible();
    const cascAtChart = page.locator('svg').filter({ has: page.locator('[data-chart-point="1H"]') }).first();
    await cascAtChart.scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    await cascAtChart.screenshot({ path: path.join(EVIDENCE_DIR, 'ph-cascade-at.png') });
  });

  test('All 7 architectures show ZERO omitted process arrows, explicit isentropic diamond markers, and zero DOM label collisions', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.getByTestId('kpi-cop')).toBeVisible();
    await page.waitForTimeout(1200);

    // Strict rc.9 verification: EVERY visible process (no <38px or ideal-* exception) MUST have a placed arrow
    // with placement in ['on-path', 'compact-on-path', 'callout'], zero failed diagnostics, exact diamond IDs, and zero collisions.
    const checkChartLabelsAndArrows = async (label: string, expectedDiamonds: string[]) => {
      const res = await page.evaluate(() => {
        const svg = Array.from(document.querySelectorAll('svg')).find((el) =>
          el.querySelector('[data-chart-label]')
        );
        if (!svg) {
          return {
            ok: false,
            arrows: 0,
            failedDiag: 99,
            failedIds: '',
            failedDetail: 'no chart svg',
            missingProcIds: [] as string[],
            invalidPlacements: [] as string[],
            calloutIds: [] as string[],
            collisions: [] as string[],
            arrowLabelCollisions: [] as string[],
            diamondIds: [] as string[],
            diamondLabels: [] as string[],
          };
        }
        const diagEl = svg.querySelector('[data-chart-diagnostics-failed]');
        const failedDiag = Number(diagEl?.getAttribute('data-chart-diagnostics-failed') ?? '99');
        const failedIds = diagEl?.getAttribute('data-chart-diagnostics-ids') ?? '';
        const failedDetail = diagEl?.getAttribute('data-chart-diagnostics-detail') ?? '';

        const processEls = Array.from(svg.querySelectorAll<SVGGeometryElement>('[data-process-id]')).filter(
          (el) => !el.hasAttribute('data-flow-arrow')
        );
        const allProcIds = Array.from(new Set(processEls.map((el) => el.getAttribute('data-process-id')!)));
        const arrowEls = Array.from(svg.querySelectorAll<SVGGElement>('[data-chart-arrow]'));
        const arrowIds = new Set(
          arrowEls.map((el) => el.getAttribute('data-process-id') || el.getAttribute('data-chart-arrow')!)
        );
        const missingProcIds = allProcIds.filter((id) => !arrowIds.has(id));
        const validPlacements = new Set(['on-path', 'compact-on-path', 'callout']);
        const invalidPlacements = arrowEls
          .filter((el) => !validPlacements.has(el.getAttribute('data-arrow-placement') ?? ''))
          .map((el) => `${el.getAttribute('data-chart-arrow')}:${el.getAttribute('data-arrow-placement')}`);
        const calloutIds = arrowEls
          .filter((el) => el.getAttribute('data-arrow-placement') === 'callout')
          .map((el) => el.getAttribute('data-process-id') || el.getAttribute('data-chart-arrow') || '?');

        const labels = Array.from(svg.querySelectorAll<SVGTextElement>('[data-chart-label]'));
        const boxes = labels.map((el) => {
          const b = el.getBBox();
          return { id: el.getAttribute('data-chart-label') || '', x: b.x, y: b.y, w: b.width, h: b.height };
        });
        const collisions: string[] = [];
        for (let i = 0; i < boxes.length; i++) {
          for (let j = i + 1; j < boxes.length; j++) {
            const a = boxes[i];
            const b = boxes[j];
            const overlap = !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
            if (overlap) collisions.push(`${a.id}↔${b.id}`);
          }
        }

        const hits = (r1: DOMRect, r2: DOMRect, tol = 0.5) =>
          !(r1.right - tol <= r2.left || r2.right - tol <= r1.left || r1.bottom - tol <= r2.top || r2.bottom - tol <= r1.top);
        const arrowLabelCollisions: string[] = [];
        const labelRects = labels.map((el) => ({ id: el.getAttribute('data-chart-label') || '?', rect: el.getBoundingClientRect() }));
        const propRects = Array.from(svg.querySelectorAll<SVGTextElement>('[data-property-label]')).map((el) => ({
          id: `prop:${el.getAttribute('data-property-label')}`,
          rect: el.getBoundingClientRect(),
        }));
        for (const a of arrowEls) {
          const aid = a.getAttribute('data-chart-arrow') || '?';
          const ar = (a.querySelector('polygon') ?? a).getBoundingClientRect();
          for (const lr of [...labelRects, ...propRects]) {
            if (hits(ar, lr.rect, 0.5)) {
              arrowLabelCollisions.push(`${aid}↔${lr.id}`);
            }
          }
        }

        const diamondEls = Array.from(svg.querySelectorAll<SVGGElement>('[data-marker-kind="isentropic-diamond"]'));
        const diamondIds = diamondEls.map((el) => el.getAttribute('data-chart-point') || '?').sort();
        const diamondLabels = diamondEls
          .map((el) => el.querySelector('[data-chart-label]')?.textContent?.trim() || '')
          .filter(Boolean)
          .sort();
        return {
          ok: true,
          arrows: arrowEls.length,
          failedDiag,
          failedIds,
          failedDetail,
          missingProcIds,
          invalidPlacements,
          calloutIds,
          collisions,
          arrowLabelCollisions,
          diamondIds,
          diamondLabels,
        };
      });
      expect(res.ok, `${label} chart svg missing`).toBe(true);
      expect(res.failedDiag, `${label} failed arrow diagnostics: ${res.failedDetail}`).toBe(0);
      expect(res.missingProcIds, `${label} missing arrows on processes: ${res.missingProcIds.join(', ')}`).toEqual([]);
      expect(res.invalidPlacements, `${label} invalid arrow placements: ${res.invalidPlacements.join(', ')}`).toEqual([]);
      expect(res.diamondIds, `${label} expected isentropic diamonds`).toEqual([...expectedDiamonds].sort());
      expect(res.diamondLabels, `${label} expected diamond labels`).toEqual([...expectedDiamonds].sort());
      expect(res.arrows, `${label} must show directional arrows`).toBeGreaterThanOrEqual(4);
      expect(res.collisions, `${label} label collisions: ${res.collisions.join(', ')}`).toEqual([]);
      expect(res.arrowLabelCollisions, `${label} arrow-label collisions: ${res.arrowLabelCollisions.join(', ')}`).toEqual([]);
      return res;
    };

    const phBtn = page.getByRole('tab', { name: /log\(P\)[–-]h/i }).first();
    const tsBtn = page.getByRole('tab', { name: /T[–-]s/i }).first();

    // Select R717 for flooded/two-stage/economizer
    await page.locator('#cycle-refrigerant').click();
    await page.locator('[role="listbox"] [role="option"]', { hasText: 'R717' }).first().click();
    await page.waitForTimeout(300);

    // Flooded R717 (P-h & T-s) — verifies flood-pump-5-6 & flood-suction-line have arrows (on-path/compact/callout) + 2s diamond
    await selectArchitecture(page, 'Evaporador Inundado (Bomba)');
    await page.waitForTimeout(450);
    await checkChartLabelsAndArrows('flooded-R717-ph', ['2s']);
    await page.locator('svg').filter({ has: page.locator('[data-chart-label]') }).first().screenshot({
      path: path.join(EVIDENCE_DIR, 'ph-flooded-rc9.png'),
    });
    await setTheme(page, 'dark');
    await page.locator('svg').filter({ has: page.locator('[data-chart-label]') }).first().screenshot({
      path: path.join(EVIDENCE_DIR, 'ph-flooded-dark.png'),
    });
    await setTheme(page, 'light');

    await tsBtn.click();
    await page.waitForTimeout(400);
    await checkChartLabelsAndArrows('flooded-R717-ts', ['2s']);
    await page.locator('svg').filter({ has: page.locator('[data-chart-label]') }).first().screenshot({
      path: path.join(EVIDENCE_DIR, 'ts-flooded.png'),
    });

    // Two-stage Flash Tank (P-h & T-s) — 2sBP & 4sAP diamonds
    await phBtn.click();
    await selectArchitecture(page, '2 Estágios (Flash Tank)');
    await page.waitForTimeout(450);
    await checkChartLabelsAndArrows('two_stage-R717-ph', ['2sBP', '4sAP']);
    await page.locator('svg').filter({ has: page.locator('[data-chart-label]') }).first().screenshot({
      path: path.join(EVIDENCE_DIR, 'ph-two-stage-flash-rc9.png'),
    });
    await tsBtn.click();
    await page.waitForTimeout(350);
    await checkChartLabelsAndArrows('two_stage-R717-ts', ['2sBP', '4sAP']);

    // Two-stage Economizer (P-h & T-s) — 2sBP & 4sAP diamonds
    await phBtn.click();
    await selectArchitecture(page, '2 Estágios (Subresfriador / Economizer)');
    await page.waitForTimeout(450);
    await checkChartLabelsAndArrows('economizer-R717-ph', ['2sBP', '4sAP']);
    await page.locator('svg').filter({ has: page.locator('[data-chart-label]') }).first().screenshot({
      path: path.join(EVIDENCE_DIR, 'ph-economizer-rc9.png'),
    });
    await tsBtn.click();
    await page.waitForTimeout(350);
    await checkChartLabelsAndArrows('economizer-R717-ts', ['2sBP', '4sAP']);

    // Cascade BT & AT (P-h & T-s) — 2sL & 2sH diamonds + ideal-1→2s arrow in AT T-s
    await phBtn.click();
    await selectArchitecture(page, 'Ciclo em Cascata (BT / AT)');
    await page.waitForTimeout(500);
    await checkChartLabelsAndArrows('cascade-BT-ph', ['2sL']);
    await page.getByRole('tab', { name: /Ciclo AT/i }).click();
    await page.waitForTimeout(400);
    await checkChartLabelsAndArrows('cascade-AT-ph', ['2sH']);
    await tsBtn.click();
    await page.waitForTimeout(350);
    await checkChartLabelsAndArrows('cascade-AT-ts', ['2sH']);
    await page.locator('svg').filter({ has: page.locator('[data-chart-label]') }).first().screenshot({
      path: path.join(EVIDENCE_DIR, 'ts-cascade-at-rc9.png'),
    });
    await page.getByRole('tab', { name: /Ciclo BT/i }).click();
    await page.waitForTimeout(350);
    await checkChartLabelsAndArrows('cascade-BT-ts', ['2sL']);

    // R134a Single & IHX (P-h & T-s) — 2s diamond
    await page.locator('#cycle-refrigerant').click();
    await page.locator('[role="listbox"] [role="option"]', { hasText: 'R134a' }).first().click();
    await page.waitForTimeout(300);
    await selectArchitecture(page, '1 Estágio (Simples)');
    await page.waitForTimeout(400);
    await checkChartLabelsAndArrows('single-ts', ['2s']);
    await phBtn.click();
    await page.waitForTimeout(400);
    await checkChartLabelsAndArrows('single-ph', ['2s']);
    await page.locator('svg').filter({ has: page.locator('[data-chart-label]') }).first().screenshot({
      path: path.join(EVIDENCE_DIR, 'ph-single-arrows.png'),
    });

    await selectArchitecture(page, '1 Estágio + Trocador Interno (IHX)');
    await page.waitForTimeout(400);
    await checkChartLabelsAndArrows('ihx-ph', ['2s']);
    await page.locator('svg').filter({ has: page.locator('[data-chart-label]') }).first().screenshot({
      path: path.join(EVIDENCE_DIR, 'ph-ihx-rc9.png'),
    });
    await tsBtn.click();
    await page.waitForTimeout(350);
    await checkChartLabelsAndArrows('ihx-ts', ['2s']);

    // Transcritical R744 (P-h & T-s) — 2s diamond
    await page.locator('#cycle-refrigerant').click();
    await page.locator('[role="listbox"] [role="option"]', { hasText: 'R744' }).first().click();
    await page.waitForTimeout(350);
    await selectArchitecture(page, 'Transcrítico (Gas Cooler)');
    await page.waitForTimeout(450);
    await tsBtn.click();
    await page.waitForTimeout(350);
    await checkChartLabelsAndArrows('transcritical-ts', ['2s']);
    await phBtn.click();
    await page.waitForTimeout(350);
    await checkChartLabelsAndArrows('transcritical-ph', ['2s']);
    await page.locator('svg').filter({ has: page.locator('[data-chart-label]') }).first().screenshot({
      path: path.join(EVIDENCE_DIR, 'ph-transcritical-arrows.png'),
    });
  });

  test('Hover stability (zero tremor) and cross-panel hover/selection separation across schematic, P-h, T-s, and table', async ({ page }) => {
    test.slow();
    const assertStableHover = async (
      label: string,
      hitboxSelector: string,
      geometryCapture: () => Promise<Record<string, unknown>>
    ) => {
      const target = page.locator(hitboxSelector).first();
      await target.scrollIntoViewIfNeeded();
      await expect(target).toBeVisible();
      const box = await target.boundingBox();
      expect(box, `${label} bounding box missing`).not.toBeNull();

      // Attach temporary event counters inside the page for this element
      await page.evaluate((sel) => {
        const el = document.querySelector(sel);
        if (!el) return;
        const w = window as unknown as Record<string, unknown>;
        const counts = { pointerenter: 0, pointerleave: 0, mouseenter: 0, mouseleave: 0 };
        w.__hoverCounts = counts;
        const inc = (k: keyof typeof counts) => () => {
          counts[k] += 1;
        };
        const listeners: Array<[string, EventListener]> = [
          ['pointerenter', inc('pointerenter')],
          ['pointerleave', inc('pointerleave')],
          ['mouseenter', inc('mouseenter')],
          ['mouseleave', inc('mouseleave')],
        ];
        w.__hoverCleanup = () => {
          for (const [ev, fn] of listeners) el.removeEventListener(ev, fn);
        };
        for (const [ev, fn] of listeners) el.addEventListener(ev, fn);
      }, hitboxSelector);

      const beforeGeom = await geometryCapture();
      const cx = box!.x + box!.width / 2;
      const cy = box!.y + box!.height / 2;
      await page.mouse.move(cx, cy, { steps: 4 });
      await page.waitForTimeout(1600);
      const afterGeom = await geometryCapture();

      const counts = await page.evaluate(() => {
        const w = window as unknown as Record<string, unknown>;
        const c = w.__hoverCounts as { pointerenter: number; pointerleave: number; mouseenter: number; mouseleave: number };
        if (typeof w.__hoverCleanup === 'function') (w.__hoverCleanup as () => void)();
        return c;
      });

      expect(counts.pointerenter, `${label} pointerenter must fire exactly once`).toBe(1);
      expect(counts.pointerleave, `${label} pointerleave must not oscillate while cursor is parked`).toBe(0);
      expect(counts.mouseenter, `${label} mouseenter must fire exactly once`).toBe(1);
      expect(counts.mouseleave, `${label} mouseleave must not oscillate while cursor is parked`).toBe(0);
      expect(afterGeom, `${label} marker/hitbox/arrow geometry shifted during hover`).toEqual(beforeGeom);
    };

    const readSchematicGeom = () =>
      page.evaluate(() => {
        const svg = document.querySelector('[data-testid="cycle-schematic"] svg');
        const nodes = Array.from(svg?.querySelectorAll('[data-state-node]') ?? []).map((n) => {
          const id = n.getAttribute('data-state-node');
          const visualCircle = n.querySelector('g[aria-hidden="true"] circle');
          const hb = n.querySelector('[data-hitbox]');
          return {
            id,
            r: visualCircle?.getAttribute('r'),
            hbR: hb?.getAttribute('r'),
            hbCx: hb?.getAttribute('cx'),
            hbCy: hb?.getAttribute('cy'),
          };
        });
        const arrows = Array.from(svg?.querySelectorAll('[data-flow-arrow]') ?? []).map((a) => ({
          id: a.getAttribute('data-flow-arrow'),
          t: a.getAttribute('transform'),
        }));
        return { nodes, arrows };
      });

    const readChartGeom = () =>
      page.evaluate(() => {
        const svg = Array.from(document.querySelectorAll('svg')).find((el) =>
          el.querySelector('[data-chart-label]')
        );
        const markers = Array.from(svg?.querySelectorAll('[data-chart-point]') ?? []).map((m) => {
          const id = m.getAttribute('data-chart-point');
          const vc = m.querySelector('g[aria-hidden="true"] circle:not([fill-opacity])');
          const vp = m.querySelector('g[aria-hidden="true"] polygon');
          const hb = m.querySelector('[data-chart-hitbox]');
          return {
            id,
            r: vc?.getAttribute('r') ?? null,
            pts: vp?.getAttribute('points') ?? null,
            hbR: hb?.getAttribute('r'),
            hbCx: hb?.getAttribute('cx'),
            hbCy: hb?.getAttribute('cy'),
          };
        });
        const arrows = Array.from(svg?.querySelectorAll('[data-chart-arrow]') ?? []).map((a) => ({
          id: a.getAttribute('data-chart-arrow'),
          t: a.getAttribute('transform'),
        }));
        return { markers, arrows };
      });

    for (const vp of [
      { width: 1440, height: 900 },
      { width: 1024, height: 768 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto('/');
      await expect(page.getByTestId('kpi-cop')).toBeVisible();
      await page.waitForTimeout(900);

      // Move cursor away first
      await page.mouse.move(4, 4);
      await assertStableHover(`schematic-${vp.width}x${vp.height}-light`, '[data-hitbox="1"]', readSchematicGeom);
      await page.mouse.move(4, 4);
      await assertStableHover(`ph-real-${vp.width}x${vp.height}-light`, '[data-chart-hitbox="1"]', readChartGeom);
      await page.mouse.move(4, 4);
      await assertStableHover(`ph-diamond-${vp.width}x${vp.height}-light`, '[data-chart-hitbox="2s"]', readChartGeom);

      if (vp.width === 1440) {
        await setTheme(page, 'dark');
        await page.mouse.move(4, 4);
        await assertStableHover('schematic-1440-dark', '[data-hitbox="2"]', readSchematicGeom);
        await page.mouse.move(4, 4);
        await assertStableHover('ph-diamond-1440-dark', '[data-chart-hitbox="2s"]', readChartGeom);

        // Switch to T-s and verify both real point and isentropic diamond
        await page.getByRole('tab', { name: /T[–-]s/i }).first().click();
        await page.waitForTimeout(350);
        await page.mouse.move(4, 4);
        await assertStableHover('ts-real-1440-dark', '[data-chart-hitbox="1"]', readChartGeom);
        await page.mouse.move(4, 4);
        await assertStableHover('ts-diamond-1440-dark', '[data-chart-hitbox="2s"]', readChartGeom);
        await setTheme(page, 'light');

        // Cross-panel hover vs click selection sync
        await page.mouse.move(4, 4);
        const hb2 = page.locator('[data-hitbox="2"]').first();
        await hb2.scrollIntoViewIfNeeded();
        const hb2Box = await hb2.boundingBox();
        await page.mouse.move(hb2Box!.x + hb2Box!.width / 2, hb2Box!.y + hb2Box!.height / 2);
        await page.waitForTimeout(150);
        await expect(page.locator('[data-state-node="2"]')).toHaveAttribute('data-hovered', 'true');
        await expect(page.locator('[data-chart-point="2"]')).toHaveAttribute('data-hovered', 'true');
        await expect(page.locator('[data-table-point="2"]')).toHaveAttribute('data-hovered', 'true');

        // Moving away clears hover ONLY (nothing was selected)
        await page.mouse.move(4, 4);
        await page.waitForTimeout(150);
        await expect(page.locator('[data-state-node="2"]')).toHaveAttribute('data-hovered', 'false');
        await expect(page.locator('[data-chart-point="2"]')).toHaveAttribute('data-hovered', 'false');
        await expect(page.locator('[data-state-node="2"]')).toHaveAttribute('data-selected', 'false');

        // Clicking persists selection across schematic, chart, and table even after pointer leaves
        await hb2.click();
        await page.mouse.move(4, 4);
        await page.waitForTimeout(150);
        await expect(page.locator('[data-state-node="2"]')).toHaveAttribute('data-selected', 'true');
        await expect(page.locator('[data-chart-point="2"]')).toHaveAttribute('data-selected', 'true');
        await expect(page.locator('[data-table-point="2"]')).toHaveAttribute('data-selected', 'true');

        // Clicking again toggles selection off cleanly
        await hb2.click();
        await page.waitForTimeout(150);
        await expect(page.locator('[data-state-node="2"]')).toHaveAttribute('data-selected', 'false');
        await expect(page.locator('[data-chart-point="2"]')).toHaveAttribute('data-selected', 'false');

        // State table row hover stability + click selection
        await page.mouse.move(4, 4);
        await assertStableHover('table-row-1440-light', '[data-table-point="2s"]', async () => {
          return page.evaluate(() => {
            const tr = document.querySelector('[data-table-point="2s"]');
            const r = tr?.getBoundingClientRect();
            return { h: r?.height, w: r?.width, x: r?.x, y: r?.y };
          });
        });
        await expect(page.locator('[data-chart-point="2s"]')).toHaveAttribute('data-hovered', 'true');
      }
    }
  });

  test('Psychrometric process chart and Heat Exchangers profile display directional arrows accurately', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    // Psychrometrics -> Process mode across ALL segments and process types
    await page.getByRole('button', { name: 'Psicrometria' }).click();
    const psySvg = page.locator('svg[aria-label*="Carta psicrométrica"]');
    await expect(psySvg).toBeVisible();
    const processTab = page.getByRole('tab', { name: /Processo/i }).first();
    if (await processTab.isVisible()) {
      await processTab.click();
    }
    await expect(page.locator('[data-psychro-arrow]').first()).toBeVisible();

    const checkPsy = async (name: string) => {
      const info = await psySvg.evaluate((svg) => {
        const diagEl = svg.querySelector('[data-psychro-diagnostics-failed]');
        const failed = Number(diagEl?.getAttribute('data-psychro-diagnostics-failed') ?? '99');
        const failedIds = diagEl?.getAttribute('data-psychro-diagnostics-ids') ?? '';
        const segIds = Array.from(svg.querySelectorAll('[data-psychro-segment]')).map((s) =>
          s.getAttribute('data-process-id')!
        );
        const arrowEls = Array.from(svg.querySelectorAll<SVGGElement>('[data-psychro-arrow]'));
        const arrowIds = new Set(arrowEls.map((a) => a.getAttribute('data-process-id')!));
        const missing = segIds.filter((id) => !arrowIds.has(id));
        const hits = (r1: DOMRect, r2: DOMRect, tol = 0.5) =>
          !(r1.right - tol <= r2.left || r2.right - tol <= r1.left || r1.bottom - tol <= r2.top || r2.bottom - tol <= r1.top);
        const collisions: string[] = [];
        const labelRects = Array.from(svg.querySelectorAll('[data-psychro-label], [data-property-label]')).map((el) => ({
          id: el.getAttribute('data-psychro-label') || `prop:${el.getAttribute('data-property-label')}`,
          rect: el.getBoundingClientRect(),
        }));
        for (const a of arrowEls) {
          const aid = a.getAttribute('data-process-id') || '?';
          const ar = (a.querySelector('polygon') ?? a).getBoundingClientRect();
          for (const lr of labelRects) {
            if (hits(ar, lr.rect, 0.5)) collisions.push(`${aid}↔${lr.id}`);
          }
        }
        return { failed, failedIds, segCount: segIds.length, arrowCount: arrowEls.length, missing, collisions };
      });
      expect(info.failed, `${name} psychro diagnostics failed: ${info.failedIds}`).toBe(0);
      expect(info.missing, `${name} missing arrows on segments: ${info.missing.join(', ')}`).toEqual([]);
      expect(info.collisions, `${name} psychro arrow-label collisions: ${info.collisions.join(', ')}`).toEqual([]);
      expect(info.arrowCount).toBeGreaterThanOrEqual(info.segCount);
    };

    await checkPsy('cooling_coil');
    await setTheme(page, 'light');
    await psySvg.screenshot({ path: path.join(EVIDENCE_DIR, 'psychro-process-arrows-light.png') });
    await setTheme(page, 'dark');
    await psySvg.screenshot({ path: path.join(EVIDENCE_DIR, 'psychro-process-arrows-dark.png') });
    await setTheme(page, 'light');

    for (const [label, optText] of [
      ['heating', 'Aquecimento Sensível'],
      ['mixing', 'Mistura Adiabática de 2 Fluxos'],
      ['humidification', 'Umidificação Adiabática'],
    ] as const) {
      await page.locator('#proc-type').click();
      await page.locator('[role="listbox"] [role="option"]', { hasText: optText }).first().click();
      await page.waitForTimeout(300);
      await checkPsy(label);
    }

    // Heat Exchangers -> Counterflow (opposite directions) & Crossflow (perpendicular inset + convention caption)
    await setTheme(page, 'light');
    await page.getByRole('button', { name: /Trocadores/i }).click();
    await page.waitForTimeout(450);

    await expect(page.getByTestId('hx-profile-convention')).toContainText(
      'Coordenada normalizada do perfil térmico — não representa a geometria espacial do escoamento.'
    );
    await expect(page.getByTestId('hx-flow-inset')).toHaveAttribute('data-inset-mode', 'counterflow');

    const hxCheckCf = await page.evaluate(() => {
      const svg = Array.from(document.querySelectorAll('svg')).find((el) => el.querySelector('[data-hx-arrow]'));
      const failed = Number(svg?.getAttribute('data-hx-diagnostics-failed') ?? '99');
      const refA = svg?.querySelector('[data-hx-arrow="refrigerant"]')?.getAttribute('data-arrow-angle');
      const secA = svg?.querySelector('[data-hx-arrow="secondary"]')?.getAttribute('data-arrow-angle');
      return { failed, ref: refA ? Number(refA) : null, sec: secA ? Number(secA) : null };
    });
    expect(hxCheckCf.failed).toBe(0);
    expect(hxCheckCf.ref).not.toBeNull();
    expect(hxCheckCf.sec).not.toBeNull();
    const diff = Math.abs((((hxCheckCf.ref! - hxCheckCf.sec!) % 360) + 540) % 360 - 180);
    expect(diff, `Counterflow arrows must oppose (ref=${hxCheckCf.ref}, sec=${hxCheckCf.sec})`).toBeGreaterThan(120);

    const hxCard = page.getByTestId('hx-flow-inset').locator('..').locator('..');
    await hxCard.screenshot({ path: path.join(EVIDENCE_DIR, 'hx-profile-counterflow-light.png') });
    await setTheme(page, 'dark');
    await hxCard.screenshot({ path: path.join(EVIDENCE_DIR, 'hx-profile-counterflow-dark.png') });

    // Switch to Crossflow and confirm perpendicular inset + screenshots
    await setTheme(page, 'light');
    await page.locator('#hx-flowcfg').click();
    await page.locator('[role="listbox"] [role="option"]', { hasText: 'Fluxo Cruzado' }).first().click();
    await page.waitForTimeout(350);
    await expect(page.getByTestId('hx-flow-inset')).toHaveAttribute('data-inset-mode', 'crossflow');
    await hxCard.screenshot({ path: path.join(EVIDENCE_DIR, 'hx-profile-crossflow-light.png') });
    await setTheme(page, 'dark');
    await hxCard.screenshot({ path: path.join(EVIDENCE_DIR, 'hx-profile-crossflow-dark.png') });
  });

  test('Responsive viewports 1440x900, 1024x768, and 390x844 render without horizontal page overflow', async ({ page }) => {
    for (const vp of [
      { width: 1440, height: 900 },
      { width: 1024, height: 768 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto('/');
      await expect(page.getByTestId('kpi-cop')).toBeVisible();
      await page.waitForTimeout(200);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      expect(overflow, `Horizontal overflow at ${vp.width}x${vp.height}`).toBeLessThanOrEqual(4);
    }
  });
});
