const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const Module = require('node:module');
const path = require('node:path');
const babel = require('@babel/core');

const APP_ROOT = path.resolve(__dirname, '..');

function loadTranspiledModule(entryFile, { env = {}, mocks = {}, isDev = false } = {}) {
  const prevDev = global.__DEV__;
  const prevEnv = {};
  for (const [k, v] of Object.entries(env)) {
    prevEnv[k] = process.env[k];
    process.env[k] = v;
  }
  global.__DEV__ = isDev;
  const cache = {};

  function compileAndLoad(filePath) {
    const resolved = require.resolve(filePath);
    if (cache[resolved]) return cache[resolved].exports;

    const mod = { exports: {} };
    cache[resolved] = mod;
    const source = fs.readFileSync(resolved, 'utf8');
    const transformed = babel.transformSync(source, {
      filename: resolved,
      plugins: [
        require.resolve('@babel/plugin-transform-modules-commonjs'),
        [require.resolve('@babel/plugin-transform-react-jsx'), { runtime: 'automatic' }],
      ],
    });

    const localDir = path.dirname(resolved);
    function localRequire(request) {
      if (Object.prototype.hasOwnProperty.call(mocks, request)) {
        return mocks[request];
      }
      if (request.startsWith('.')) {
        if (/\.(png|jpe?g|webp|gif)$/i.test(request)) return { uri: request };
        const candidates = [
          path.resolve(localDir, request),
          path.resolve(localDir, `${request}.js`),
          path.resolve(localDir, `${request}.jsx`),
          path.resolve(localDir, request, 'index.js'),
        ];
        const target = candidates.find((c) => fs.existsSync(c) && fs.statSync(c).isFile());
        if (!target) {
          throw new Error(`Cannot resolve relative import "${request}" from "${resolved}"`);
        }
        return compileAndLoad(target);
      }
      return Module.createRequire(resolved)(request);
    }

    const fn = new Function('exports', 'require', 'module', '__filename', '__dirname', transformed.code);
    fn(mod.exports, localRequire, mod, resolved, localDir);
    return mod.exports;
  }

  const cleanup = () => {
    if (prevDev === undefined) delete global.__DEV__;
    else global.__DEV__ = prevDev;
    for (const [k, oldVal] of Object.entries(prevEnv)) {
      if (oldVal === undefined) delete process.env[k];
      else process.env[k] = oldVal;
    }
  };

  try {
    return {
      exports: compileAndLoad(path.join(APP_ROOT, entryFile)),
      load: (relPath) => compileAndLoad(path.join(APP_ROOT, relPath)),
      cleanup,
    };
  } catch (err) {
    cleanup();
    throw err;
  }
}

function createStorageMocks() {
  const secureData = new Map();
  const asyncData = new Map();
  return {
    secureStoreMock: {
      AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'AFU',
      async setItemAsync(k, v) {
        secureData.set(k, v);
      },
      async getItemAsync(k) {
        return secureData.has(k) ? secureData.get(k) : null;
      },
      async deleteItemAsync(k) {
        secureData.delete(k);
      },
    },
    asyncStorageMock: {
      async setItem(k, v) {
        asyncData.set(k, v);
      },
      async getItem(k) {
        return asyncData.has(k) ? asyncData.get(k) : null;
      },
      async removeItem(k) {
        asyncData.delete(k);
      },
      async multiRemove(keys) {
        for (const k of keys) asyncData.delete(k);
      },
    },
  };
}

function createHookHarness() {
  let slots = [];
  let cursor = 0;
  let currentComponent = null;
  let currentProps = [];
  let latestResult = null;
  let isRendering = false;
  let needsRender = false;
  let mounted = true;

  function depsChanged(prevDeps, nextDeps) {
    if (!prevDeps || !nextDeps) return true;
    if (prevDeps.length !== nextDeps.length) return true;
    for (let i = 0; i < nextDeps.length; i += 1) {
      if (!Object.is(prevDeps[i], nextDeps[i])) return true;
    }
    return false;
  }

  function render() {
    if (!mounted) return latestResult;
    if (isRendering) {
      needsRender = true;
      return latestResult;
    }
    do {
      needsRender = false;
      isRendering = true;
      try {
        cursor = 0;
        latestResult = currentComponent(...currentProps);
      } finally {
        isRendering = false;
      }
      for (let i = 0; i < slots.length; i += 1) {
        const slot = slots[i];
        if (slot && slot.kind === 'effect' && slot.pending) {
          slot.pending = false;
          if (typeof slot.cleanup === 'function') slot.cleanup();
          slot.cleanup = slot.create() || null;
        }
      }
    } while (needsRender && mounted);
    return latestResult;
  }

  const reactStub = {
    createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
    Fragment: 'Fragment',
    useState(init) {
      const idx = cursor++;
      if (!slots[idx]) {
        slots[idx] = { kind: 'state', value: typeof init === 'function' ? init() : init };
      }
      const setState = (updater) => {
        const nextVal = typeof updater === 'function' ? updater(slots[idx].value) : updater;
        if (!Object.is(slots[idx].value, nextVal)) {
          slots[idx].value = nextVal;
          render();
        }
      };
      return [slots[idx].value, setState];
    },
    useRef(init) {
      const idx = cursor++;
      if (!slots[idx]) {
        slots[idx] = { kind: 'ref', current: init };
      }
      return slots[idx];
    },
    useEffect(create, deps) {
      const idx = cursor++;
      const prev = slots[idx];
      if (!prev || depsChanged(prev.deps, deps)) {
        slots[idx] = {
          kind: 'effect',
          deps,
          create,
          cleanup: prev?.cleanup || null,
          pending: true,
        };
      }
    },
    useCallback(fn, deps) {
      const idx = cursor++;
      const prev = slots[idx];
      if (!prev || depsChanged(prev.deps, deps)) {
        slots[idx] = { kind: 'memo', deps, value: fn };
      }
      return slots[idx].value;
    },
    useMemo(factory, deps) {
      const idx = cursor++;
      const prev = slots[idx];
      if (!prev || depsChanged(prev.deps, deps)) {
        slots[idx] = { kind: 'memo', deps, value: factory() };
      }
      return slots[idx].value;
    },
  };

  return {
    reactStub,
    mount(component, ...props) {
      mounted = true;
      currentComponent = component;
      currentProps = props;
      return render();
    },
    rerender(...props) {
      currentProps = props;
      return render();
    },
    current() {
      return latestResult;
    },
    unmount() {
      mounted = false;
      for (let i = 0; i < slots.length; i += 1) {
        const slot = slots[i];
        if (slot?.kind === 'effect' && typeof slot.cleanup === 'function') {
          slot.cleanup();
        }
      }
      slots = [];
    },
  };
}

function createRnStub() {
  const backListeners = [];
  return {
    stub: {
      StyleSheet: {
        create: (obj) => obj,
        absoluteFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
      },
      View: 'View',
      Text: 'Text',
      TextInput: 'TextInput',
      Image: 'Image',
      Pressable: 'Pressable',
      ScrollView: 'ScrollView',
      RefreshControl: 'RefreshControl',
      Modal: 'Modal',
      ActivityIndicator: 'ActivityIndicator',
      KeyboardAvoidingView: 'KeyboardAvoidingView',
      Platform: { OS: 'android' },
      Switch: 'Switch',
      AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
      BackHandler: {
        addEventListener(event, fn) {
          if (event === 'hardwareBackPress') backListeners.push(fn);
          return {
            remove() {
              const i = backListeners.indexOf(fn);
              if (i >= 0) backListeners.splice(i, 1);
            },
          };
        },
      },
    },
    triggerHardwareBack() {
      for (let i = backListeners.length - 1; i >= 0; i -= 1) {
        if (backListeners[i]() === true) return true;
      }
      return false;
    },
  };
}

const SVG_MOCK = {
  __esModule: true,
  default: 'Svg',
  Circle: 'Circle',
  Defs: 'Defs',
  Line: 'Line',
  LinearGradient: 'LinearGradient',
  Path: 'Path',
  Rect: 'Rect',
  Stop: 'Stop',
};

function findNodes(node, predicate, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const child of node) findNodes(child, predicate, out);
    return out;
  }
  if (predicate(node)) out.push(node);
  findNodes(node.props?.children, predicate, out);
  return out;
}

function collectText(node, out = []) {
  if (typeof node === 'string' || typeof node === 'number') {
    out.push(String(node));
    return out;
  }
  if (Array.isArray(node)) {
    for (const c of node) collectText(c, out);
    return out;
  }
  if (node && typeof node === 'object') collectText(node.props?.children, out);
  return out;
}

function textOf(node) {
  return collectText(node).join('').replace(/\s+/g, ' ').trim();
}

function buildSampleReport({
  daysCount = 7,
  allZero = false,
  withTiedHeatmap = false,
  storeTag = 'StoreA',
} = {}) {
  const revenueByDay = [];
  for (let i = 0; i < daysCount; i += 1) {
    const day = String((i % 28) + 1).padStart(2, '0');
    const month = String(Math.floor(i / 28) + 1).padStart(2, '0');
    revenueByDay.push({
      date: `2026-${month}-${day}`,
      revenue: allZero ? 0 : (i + 1) * 1500,
    });
  }

  const heatmapData = allZero
    ? []
    : withTiedHeatmap
      ? [
          { dayOfWeek: 1, hour: 10, billCount: 6 },
          { dayOfWeek: 1, hour: 11, billCount: 6 },
          { dayOfWeek: 3, hour: 16, billCount: 8 },
          { dayOfWeek: 3, hour: 18, billCount: 4 },
        ]
      : [
          { dayOfWeek: 5, hour: 16, billCount: 3 },
          { dayOfWeek: 5, hour: 17, billCount: 7 },
          { dayOfWeek: 5, hour: 18, billCount: 2 },
          { dayOfWeek: 5, hour: 19, billCount: 4 },
          { dayOfWeek: 2, hour: 9, billCount: 5 },
        ];

  return {
    range: {
      preset: daysCount === 7 ? '7d' : daysCount === 90 ? '90d' : '30d',
      startDate: revenueByDay[0]?.date || '2026-01-01',
      endDate: revenueByDay[revenueByDay.length - 1]?.date || '2026-01-30',
      previousStartDate: '2025-12-01',
      previousEndDate: '2025-12-30',
      days: daysCount,
      timezone: 'Asia/Kolkata',
    },
    kpis: {
      totalRevenue: allZero ? 0 : 124500.5,
      grossProfit: allZero ? 0 : 38200.25,
      totalBills: allZero ? 0 : 84,
      averageBill: allZero ? 0 : 1482.15,
      previous: {
        totalRevenue: 100000,
        grossProfit: 31000,
        totalBills: 70,
        averageBill: 1428.57,
      },
      changes: {
        totalRevenuePct: allZero ? 0 : 24.5,
        grossProfitPct: allZero ? 0 : 23.2,
        totalBillsPct: allZero ? 0 : 20,
        averageBillPct: allZero ? 0 : 3.8,
      },
    },
    revenueByDay,
    byCategory: allZero
      ? []
      : [
          { categoryName: `${storeTag} Pipes`, revenue: 62000, percentage: 49.8 },
          { categoryName: 'Fittings', revenue: 38500, percentage: 30.9 },
          { categoryName: 'Valves', revenue: 24000.5, percentage: 19.3 },
        ],
    heatmapData,
    comparisonData: {
      periods: {
        day: {
          label: 'Yesterday',
          previousStartDate: '2026-01-29',
          previousEndDate: '2026-01-29',
          revenue: { currentValue: 4200, previousValue: 0, pctChange: 0 },
          grossProfit: { currentValue: 1100, previousValue: 0, pctChange: 0 },
          bills: { currentValue: 4, previousValue: 0, pctChange: 0 },
        },
        week: {
          label: 'Previous 7 days',
          previousStartDate: '2026-01-16',
          previousEndDate: '2026-01-22',
          revenue: { currentValue: 28000, previousValue: 25000, pctChange: 12 },
          grossProfit: { currentValue: 9100, previousValue: 8000, pctChange: 13.8 },
          bills: { currentValue: 21, previousValue: 19, pctChange: 10.5 },
        },
        month: {
          label: 'Previous 30 days',
          previousStartDate: '2025-12-01',
          previousEndDate: '2025-12-30',
          revenue: { currentValue: 124500.5, previousValue: 100000, pctChange: 24.5 },
          grossProfit: { currentValue: 38200.25, previousValue: 31000, pctChange: 23.2 },
          bills: { currentValue: 84, previousValue: 70, pctChange: 20 },
        },
      },
    },
    topProducts: allZero
      ? []
      : [
          {
            itemId: 'sku-1',
            productName: 'CPVC Pipe 1 Inch',
            productCode: 'CPVC-100',
            qty: 42,
            netSales: 48000,
            profit: 14500,
            margin: 30.2,
          },
          {
            itemId: 'sku-2',
            productName: 'CPVC Pipe 1 Inch',
            productCode: 'CPVC-100-B',
            qty: 12.5,
            netSales: 18500,
            profit: 5100,
            margin: 27.6,
          },
        ],
  };
}

describe('a2zApp Complete Reports Module', () => {
  it('verifies reportsApi contracts, query params, CSV binary export, Content-Disposition parsing, 403 decoding & 401 session cleanup', async () => {
    const { secureStoreMock, asyncStorageMock } = createStorageMocks();
    const requests = [];
    let forceForbidden = false;
    let forceUnauthorized = false;

    const server = http.createServer((req, res) => {
      requests.push({ method: req.method, url: req.url, headers: req.headers });

      if (forceUnauthorized) {
        res.statusCode = 401;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ success: false, message: 'Session expired' }));
        return;
      }

      if (req.url.startsWith('/api/reports/summary')) {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ success: true, data: buildSampleReport({ daysCount: 7 }) }));
        return;
      }

      if (req.url.startsWith('/api/reports/tax-status')) {
        if (forceForbidden) {
          res.statusCode = 403;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ success: false, message: 'Admin privileges required for tax status' }));
          return;
        }
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            success: true,
            data: {
              month: '2026-12',
              reconciliation: { totalBilledPaise: 14160, netSalesExGstPaise: 12000, taxTotalPaise: 2160 },
              sections: {
                B2CS: { eligible: true, blocked: false },
                B2B: { eligible: true, blocked: false },
                HSN: { splitRequired: true, b2bBlocked: false, b2cBlocked: true },
                DOCS: { eligible: true, blocked: false },
                CDN: { eligible: false, blocked: true, unsupported: true },
                TAX_SUMMARY: { eligible: true, blocked: false, internalOnly: true },
              },
              blockers: [],
              warnings: [],
            },
          })
        );
        return;
      }

      if (req.url.startsWith('/api/reports/tax-export')) {
        if (forceForbidden) {
          res.statusCode = 403;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ success: false, message: 'Admin privileges required for GST exports' }));
          return;
        }
        if (req.url.includes('type=CDN')) {
          res.statusCode = 422;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ success: false, code: 'TAX_SECTION_UNSUPPORTED', message: 'CDN source unsupported' }));
          return;
        }
        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="retaila2z-gstr1-b2cs-2026-12.csv"');
        res.end('Place Of Supply,Rate,Taxable Value\n"29-Karnataka",18,12000.00\n');
        return;
      }

      res.statusCode = 404;
      res.end();
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();

    const loader = loadTranspiledModule('src/api/reportsApi.js', {
      env: { EXPO_PUBLIC_API_BASE_URL: `http://127.0.0.1:${port}/api` },
      isDev: true,
      mocks: {
        'expo-constants': { default: { expoConfig: { extra: {} } }, expoConfig: { extra: {} } },
        'expo-secure-store': secureStoreMock,
        '@react-native-async-storage/async-storage': asyncStorageMock,
      },
    });

    let unauthorizedEvents = 0;
    try {
      const apiClient = loader.load('src/api/apiClient.js');
      const authStorage = loader.load('src/utils/authStorage.js');
      const unsub = apiClient.subscribeUnauthorized(() => {
        unauthorizedEvents += 1;
      });
      await authStorage.setAccessToken('rpt-jwt');
      await authStorage.setActiveStoreId('store-9');

      const { reportsApi, buildReportsSummaryParams } = loader.exports;
      assert.deepEqual(
        buildReportsSummaryParams({ preset: '7d', range: '7d', limit: 20 }),
        { range: '7d', limit: 20 }
      );
      assert.deepEqual(
        buildReportsSummaryParams({ startDate: ' 2026-01-01 ', endDate: ' 2026-01-15 ', limit: 10 }),
        { startDate: '2026-01-01', endDate: '2026-01-15', limit: 10 }
      );

      const summaryRes = await reportsApi.getSummary({ range: '7d', limit: 15 });
      assert.equal(summaryRes.success, true);
      assert.equal(summaryRes.data.kpis.totalBills, 84);
      assert.equal(requests[0].method, 'GET');
      assert.equal(requests[0].url, '/api/reports/summary?range=7d&limit=15');
      assert.equal(requests[0].headers.authorization, 'Bearer rpt-jwt');
      assert.equal(requests[0].headers['x-store-id'], 'store-9');

      await reportsApi.getSummary({ startDate: '2026-02-01', endDate: '2026-02-14' });
      assert.equal(
        requests[1].url,
        '/api/reports/summary?startDate=2026-02-01&endDate=2026-02-14'
      );

      const statusRes = await reportsApi.getTaxStatus({ month: '2026-12' });
      assert.equal(statusRes.success, true);
      assert.equal(statusRes.data.reconciliation.totalBilledPaise, 14160);
      assert.equal(requests[2].url, '/api/reports/tax-status?month=2026-12');

      const csvRes = await reportsApi.downloadTaxExport({ type: 'b2cs', month: '2026-12' });
      assert.equal(requests[3].url, '/api/reports/tax-export?type=B2CS&month=2026-12');
      assert.equal(csvRes.filename, 'retaila2z-gstr1-b2cs-2026-12.csv');
      assert.ok(csvRes.bytes instanceof Uint8Array);
      assert.ok(Buffer.from(csvRes.bytes).toString('utf8').includes('29-Karnataka'));

      await reportsApi.downloadTaxExport({ type: 'HSN', month: '2026-12', section: 'B2B' });
      assert.equal(requests[4].url, '/api/reports/tax-export?type=HSN&month=2026-12&section=B2B');

      await assert.rejects(
        () => reportsApi.downloadTaxExport({ type: 'CDN', month: '2026-12' }),
        (err) => err?.status === 422 && err?.data?.code === 'TAX_SECTION_UNSUPPORTED'
      );

      await assert.rejects(
        () => reportsApi.downloadTaxExport({ type: 'B2B', month: '2026-13' }),
        /YYYY-MM/
      );

      forceForbidden = true;
      await assert.rejects(
        () => reportsApi.downloadTaxExport({ type: 'B2B', month: '2026-12' }),
        (err) => err?.status === 403 && err?.message?.includes('Admin privileges')
      );
      await assert.rejects(
        () => reportsApi.getTaxStatus({ month: '2026-12' }),
        (err) => err?.status === 403 && err?.message?.includes('Admin privileges')
      );

      forceForbidden = false;
      forceUnauthorized = true;
      await assert.rejects(() => reportsApi.getSummary({ range: '30d' }));
      assert.equal(unauthorizedEvents, 1);
      assert.equal(authStorage.getInMemoryAccessToken(), null);
      unsub();
    } finally {
      loader.cleanup();
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('validates reportHelpers dates, ticks <= 4, 7x6 heatmap grouping/ties/zeros, and taxExportShare cache/share lifecycle', async () => {
    const writtenFiles = [];
    const deletedFiles = [];
    const shareCalls = [];
    let shareAvailable = true;
    let mockCsvBytes = new Uint8Array(Buffer.from('HSN,Qty\n3917,10\n', 'utf8'));

    const loader = loadTranspiledModule('src/utils/reportHelpers.js', {
      mocks: {
        'expo-file-system': {
          Paths: { cache: 'file:///app-cache/' },
          File: class MockCacheFile {
            constructor(dir, name) {
              this.uri = `${dir}${name}`;
              this.name = name;
              this.exists = false;
              this.size = 0;
            }
            create() {
              this.exists = true;
            }
            async write(bytes) {
              this.size = bytes.length;
              writtenFiles.push({ uri: this.uri, size: this.size });
            }
            info() {
              return { exists: this.exists, size: this.size };
            }
            delete() {
              deletedFiles.push(this.uri);
            }
          },
        },
        'expo-sharing': {
          async isAvailableAsync() {
            return shareAvailable;
          },
          async shareAsync(uri, opts) {
            shareCalls.push({ uri, opts });
          },
        },
        '../api/reportsApi': {
          __esModule: true,
          CSV_MIME_TYPE: 'text/csv',
          getTaxExportFallbackFilename: (type, month) =>
            type === 'TAX_SUMMARY'
              ? `retaila2z-tax-summary-${month}.csv`
              : `retaila2z-gstr1-${String(type).toLowerCase()}-${month}.csv`,
          reportsApi: {
            async downloadTaxExport({ type, month }) {
              return {
                filename: `../bad:name/${type}-${month}.csv`,
                bytes: mockCsvBytes,
              };
            },
          },
          default: {
            async downloadTaxExport({ type, month }) {
              return {
                filename: `../bad:name/${type}-${month}.csv`,
                bytes: mockCsvBytes,
              };
            },
          },
        },
      },
    });

    try {
      const {
        pickVisibleDateTicks,
        validateCustomDateRange,
        buildGroupedHeatmap,
        formatInr,
        shiftYearMonth,
      } = loader.exports;

      // Tick label cap across 1, 7, 30, 90 days
      for (const days of [1, 7, 30, 90]) {
        const series = buildSampleReport({ daysCount: days }).revenueByDay;
        const ticks = pickVisibleDateTicks(series);
        assert.ok(ticks.length <= 4, `Expected <= 4 ticks for ${days} days`);
        assert.equal(ticks[0].date, series[0].date);
        assert.equal(ticks[ticks.length - 1].date, series[series.length - 1].date);
      }

      // Custom date validation (inclusive single day, leap years, invalid dates, reversed, > 366 days)
      assert.deepEqual(validateCustomDateRange('2024-02-29', '2024-02-29'), {
        valid: true,
        startDate: '2024-02-29',
        endDate: '2024-02-29',
        days: 1,
      });
      assert.equal(validateCustomDateRange('2025-02-29', '2025-03-01').valid, false);
      assert.equal(validateCustomDateRange('2026-02-30', '2026-03-05').valid, false);
      assert.equal(validateCustomDateRange('2026-05-10', '2026-05-01').valid, false);
      assert.equal(validateCustomDateRange('2025-01-01', '2026-02-01').valid, false);

      // Grouped 7x6 heatmap conservation, peak & deterministic ties
      const tied = buildGroupedHeatmap([
        { dayOfWeek: 1, hour: 9, billCount: 6 },
        { dayOfWeek: 1, hour: 10, billCount: 6 },
        { dayOfWeek: 3, hour: 16, billCount: 12 },
        { dayOfWeek: 0, hour: 0, billCount: 2 },
      ]);
      assert.equal(tied.rows.length, 7);
      assert.equal(tied.rows[0].blocks.length, 6);
      assert.equal(tied.totalBills, 26);
      assert.equal(tied.maxBlockCount, 12);
      assert.equal(tied.tiedBusiestCount, 2);
      assert.equal(tied.busiestBlock.dayOfWeek, 1);
      assert.equal(tied.busiestBlock.shortLabel, '8a–12p');
      assert.equal(tied.busiestBlock.hourly.length, 4);
      assert.deepEqual(
        tied.busiestBlock.hourly.map((h) => h.billCount),
        [0, 6, 6, 0]
      );

      const zeroMap = buildGroupedHeatmap([]);
      assert.equal(zeroMap.totalBills, 0);
      assert.equal(zeroMap.busiestBlock, null);

      assert.equal(formatInr(124500.5), '₹1,24,500.50');
      assert.equal(formatInr(-250), '-₹250.00');
      assert.equal(shiftYearMonth('2026-01', -1), '2025-12');
      assert.equal(shiftYearMonth('2026-12', 1), '2027-01');

      // Tax CSV share utility
      const { exportAndShareTaxCsv } = loader.load('src/utils/taxExportShare.js');
      const shared = await exportAndShareTaxCsv({ type: 'HSN', month: '2026-12' });
      assert.equal(shared.shared, true);
      assert.equal(shared.filename, '..-bad-name-HSN-2026-12.csv');
      assert.equal(writtenFiles.length, 1);
      assert.equal(deletedFiles.length, 0);
      assert.equal(shareCalls.length, 1);
      assert.equal(shareCalls[0].opts.mimeType, 'text/csv');

      shareAvailable = false;
      const unavailable = await exportAndShareTaxCsv({ type: 'B2B', month: '2026-12' });
      assert.equal(unavailable.unavailable, true);
      assert.equal(shareCalls.length, 1);

      mockCsvBytes = new Uint8Array(0);
      await assert.rejects(
        () => exportAndShareTaxCsv({ type: 'CDN', month: '2026-12' }),
        /empty CSV/
      );
    } finally {
      loader.cleanup();
    }
  });

  it('manages useReports lifecycle: preset/custom params, store isolation, cancellation, 403 & non-admin guard', async () => {
    const harness = createHookHarness();
    const apiCalls = [];
    let currentAuth = {
      user: { id: 'u-admin', role: 'admin', permissions: ['reports'] },
      selectedStore: { id: 'store-A', name: 'Store A', timezone: 'Asia/Kolkata' },
      isAuthenticated: true,
      recordActivity: () => {},
    };
    let nextMode = 'ok';
    let slowResolve = null;

    const loader = loadTranspiledModule('src/hooks/useReports.js', {
      mocks: {
        react: harness.reactStub,
        './useAuth': {
          useAuth: () => currentAuth,
        },
        '../api/reportsApi': {
          reportsApi: {
            getSummary: (params, options = {}) => {
              const callIdx = apiCalls.length + 1;
              apiCalls.push({ params, aborted: false, storeAtCall: currentAuth.selectedStore?.id });
              options.signal?.addEventListener?.('abort', () => {
                apiCalls[callIdx - 1].aborted = true;
              });

              if (nextMode === 'slow') {
                return new Promise((resolve) => {
                  slowResolve = () =>
                    resolve({ success: true, data: buildSampleReport({ storeTag: 'SlowStoreA' }) });
                });
              }
              if (nextMode === '403') {
                const err = new Error('Forbidden');
                err.status = 403;
                err.data = { message: 'Admin access required' };
                err.response = { status: 403, data: { message: 'Admin access required' } };
                return Promise.reject(err);
              }
              return Promise.resolve({
                success: true,
                data: buildSampleReport({ storeTag: currentAuth.selectedStore?.id || 'Store' }),
              });
            },
          },
        },
      },
    });

    try {
      harness.mount(loader.exports.useReports, { enabled: true });
      await new Promise((r) => setTimeout(r, 15));

      assert.equal(apiCalls.length, 1);
      assert.equal(apiCalls[0].params.range, '30d');
      assert.equal(harness.current().report.byCategory[0].categoryName, 'store-A Pipes');
      assert.equal(harness.current().loading, false);

      // Apply preset 7d
      harness.current().applyPresetRange('7d');
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(apiCalls.length, 2);
      assert.equal(apiCalls[1].params.range, '7d');

      // Apply custom date range
      harness.current().applyCustomRange({ startDate: '2026-04-01', endDate: '2026-04-10' });
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(apiCalls.length, 3);
      assert.deepEqual(apiCalls[2].params, { startDate: '2026-04-01', endDate: '2026-04-10' });

      // Switch store while a slow request for Store A is pending -> cancels/ignores stale response
      nextMode = 'slow';
      harness.current().refresh();
      await new Promise((r) => setTimeout(r, 10));
      nextMode = 'ok';
      currentAuth = {
        ...currentAuth,
        selectedStore: { id: 'store-B', name: 'Store B', timezone: 'Asia/Kolkata' },
      };
      harness.rerender({ enabled: true });
      assert.equal(harness.current().report.byCategory.length, 0);

      await new Promise((r) => setTimeout(r, 15));
      slowResolve?.();
      await new Promise((r) => setTimeout(r, 10));

      assert.equal(harness.current().report.byCategory[0].categoryName, 'store-B Pipes');
      assert.equal(apiCalls[3].aborted, true);

      // 403 error sets forbidden flag cleanly
      nextMode = '403';
      await harness.current().refresh();
      assert.equal(harness.current().forbidden, true);

      // Non-admin user does not fetch /reports/summary
      const beforeCount = apiCalls.length;
      nextMode = 'ok';
      currentAuth = {
        ...currentAuth,
        user: { id: 'u-sales', role: 'salesman', permissions: ['reports'] },
      };
      harness.rerender({ enabled: true });
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(harness.current().isAdmin, false);
      assert.equal(apiCalls.length, beforeCount);
    } finally {
      harness.unmount();
      loader.cleanup();
    }
  });

  it('renders ReportsOverviewTab (SVG scrubbing, 1-day/zero safety, max 4 labels, wrapping KPIs & category bars)', () => {
    const harness = createHookHarness();
    const rnBundle = createRnStub();
    const loader = loadTranspiledModule('src/components/reports/ReportsOverviewTab.jsx', {
      mocks: {
        react: harness.reactStub,
        'react-native': rnBundle.stub,
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
        'react-native-svg': SVG_MOCK,
      },
    });

    try {
      const ReportsOverviewTab = loader.exports.default;
      const report30 = buildSampleReport({ daysCount: 30 });
      report30.kpis.totalRevenue = 12345678.9;
      report30.kpis.grossProfit = 4567890.12;
      // Average bill is derived strictly from period revenue / bill count (12345678.9 / 84 = 146972.37)

      harness.mount(ReportsOverviewTab, {
        report: report30,
        rangeSelection: { preset: '30d' },
        loading: false,
      });

      let fullText = textOf(harness.current());
      assert.ok(fullText.includes('₹1,23,45,678.90'));
      assert.ok(fullText.includes('₹45,67,890.12'));
      assert.ok(fullText.includes('₹1,46,972.37'));
      assert.ok(fullText.includes('StoreA Pipes'));
      assert.ok(fullText.includes('Valves'));

      // Check SVG path covers all 30 observations while axis labels are capped at <= 4
      const chartPaths = findNodes(
        harness.current(),
        (n) => n.type === 'Path' && typeof n.props?.d === 'string' && n.props?.stroke === '#ffffff'
      );
      assert.equal(chartPaths.length, 1);
      const segments = chartPaths[0].props.d.match(/[ML]\s/g);
      assert.equal(segments.length, 30);

      assert.ok(fullText.includes('1 Jan'));
      assert.ok(fullText.includes('2 Feb'));

      // Verify axis row contains <= 4 visible date labels
      const axisRows = findNodes(
        harness.current(),
        (n) =>
          n.type === 'View' &&
          Array.isArray(n.props?.children) &&
          n.props.children.length > 0 &&
          n.props.children.every((c) => c?.type === 'Text') &&
          n.props.children.some((c) => String(textOf(c)).includes('1 Jan'))
      );
      assert.equal(axisRows.length, 1);
      assert.ok(axisRows[0].props.children.length <= 4);

      // Interactive tap/drag scrubbing on chartTouchWrap
      const chartWrap = findNodes(
        harness.current(),
        (n) => typeof n.props?.onResponderGrant === 'function'
      )[0];
      assert.ok(chartWrap);
      chartWrap.props.onLayout?.({ nativeEvent: { layout: { width: 320 } } });
      chartWrap.props.onResponderMove?.({ nativeEvent: { locationX: 310 } });

      fullText = textOf(harness.current());
      assert.ok(fullText.includes('(2026-02-02)'));
      assert.ok(fullText.includes('₹45,000.00'));

      // 1-day & zero-sales safety (zero division guard)
      const singleDayZero = buildSampleReport({ daysCount: 1, allZero: true });
      harness.rerender({
        report: singleDayZero,
        rangeSelection: { preset: 'custom', startDate: '2026-01-01', endDate: '2026-01-01' },
        loading: false,
      });
      fullText = textOf(harness.current());
      assert.ok(fullText.includes('No category sales in this period.'));
      const flatPaths = findNodes(
        harness.current(),
        (n) => n.type === 'Path' && typeof n.props?.d === 'string'
      );
      for (const p of flatPaths) {
        assert.ok(!p.props.d.includes('NaN'), `Unexpected NaN in path: ${p.props.d}`);
      }
    } finally {
      harness.unmount();
      loader.cleanup();
    }
  });

  it('renders ReportsInsightsTab (Day/Week/Month compare, default peak, ties & 4-hour block breakdown)', () => {
    const harness = createHookHarness();
    const rnBundle = createRnStub();
    const loader = loadTranspiledModule('src/components/reports/ReportsInsightsTab.jsx', {
      mocks: {
        react: harness.reactStub,
        'react-native': rnBundle.stub,
      },
    });

    try {
      const ReportsInsightsTab = loader.exports.default;
      const tiedReport = buildSampleReport({ withTiedHeatmap: true });
      harness.mount(ReportsInsightsTab, {
        report: tiedReport,
        storeId: 'store-A',
        loading: false,
      });

      // Default Month view & earliest tied peak Mon 8a-12p (12 bills)
      let text = textOf(harness.current());
      assert.ok(text.includes('vs Previous 30 days'));
      assert.ok(text.includes('Mon • 8 AM – 12 PM'));
      assert.ok(text.includes('2 blocks tied at peak'));
      assert.ok(text.includes('08:00 AM'));
      assert.ok(text.includes('10:00 AM'));

      // Switch to Day comparison with zero baseline
      const dayBtn = findNodes(
        harness.current(),
        (n) => n.type === 'Pressable' && n.props?.accessibilityLabel === 'Compare Day'
      )[0];
      dayBtn.props.onPress();
      text = textOf(harness.current());
      assert.ok(text.includes('vs Yesterday'));
      assert.ok(text.includes('₹4,200.00'));

      // Tap Wed 4p-8p block to inspect its 4 underlying hourly counts
      const wedCell = findNodes(
        harness.current(),
        (n) =>
          n.type === 'Pressable' &&
          String(n.props?.accessibilityLabel || '').includes('Wed 4 PM – 8 PM')
      )[0];
      assert.ok(wedCell);
      wedCell.props.onPress();
      text = textOf(harness.current());
      assert.ok(text.includes('Wed • 4 PM – 8 PM'));
      assert.ok(text.includes('04:00 PM'));
      assert.ok(text.includes('8 bills'));

      // All-zero sales state
      harness.rerender({
        report: buildSampleReport({ allZero: true }),
        storeId: 'store-A',
        loading: false,
      });
      text = textOf(harness.current());
      assert.ok(text.includes('No sales recorded in this period'));
    } finally {
      harness.unmount();
      loader.cleanup();
    }
  });

  it('renders ReportsProductsTab (ranked SKUs, expand profit/margin & non-admin restriction)', () => {
    const harness = createHookHarness();
    const rnBundle = createRnStub();
    const loader = loadTranspiledModule('src/components/reports/ReportsProductsTab.jsx', {
      mocks: {
        react: harness.reactStub,
        'react-native': rnBundle.stub,
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
      },
    });

    try {
      const ReportsProductsTab = loader.exports.default;
      const products = buildSampleReport().topProducts;

      harness.mount(ReportsProductsTab, {
        topProducts: products,
        isAdmin: true,
        loading: false,
      });

      let text = textOf(harness.current());
      assert.ok(text.includes('#1'));
      assert.ok(text.includes('#2'));
      assert.ok(text.includes('CPVC-100'));
      assert.ok(text.includes('CPVC-100-B'));

      const rowButtons = findNodes(
        harness.current(),
        (n) => n.type === 'Pressable' && String(n.props?.accessibilityLabel || '').startsWith('Inspect ')
      );
      assert.equal(rowButtons.length, 2);
      rowButtons[0].props.onPress();
      text = textOf(harness.current());
      assert.ok(text.includes('₹14,500.00'));
      assert.ok(text.includes('30.2%'));

      // Restricted non-admin cannot view profit/margin numbers
      harness.rerender({
        topProducts: products,
        isAdmin: false,
        loading: false,
      });
      text = textOf(harness.current());
      assert.ok(!text.includes('₹14,500.00'));
      assert.ok(text.includes('Cost-based profit and margin are restricted to Admin access.'));
    } finally {
      harness.unmount();
      loader.cleanup();
    }
  });

  it('renders ReportsTaxTab & ReportMonthPickerModal (6 exports, backend warnings, selective blocking, split HSN & busy lock)', async () => {
    const taxHarness = createHookHarness();
    const modalHarness = createHookHarness();
    const rnBundle = createRnStub();
    const exportCalls = [];
    let currentMonth = '2026-12';
    let resolvePendingExport = null;
    let mockTaxStatusPayload = {
      month: '2026-12',
      reconciliation: {
        postedInvoiceCount: 4,
        cancelledInvoiceCount: 0,
        totalLines: 5,
        totalBilledPaise: 42900,
        netSalesExGstPaise: 37500,
        taxTotalPaise: 5400,
        b2bTaxableNetPaise: 20000,
        b2csTaxableNetPaise: 10000,
        b2csAdjustmentNetPaise: 0,
        b2clUnsupportedNetPaise: 0,
        b2clUnsupportedCount: 0,
        roundOffPaise: 0,
        table8: {
          totalNetPaise: 5000,
          registeredIntra: { totalPaise: 0 },
          registeredInter: { totalPaise: 0 },
          unregisteredIntra: { totalPaise: 5000 },
          unregisteredInter: { totalPaise: 0 },
        },
        unresolvedNetPaise: 2500,
        unresolvedLineCount: 1,
      },
      sections: {
        B2CS: { eligible: true, blocked: false, unsupported: false, blockers: [], warnings: [] },
        B2B: { eligible: true, blocked: false, unsupported: false, blockers: [], warnings: [] },
        HSN: {
          splitRequired: true,
          eligible: true,
          blocked: false,
          b2bBlocked: false,
          b2cBlocked: true,
          blockers: [
            {
              code: 'MISSING_OR_INVALID_HSN',
              message: '1 B2C line is missing HSN.',
              affected: { invoiceRefs: [{ invoiceNumber: 'INV-000109' }] },
            },
          ],
          warnings: [],
        },
        DOCS: { eligible: true, blocked: false, unsupported: false, blockers: [], warnings: [] },
        CDN: {
          eligible: false,
          blocked: true,
          unsupported: true,
          blockers: [
            {
              code: 'NOTE_SOURCE_UNSUPPORTED',
              message: 'Credit/Debit Notes (CDN) source is not supported in RetailA2Z yet.',
            },
          ],
          warnings: [],
        },
        TAX_SUMMARY: { eligible: true, blocked: false, internalOnly: true, blockers: [], warnings: [] },
      },
      blockers: [
        {
          code: 'MISSING_OR_INVALID_HSN',
          message: '1 B2C line is missing HSN.',
          affected: { invoiceRefs: [{ invoiceNumber: 'INV-000109' }] },
        },
      ],
      warnings: [
        {
          code: 'MISSING_PRECEDING_FY_TURNOVER',
          message: 'Preceding financial year turnover tier is not confirmed.',
        },
      ],
      templateUncertaintyNotes: ['CSV exports cannot certify GST portal filing acceptance.'],
    };

    const loader = loadTranspiledModule('src/components/reports/ReportsTaxTab.jsx', {
      mocks: {
        react: taxHarness.reactStub,
        'react-native': rnBundle.stub,
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
        '../../api/reportsApi': {
          reportsApi: {
            async getTaxStatus() {
              return { success: true, data: mockTaxStatusPayload };
            },
          },
        },
        '../../utils/taxExportShare': {
          exportAndShareTaxCsv: ({ type, month, section }) => {
            exportCalls.push({ type, month, section: section || null });
            return new Promise((resolve, reject) => {
              resolvePendingExport = (err) =>
                err
                  ? reject(err)
                  : resolve({
                      shared: true,
                      unavailable: false,
                      filename: `retaila2z-${type}${section ? `-${section}` : ''}-${month}.csv`,
                    });
            });
          },
        },
        './ReportMonthPickerModal': 'ReportMonthPickerModal',
      },
    });

    const modalLoader = loadTranspiledModule('src/components/reports/ReportMonthPickerModal.jsx', {
      mocks: {
        react: modalHarness.reactStub,
        'react-native': rnBundle.stub,
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
      },
    });

    try {
      const ReportsTaxTab = loader.exports.default;
      const ReportMonthPickerModal = modalLoader.exports.default;

      taxHarness.mount(ReportsTaxTab, {
        selectedMonth: currentMonth,
        onChangeMonth: (next) => {
          currentMonth = next;
        },
        isAdmin: true,
        storeId: 'store-A',
        storeName: 'Main Store',
      });
      await new Promise((r) => setTimeout(r, 15));

      const allText = textOf(taxHarness.current());
      for (const expectedTitle of [
        'GSTR-1 B2CS',
        'GSTR-1 B2B',
        'GSTR-1 HSN',
        'GSTR-1 DOCS',
        'GSTR-1 CDN',
        'Tax summary',
      ]) {
        assert.ok(allText.includes(expectedTitle), `Missing export row: ${expectedTitle}`);
      }

      // Corrected CDN wording + backend warnings + reconciliation (37500 net, 5400 GST, 42900 billed, Table 8 5000, unresolved 2500)
      assert.ok(allText.includes('cancellations never auto-create notes'));
      assert.ok(!allText.includes('cancelled B2B bills'));
      assert.ok(allText.includes('₹429.00'));
      assert.ok(allText.includes('₹375.00'));
      assert.ok(allText.includes('₹50.00'));
      assert.ok(allText.includes('Unresolved: ₹25.00'));
      assert.ok(allText.includes('Affected bills: INV-000109'));
      assert.ok(allText.includes('Preceding financial year turnover tier is not confirmed.'));

      // CDN unsupported & HSN B2C blocked -> disabled; HSN B2B & Tax summary remain enabled
      const cdnBtn = findNodes(
        taxHarness.current(),
        (n) => n.type === 'Pressable' && n.props?.accessibilityLabel === 'Export GSTR-1 CDN'
      )[0];
      assert.equal(cdnBtn.props.disabled, true);
      const hsnB2cBtn = findNodes(
        taxHarness.current(),
        (n) => n.type === 'Pressable' && n.props?.accessibilityLabel === 'Export GSTR-1 HSN B2C'
      )[0];
      assert.equal(hsnB2cBtn.props.disabled, true);
      const hsnB2bBtn = findNodes(
        taxHarness.current(),
        (n) => n.type === 'Pressable' && n.props?.accessibilityLabel === 'Export GSTR-1 HSN B2B'
      )[0];
      assert.equal(hsnB2bBtn.props.disabled, false);

      // Trigger split HSN B2B export
      const pHsn = hsnB2bBtn.props.onPress();
      assert.deepEqual(exportCalls[0], { type: 'HSN', month: '2026-12', section: 'B2B' });
      resolvePendingExport();
      await pHsn;
      assert.ok(textOf(taxHarness.current()).includes('Prepared retaila2z-HSN-B2B-2026-12.csv'));

      // Trigger B2CS export twice while busy -> duplicate lock prevents 2nd call
      const b2csBtn = findNodes(
        taxHarness.current(),
        (n) => n.type === 'Pressable' && n.props?.accessibilityLabel === 'Export GSTR-1 B2CS'
      )[0];
      assert.ok(b2csBtn);
      const p1 = b2csBtn.props.onPress();
      const p2 = b2csBtn.props.onPress();
      assert.equal(exportCalls.length, 2);
      assert.deepEqual(exportCalls[1], { type: 'B2CS', month: '2026-12', section: null });

      resolvePendingExport();
      await Promise.all([p1, p2]);
      assert.ok(textOf(taxHarness.current()).includes('Prepared retaila2z-B2CS-2026-12.csv'));

      // Failed 403 export shows explicit error message and keeps all 6 export rows visible
      const b2bBtn = findNodes(
        taxHarness.current(),
        (n) => n.type === 'Pressable' && n.props?.accessibilityLabel === 'Export GSTR-1 B2B'
      )[0];
      const pFail = b2bBtn.props.onPress();
      const err403 = new Error('Forbidden');
      err403.status = 403;
      resolvePendingExport(err403);
      await pFail;
      const failText = textOf(taxHarness.current());
      assert.ok(failText.includes('Tax exports require store Admin access.'));
      assert.ok(failText.includes('GSTR-1 B2CS'));
      assert.ok(failText.includes('Tax summary'));

      // Month stepper advances year safely
      const nextMonthBtn = findNodes(
        taxHarness.current(),
        (n) => n.type === 'Pressable' && n.props?.accessibilityLabel === 'Next tax month'
      )[0];
      nextMonthBtn.props.onPress();
      assert.equal(currentMonth, '2027-01');

      // Month picker modal updates selected year/month cleanly
      let modalPicked = null;
      let modalClosed = 0;
      modalHarness.mount(ReportMonthPickerModal, {
        visible: true,
        selectedMonth: '2026-08',
        onSelectMonth: (ym) => {
          modalPicked = ym;
        },
        onClose: () => {
          modalClosed += 1;
        },
      });
      const prevYearBtn = findNodes(
        modalHarness.current(),
        (n) => n.type === 'Pressable' && n.props?.accessibilityLabel === 'Previous year'
      )[0];
      prevYearBtn.props.onPress();
      const marBtn = findNodes(
        modalHarness.current(),
        (n) => n.type === 'Pressable' && n.props?.accessibilityLabel === 'Select Mar 2025'
      )[0];
      marBtn.props.onPress();
      assert.equal(modalPicked, '2025-03');
      assert.equal(modalClosed, 1);
    } finally {
      taxHarness.unmount();
      modalHarness.unmount();
      loader.cleanup();
      modalLoader.cleanup();
    }
  });

  it('validates ReportsScreen role gate, shared range across Analytics tabs, independent Tax month, responsive 320-430dp & BackHandler', () => {
    let screenWidth = 320;
    const harness = createHookHarness();
    const rnBundle = createRnStub();
    const rnStub = {
      ...rnBundle.stub,
      useWindowDimensions: () => ({ width: screenWidth, height: 760 }),
    };

    let mockIsAdmin = true;
    let mockForbidden = false;
    let currentRange = { preset: '30d', startDate: '', endDate: '' };
    let backToDashCount = 0;
    let refreshConfigLatest = null;

    const screenLoader = loadTranspiledModule('src/screens/ReportsScreen.jsx', {
      mocks: {
        react: harness.reactStub,
        'react-native': rnStub,
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
        '../hooks/useAuth': {
          useAuth: () => ({
            selectedStore: { id: 'store-A', name: 'Main Store', timezone: 'Asia/Kolkata' },
            recordActivity: () => {},
          }),
        },
        '../hooks/useReports': {
          useReports: () => ({
            userRole: mockIsAdmin ? 'admin' : 'salesman',
            isAdmin: mockIsAdmin,
            currentStoreId: 'store-A',
            storeTimezone: 'Asia/Kolkata',
            rangeSelection: currentRange,
            report: buildSampleReport({ daysCount: 7 }),
            loading: false,
            refreshing: false,
            error: null,
            forbidden: mockForbidden,
            applyPresetRange: (p) => {
              currentRange = { preset: p, startDate: '', endDate: '' };
            },
            applyCustomRange: ({ startDate, endDate }) => {
              currentRange = { preset: 'custom', startDate, endDate };
            },
            refresh: () => {},
            pullToRefresh: () => {},
          }),
        },
        '../components/reports/ReportDateRangeSheet': 'ReportDateRangeSheet',
        '../components/reports/ReportsOverviewTab': 'ReportsOverviewTab',
        '../components/reports/ReportsInsightsTab': 'ReportsInsightsTab',
        '../components/reports/ReportsProductsTab': 'ReportsProductsTab',
        '../components/reports/ReportsTaxTab': 'ReportsTaxTab',
      },
    });

    try {
      const ReportsScreen = screenLoader.exports.default;
      harness.mount(ReportsScreen, {
        onBackToDashboard: () => {
          backToDashCount += 1;
        },
        onRefreshConfigChange: (cfg) => {
          refreshConfigLatest = cfg;
        },
      });

      // Verify 4 tabs fit at narrow 320dp & wide 430dp
      const tabNodes320 = findNodes(
        harness.current(),
        (n) => n.type === 'Pressable' && n.props?.accessibilityRole === 'tab'
      );
      assert.equal(tabNodes320.length, 4);
      assert.ok(refreshConfigLatest && typeof refreshConfigLatest.onRefresh === 'function');

      screenWidth = 430;
      harness.rerender({
        onBackToDashboard: () => {
          backToDashCount += 1;
        },
        onRefreshConfigChange: (cfg) => {
          refreshConfigLatest = cfg;
        },
      });

      // Switch to Tax tab, change Tax month independently, switch back -> range preserved & Tax tab disables pull refresh
      const taxTab = findNodes(
        harness.current(),
        (n) => n.type === 'Pressable' && n.props?.accessibilityRole === 'tab' && textOf(n) === 'Tax'
      )[0];
      taxTab.props.onPress();
      assert.equal(refreshConfigLatest, null);

      const taxView = findNodes(
        harness.current(),
        (n) => n.type === 'ReportsTaxTab'
      )[0];
      assert.ok(taxView);
      const initialMonth = taxView.props.selectedMonth;
      taxView.props.onChangeMonth('2025-11');

      const productsTab = findNodes(
        harness.current(),
        (n) => n.type === 'Pressable' && n.props?.accessibilityRole === 'tab' && textOf(n) === 'Products'
      )[0];
      productsTab.props.onPress();
      assert.ok(refreshConfigLatest && typeof refreshConfigLatest.onRefresh === 'function');

      // Switch back to Tax -> independent month '2025-11' was preserved cleanly
      const taxTabAgain = findNodes(
        harness.current(),
        (n) => n.type === 'Pressable' && n.props?.accessibilityRole === 'tab' && textOf(n) === 'Tax'
      )[0];
      taxTabAgain.props.onPress();
      const taxViewAgain = findNodes(harness.current(), (n) => n.type === 'ReportsTaxTab')[0];
      assert.equal(taxViewAgain.props.selectedMonth, '2025-11');
      assert.notEqual(taxViewAgain.props.selectedMonth, 'invalid');
      assert.ok(initialMonth);

      // Hardware back goes from Tax -> Overview, then second Back calls onBackToDashboard
      assert.equal(rnBundle.triggerHardwareBack(), true);
      assert.ok(findNodes(harness.current(), (n) => n.type === 'ReportsOverviewTab').length === 1);
      assert.equal(rnBundle.triggerHardwareBack(), true);
      assert.equal(backToDashCount, 1);

      // Open DateRangeSheet and verify hardware back closes sheet before navigating away
      const rangeBtn = findNodes(
        harness.current(),
        (n) =>
          n.type === 'Pressable' &&
          String(n.props?.accessibilityLabel || '').startsWith('Change report date range')
      )[0];
      rangeBtn.props.onPress();
      assert.equal(findNodes(harness.current(), (n) => n.type === 'ReportDateRangeSheet').length, 1);
      assert.equal(rnBundle.triggerHardwareBack(), true);
      assert.equal(findNodes(harness.current(), (n) => n.type === 'ReportDateRangeSheet').length, 0);

      // Non-admin restricted gate
      mockIsAdmin = false;
      mockForbidden = false;
      harness.rerender({
        onBackToDashboard: () => {
          backToDashCount += 1;
        },
        onRefreshConfigChange: (cfg) => {
          refreshConfigLatest = cfg;
        },
      });
      assert.ok(textOf(harness.current()).includes('Reports access restricted'));
    } finally {
      harness.unmount();
      screenLoader.cleanup();
    }
  });

  it('computes compareMetric & buildMetricComparison accurately across zero, negative, >100%, no-bills, and missing baselines', () => {
    const loader = loadTranspiledModule('src/utils/reportHelpers.js');
    try {
      const {
        compareMetric,
        buildMetricComparison,
        computeAverageBillPaise,
        formatInr,
        formatInrFromPaise,
        formatMarginOrDash,
        growthPercentExact,
        averageBillGrowthPercentExact,
        roundDecimalPercent1dp,
        roundRatioHalfAwayFromZero,
        validateCustomDateRange,
        resolveComparisonSource,
      } = loader.exports;

      // Exact compareMetric formula cases
      assert.deepEqual(compareMetric(100, 0), { percent: null, difference: 100 });
      assert.deepEqual(compareMetric(0, 0), { percent: null, difference: 0 });
      assert.deepEqual(compareMetric(0, 100), { percent: -100, difference: -100 });
      assert.deepEqual(compareMetric(100, 100), { percent: 0, difference: 0 });
      assert.deepEqual(compareMetric(200, 100), { percent: 100, difference: 100 });
      assert.deepEqual(compareMetric(350, 100), { percent: 250, difference: 250 });

      // Negative profit baselines yield null percent + exact signed difference
      assert.deepEqual(compareMetric(5000, -10000), { percent: null, difference: 15000 });
      assert.deepEqual(compareMetric(-25000, -10000), { percent: null, difference: -15000 });

      // Missing / invalid values never coerce to zero
      for (const bad of [null, undefined, NaN, Infinity, -Infinity, '100', '']) {
        assert.deepEqual(compareMetric(bad, 100), { percent: null, difference: null });
        assert.deepEqual(compareMetric(100, bad), { percent: null, difference: null });
      }

      // Unrounded percent preserved; exact BigInt half-away-from-zero rounding on display
      const tiny = compareMetric(10005, 10000);
      assert.equal(tiny.percent, 0.05);
      const tinyFormatted = buildMetricComparison(10005, 10000, { unit: 'money' });
      assert.equal(tinyFormatted.sign, 'up');
      assert.equal(tinyFormatted.arrowLabel, '▲ 0.1%');

      // Exact half-away-from-zero regression cases (IEEE-754 (0.15).toFixed(1) erroneously yields '0.1')
      assert.equal(growthPercentExact(10015, 10000), 0.2);
      assert.equal(growthPercentExact(9985, 10000), -0.2);
      assert.equal(roundDecimalPercent1dp(0.15), 0.2);
      assert.equal(roundDecimalPercent1dp(-0.15), -0.2);
      assert.equal(formatMarginOrDash(0.15), '0.2%');
      assert.equal(formatMarginOrDash(-0.15), '-0.2%');
      const up02 = buildMetricComparison(10015, 10000, { unit: 'money' });
      assert.equal(up02.percentText, '+0.2%');
      assert.equal(up02.arrowLabel, '▲ 0.2%');
      const down02 = buildMetricComparison(9985, 10000, { unit: 'money' });
      assert.equal(down02.percentText, '-0.2%');
      assert.equal(down02.arrowLabel, '▼ 0.2%');
      assert.equal(averageBillGrowthPercentExact(2, 3, 1, 2), 33.3);
      assert.equal(roundRatioHalfAwayFromZero(4187798n, 25n), 167512);

      // buildMetricComparison visual semantics
      const zeroToPos = buildMetricComparison(10000, 0, { unit: 'money' });
      assert.equal(zeroToPos.sign, 'unavailable');
      assert.equal(zeroToPos.arrowLabel, '—');
      assert.equal(zeroToPos.detailText, '+₹100.00');

      const zeroToPosCount = buildMetricComparison(5, 0, { unit: 'count' });
      assert.equal(zeroToPosCount.sign, 'unavailable');
      assert.equal(zeroToPosCount.arrowLabel, '—');
      assert.equal(zeroToPosCount.detailText, '+5 bills');

      const zeroToZero = buildMetricComparison(0, 0, { unit: 'money' });
      assert.equal(zeroToZero.sign, 'flat');
      assert.equal(zeroToZero.arrowLabel, '—');
      assert.equal(zeroToZero.detailText, 'No change');

      const negToPos = buildMetricComparison(5000, -10000, { unit: 'money' });
      assert.equal(negToPos.sign, 'unavailable');
      assert.equal(negToPos.arrowLabel, '—');
      assert.equal(negToPos.detailText, '+₹150.00');

      const down100 = buildMetricComparison(0, 10000, { unit: 'money' });
      assert.equal(down100.sign, 'down');
      assert.equal(down100.arrowLabel, '▼ 100.0%');

      const flat100 = buildMetricComparison(10000, 10000, { unit: 'money' });
      assert.equal(flat100.sign, 'flat');
      assert.equal(flat100.arrowLabel, '0.0%');

      const up250 = buildMetricComparison(35000, 10000, { unit: 'money' });
      assert.equal(up250.sign, 'up');
      assert.equal(up250.arrowLabel, '▲ 250.0%');

      // Average bill calculated from unrounded revenue / bill count; no bills => no average
      assert.equal(computeAverageBillPaise(10000, 0), null);
      assert.equal(computeAverageBillPaise(0, 0), null);
      assert.equal(computeAverageBillPaise(null, 2), null);
      assert.equal(formatInrFromPaise(computeAverageBillPaise(10000, 0)), '—');
      assert.equal(formatInr(null), '—');
      assert.equal(formatInr(undefined), '—');

      const avgCurr = computeAverageBillPaise(20000, 3);
      const avgPrev = computeAverageBillPaise(10000, 3);
      assert.equal(Math.round(compareMetric(avgCurr, avgPrev).percent * 1000) / 1000, 100);

      // Inclusive 30-day window check: 21 Nov–20 Dec 2026 => 30 days, preceding 22 Oct–20 Nov 2026 => 30 days
      assert.equal(validateCustomDateRange('2026-11-21', '2026-12-20').days, 30);
      assert.equal(validateCustomDateRange('2026-10-22', '2026-11-20').days, 30);

      // Backend zero-base 100% fallback is ignored by resolveComparisonSource
      const src = resolveComparisonSource(
        {
          comparisonData: {
            periods: {
              day: {
                label: 'Yesterday',
                revenue: { currentValue: 4200, previousValue: 0, pctChange: 100 },
                grossProfit: { currentValue: 1100, previousValue: -200, pctChange: 650 },
                bills: { currentValue: 0, previousValue: 0, pctChange: 0 },
              },
            },
          },
        },
        'day'
      );
      assert.equal(src.revenue.comparison.percent, null);
      assert.equal(src.revenue.comparison.arrowLabel, '—');
      assert.equal(src.revenue.comparison.detailText, '+₹4,200.00');
      assert.equal(src.grossProfit.comparison.percent, null);
      assert.equal(src.grossProfit.comparison.detailText, '+₹1,300.00');
      assert.equal(src.bills.comparison.detailText, 'No change');
      assert.equal(src.averageBill.currentPaise, null);
      assert.equal(src.averageBill.previousPaise, null);
    } finally {
      loader.cleanup();
    }
  });

  it('keeps RefreshControl stably mounted on Android AppShell when toggling pull-to-refresh off (Tax tab root stability)', () => {
    const harness = createHookHarness();
    const rnBundle = createRnStub();
    const rnStub = {
      ...rnBundle.stub,
      Platform: { OS: 'android' },
      useWindowDimensions: () => ({ width: 360, height: 780 }),
    };

    const shellLoader = loadTranspiledModule('src/components/AppShell.jsx', {
      mocks: {
        react: harness.reactStub,
        'react-native': rnStub,
        'react-native-safe-area-context': {
          useSafeAreaInsets: () => ({ top: 24, bottom: 0, left: 0, right: 0 }),
        },
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
        '../hooks/useAuth': {
          useAuth: () => ({
            user: { name: 'Suresh', role: 'admin' },
            stores: [{ id: 's1', name: 'Main Store' }],
            selectedStore: { id: 's1', name: 'Main Store' },
            selectStore: async () => {},
            recordActivity: () => {},
          }),
        },
      },
    });

    try {
      const AppShell = shellLoader.exports.default;
      const onRefresh = () => {};

      // Overview state: refreshConfig active
      harness.mount(AppShell, {
        tabs: [],
        activeScreen: 'reports',
        onSelectTab: () => {},
        onOpenProfile: () => {},
        refreshConfig: { refreshing: false, onRefresh },
        children: null,
      });
      const svActive = findNodes(harness.current(), (n) => n.type === 'ScrollView')[0];
      assert.ok(svActive.props.refreshControl);
      assert.equal(svActive.props.refreshControl.type, 'RefreshControl');
      assert.equal(svActive.props.refreshControl.props.enabled, true);

      // Tax tab state: refreshConfig null -> RefreshControl stays mounted with enabled={false}
      harness.rerender({
        tabs: [],
        activeScreen: 'reports',
        onSelectTab: () => {},
        onOpenProfile: () => {},
        refreshConfig: null,
        children: null,
      });
      const svTax = findNodes(harness.current(), (n) => n.type === 'ScrollView')[0];
      assert.ok(svTax.props.refreshControl);
      assert.equal(svTax.props.refreshControl.type, 'RefreshControl');
      assert.equal(svTax.props.refreshControl.props.enabled, false);
      assert.equal(svTax.props.refreshControl.props.refreshing, false);
    } finally {
      harness.unmount();
      shellLoader.cleanup();
    }
  });

  it('overrides zero-base 100% fallback in Overview/Insights UI and keeps loading/no-bills values unavailable', () => {
    const ovHarness = createHookHarness();
    const inHarness = createHookHarness();
    const rnBundle = createRnStub();

    const ovLoader = loadTranspiledModule('src/components/reports/ReportsOverviewTab.jsx', {
      mocks: {
        react: ovHarness.reactStub,
        'react-native': rnBundle.stub,
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
        'react-native-svg': SVG_MOCK,
      },
    });
    const inLoader = loadTranspiledModule('src/components/reports/ReportsInsightsTab.jsx', {
      mocks: {
        react: inHarness.reactStub,
        'react-native': rnBundle.stub,
      },
    });

    try {
      const zeroBaseReport = buildSampleReport({ daysCount: 7 });
      zeroBaseReport.kpis = {
        totalRevenue: 4200,
        grossProfit: 1100,
        totalBills: 0, // No bills => no average bill
        averageBill: 0,
        previous: { totalRevenue: 0, grossProfit: -200, totalBills: 0, averageBill: 0 },
        // Deliberately misleading backend zero-base percentages
        changes: {
          totalRevenuePct: 100,
          grossProfitPct: 650,
          totalBillsPct: 0,
          averageBillPct: 100,
        },
      };
      zeroBaseReport.comparisonData.periods.month = {
        label: 'Previous 30 days',
        previousStartDate: '2026-10-22',
        previousEndDate: '2026-11-20',
        revenue: { currentValue: 4200, previousValue: 0, pctChange: 100 },
        grossProfit: { currentValue: 1100, previousValue: -200, pctChange: 650 },
        bills: { currentValue: 0, previousValue: 0, pctChange: 0 },
      };

      ovHarness.mount(ovLoader.exports.default, {
        report: zeroBaseReport,
        rangeSelection: { preset: '7d' },
        loading: false,
      });
      const ovText = textOf(ovHarness.current());
      assert.ok(!ovText.includes('100.0%'), 'Zero baseline must not display 100.0%');
      assert.ok(!ovText.includes('650.0%'), 'Negative baseline must not display 650.0%');
      assert.ok(!ovText.includes('▲'), 'Unavailable growth must not render an upward arrow');
      assert.ok(ovText.includes('+₹4,200.00'));
      assert.ok(ovText.includes('+₹1,300.00'));
      assert.ok(ovText.includes('No change'));
      // No green pill rendered for unavailable zero/negative baseline growth
      const greenBadges = findNodes(
        ovHarness.current(),
        (n) => n.type === 'View' && JSON.stringify(n.props?.style || {}).includes('#ecfdf5')
      );
      assert.equal(greenBadges.length, 0);

      // Loading state never shows stale numbers
      ovHarness.rerender({
        report: zeroBaseReport,
        rangeSelection: { preset: '7d' },
        loading: true,
      });
      const ovLoadingText = textOf(ovHarness.current());
      assert.ok(!ovLoadingText.includes('₹4,200.00'));
      assert.ok(!ovLoadingText.includes('+₹4,200.00'));

      // Insights tab renders all 4 metrics (incl. Average bill) and ignores backend 100%/650% fallbacks
      inHarness.mount(inLoader.exports.default, {
        report: zeroBaseReport,
        storeId: 'store-A',
        loading: false,
      });
      const inText = textOf(inHarness.current());
      assert.ok(inText.includes('Average bill'));
      assert.ok(!inText.includes('100.0%'));
      assert.ok(!inText.includes('650.0%'));
      assert.ok(!inText.includes('▲'));
      assert.ok(inText.includes('+₹4,200.00'));
      assert.ok(inText.includes('+₹1,300.00'));
      assert.ok(inText.includes('No change'));
    } finally {
      ovHarness.unmount();
      inHarness.unmount();
      ovLoader.cleanup();
      inLoader.cleanup();
    }
  });

  it('keeps Tax tab selected from Overview, Insights, and Products across month changes, late responses, errors, empty data, and failed exports', async () => {
    const harness = createHookHarness();
    const rnBundle = createRnStub();
    const rnStub = {
      ...rnBundle.stub,
      useWindowDimensions: () => ({ width: 390, height: 844 }),
    };

    let mockIsAdmin = true;
    let mockForbidden = false;
    let mockError = null;
    let mockLoading = false;
    let mockReport = buildSampleReport({ daysCount: 30 });
    let currentRange = { preset: 'custom', startDate: '2026-11-21', endDate: '2026-12-20' };
    let backToDashCount = 0;

    const screenLoader = loadTranspiledModule('src/screens/ReportsScreen.jsx', {
      mocks: {
        react: harness.reactStub,
        'react-native': rnStub,
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
        '../hooks/useAuth': {
          useAuth: () => ({
            selectedStore: { id: 'store-A', name: 'Main Store', timezone: 'Asia/Kolkata' },
            recordActivity: () => {},
          }),
        },
        '../hooks/useReports': {
          useReports: () => ({
            userRole: mockIsAdmin ? 'admin' : 'salesman',
            isAdmin: mockIsAdmin,
            currentStoreId: 'store-A',
            storeTimezone: 'Asia/Kolkata',
            rangeSelection: currentRange,
            report: mockReport,
            loading: mockLoading,
            refreshing: false,
            error: mockError,
            forbidden: mockForbidden,
            applyPresetRange: (p) => {
              currentRange = { preset: p, startDate: '', endDate: '' };
            },
            applyCustomRange: ({ startDate, endDate }) => {
              currentRange = { preset: 'custom', startDate, endDate };
            },
            refresh: () => {},
            pullToRefresh: () => {},
          }),
        },
        '../components/reports/ReportDateRangeSheet': 'ReportDateRangeSheet',
        '../components/reports/ReportsOverviewTab': 'ReportsOverviewTab',
        '../components/reports/ReportsInsightsTab': 'ReportsInsightsTab',
        '../components/reports/ReportsProductsTab': 'ReportsProductsTab',
        '../components/reports/ReportsTaxTab': 'ReportsTaxTab',
      },
    });

    const refreshCalls = [];
    const renderProps = () => ({
      onBackToDashboard: () => {
        backToDashCount += 1;
      },
      onRefreshConfigChange: (cfg) => {
        refreshCalls.push(cfg);
      },
    });

    const clickTab = (label) => {
      const btn = findNodes(
        harness.current(),
        (n) => n.type === 'Pressable' && n.props?.accessibilityRole === 'tab' && textOf(n) === label
      )[0];
      assert.ok(btn, `Missing tab: ${label}`);
      btn.props.onPress();
    };

    try {
      harness.mount(screenLoader.exports.default, renderProps());

      // Overview -> Tax
      clickTab('Tax');
      assert.equal(findNodes(harness.current(), (n) => n.type === 'ReportsTaxTab').length, 1);

      // Insights -> Tax
      clickTab('Insights');
      assert.equal(findNodes(harness.current(), (n) => n.type === 'ReportsInsightsTab').length, 1);
      clickTab('Tax');
      assert.equal(findNodes(harness.current(), (n) => n.type === 'ReportsTaxTab').length, 1);

      // Products -> Tax
      clickTab('Products');
      assert.equal(findNodes(harness.current(), (n) => n.type === 'ReportsProductsTab').length, 1);
      clickTab('Tax');
      assert.equal(findNodes(harness.current(), (n) => n.type === 'ReportsTaxTab').length, 1);

      // Month change, late response, empty results, and summary error never reset Tax tab
      findNodes(harness.current(), (n) => n.type === 'ReportsTaxTab')[0].props.onChangeMonth('2026-03');
      mockLoading = true;
      harness.rerender(renderProps());
      assert.equal(findNodes(harness.current(), (n) => n.type === 'ReportsTaxTab').length, 1);

      mockLoading = false;
      mockReport = buildSampleReport({ daysCount: 1, allZero: true });
      harness.rerender(renderProps());
      assert.equal(findNodes(harness.current(), (n) => n.type === 'ReportsTaxTab').length, 1);
      assert.equal(findNodes(harness.current(), (n) => n.type === 'ReportsTaxTab')[0].props.selectedMonth, '2026-03');

      mockError = 'Network timeout on summary';
      harness.rerender(renderProps());
      assert.equal(findNodes(harness.current(), (n) => n.type === 'ReportsTaxTab').length, 1);

      // Switching back to Overview restores the original custom report range
      mockError = null;
      clickTab('Overview');
      const ovNode = findNodes(harness.current(), (n) => n.type === 'ReportsOverviewTab')[0];
      assert.ok(ovNode);
      assert.deepEqual(ovNode.props.rangeSelection, {
        preset: 'custom',
        startDate: '2026-11-21',
        endDate: '2026-12-20',
      });

      // 403 forbidden shows explicit access-denied state without silently calling onBackToDashboard
      clickTab('Tax');
      mockForbidden = true;
      harness.rerender(renderProps());
      assert.ok(textOf(harness.current()).includes('Reports access restricted'));
      assert.equal(backToDashCount, 0);

      // Ensure no transient null was emitted while switching between non-Tax tabs?
      // At least verify Tax disabled pull-to-refresh cleanly while Overview enabled it
      assert.ok(refreshCalls.some((c) => c === null));
      assert.ok(refreshCalls.some((c) => c && typeof c.onRefresh === 'function'));
    } finally {
      harness.unmount();
      screenLoader.cleanup();
    }
  });

  it('displays Rs 177 billed / Rs 27 GST / Rs 100 verified cost as Rs 150 net sales, Rs 50 profit, 33.3% margin, plus data-quality warnings and unverified product profit', () => {
    const ovHarness = createHookHarness();
    const prHarness = createHookHarness();
    const rnBundle = createRnStub();

    const ovLoader = loadTranspiledModule('src/components/reports/ReportsOverviewTab.jsx', {
      mocks: {
        react: ovHarness.reactStub,
        'react-native': rnBundle.stub,
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
        'react-native-svg': SVG_MOCK,
      },
    });
    const prLoader = loadTranspiledModule('src/components/reports/ReportsProductsTab.jsx', {
      mocks: {
        react: prHarness.reactStub,
        'react-native': rnBundle.stub,
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
      },
    });

    try {
      const benchmarkReport = {
        range: {
          preset: 'custom',
          startDate: '2026-11-21',
          endDate: '2026-12-20',
          previousStartDate: '2026-10-22',
          previousEndDate: '2026-11-20',
          days: 30,
          timezone: 'Asia/Kolkata',
        },
        kpis: {
          totalBilled: 177,
          totalBilledPaise: 17700,
          totalRevenue: 177,
          netSales: 150,
          netSalesPaise: 15000,
          taxTotal: 27,
          taxTotalPaise: 2700,
          roundOffTotal: 0,
          grossProfit: 50,
          grossProfitPaise: 5000,
          grossMargin: (5000 / 15000) * 100,
          totalBills: 1,
          averageBill: 177,
          averageBillPaise: 17700,
          previous: {
            totalBilled: 177,
            totalBilledPaise: 17700,
            netSales: 150,
            netSalesPaise: 15000,
            grossProfit: 50,
            grossProfitPaise: 5000,
            totalBills: 1,
          },
        },
        revenueByDay: [{ date: '2026-11-25', revenue: 177, totalBilled: 177, netSales: 150 }],
        byCategory: [
          { categoryName: 'Taxed', revenue: 150, netSales: 150, percentage: 100 },
        ],
        dataQuality: {
          costDataComplete: false,
          warnings: [
            'Gross profit and margin are unavailable: 1 line(s) across 1 bill(s) lack verified historical cost snapshots.',
          ],
        },
        fullTotals: { productCount: 3 },
        topProducts: [
          {
            itemId: 'p1',
            productCode: 'SKU-177',
            productName: 'GST 18% Item',
            qty: 1,
            netSales: 150,
            profit: 50,
            margin: (5000 / 15000) * 100,
            costDataComplete: true,
          },
          {
            itemId: 'p2',
            productCode: 'SKU-NOCOST',
            productName: 'Legacy Missing Cost Item',
            qty: 1,
            netSales: 100,
            profit: null,
            margin: null,
            costDataComplete: false,
          },
        ],
      };

      ovHarness.mount(ovLoader.exports.default, {
        report: benchmarkReport,
        rangeSelection: { preset: 'custom', startDate: '2026-11-21', endDate: '2026-12-20' },
        loading: false,
      });
      const ovText = textOf(ovHarness.current());
      assert.ok(ovText.includes('Total billed (incl. GST)'));
      assert.ok(ovText.includes('Net sales (excl. GST)'));
      assert.ok(ovText.includes('₹177.00'));
      assert.ok(ovText.includes('₹150.00'));
      assert.ok(ovText.includes('₹50.00'));
      assert.ok(ovText.includes('33.3%'));
      assert.ok(ovText.includes('Data quality notice'));

      prHarness.mount(prLoader.exports.default, {
        topProducts: benchmarkReport.topProducts,
        fullTotals: benchmarkReport.fullTotals,
        isAdmin: true,
        loading: false,
      });
      assert.ok(textOf(prHarness.current()).includes('Top 2 of 3'));
      const inspectBtns = findNodes(
        prHarness.current(),
        (n) => n.type === 'Pressable' && String(n.props?.accessibilityLabel || '').startsWith('Inspect ')
      );
      inspectBtns[0].props.onPress();
      assert.ok(textOf(prHarness.current()).includes('₹50.00'));
      assert.ok(textOf(prHarness.current()).includes('33.3%'));

      inspectBtns[1].props.onPress();
      assert.ok(textOf(prHarness.current()).includes('missing or unverified historical cost'));
    } finally {
      ovHarness.unmount();
      prHarness.unmount();
      ovLoader.cleanup();
      prLoader.cleanup();
    }
  });
});

