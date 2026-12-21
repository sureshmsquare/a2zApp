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
      StyleSheet: { create: (obj) => obj },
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

describe('a2zApp Complete Sales & Invoices Module', () => {
  it('verifies salesApi endpoints, binary Excel export, Content-Disposition parsing, 403 error decoding & 401 session cleanup', async () => {
    const { secureStoreMock, asyncStorageMock } = createStorageMocks();
    const requests = [];
    let simulateForbiddenExport = false;
    let simulateUnauthorized = false;

    const server = http.createServer((req, res) => {
      requests.push({ method: req.method, url: req.url, headers: req.headers });

      if (simulateUnauthorized) {
        res.statusCode = 401;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ success: false, message: 'Session expired' }));
        return;
      }

      if (req.url.startsWith('/api/sales/invoices/export')) {
        if (simulateForbiddenExport) {
          res.statusCode = 403;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ success: false, message: 'Admin access required for Excel export' }));
          return;
        }
        res.statusCode = 200;
        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        );
        res.setHeader(
          'Content-Disposition',
          'attachment; filename="retaila2z-sales-invoices-2026-12-20.xlsx"'
        );
        res.end(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x11, 0x22]));
        return;
      }

      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      if (req.url.startsWith('/api/sales/invoices/inv-1/print')) {
        res.end(JSON.stringify({ success: true, data: { invoice: { id: 'inv-1' } } }));
        return;
      }
      if (req.url.startsWith('/api/sales/invoices/inv-1')) {
        res.end(JSON.stringify({ success: true, data: { id: 'inv-1', invoiceNumber: 'INV-2026-0001' } }));
        return;
      }
      res.end(
        JSON.stringify({
          success: true,
          data: [{ id: 'inv-1', invoiceNumber: 'INV-2026-0001', totals: { total: 450 } }],
          pagination: { page: 2, limit: 10, total: 15, totalPages: 2, hasNext: false, hasPrev: true },
        })
      );
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;

    const loader = loadTranspiledModule('src/api/apiClient.js', {
      env: { EXPO_PUBLIC_API_BASE_URL: `http://127.0.0.1:${port}/api` },
      mocks: {
        'expo-constants': { default: { expoConfig: { extra: {} } }, expoConfig: { extra: {} } },
        'expo-secure-store': secureStoreMock,
        '@react-native-async-storage/async-storage': asyncStorageMock,
      },
      isDev: true,
    });

    try {
      const storage = loader.load('src/utils/authStorage.js');
      const { subscribeUnauthorized } = loader.exports;
      const { salesApi } = loader.load('src/api/salesApi.js');

      await storage.setAccessToken('jwt-sales-1');
      await storage.setActiveStoreId('store-501');

      const listRes = await salesApi.listInvoices({
        page: 2,
        limit: 10,
        search: 'INV-2026',
        settlementStatus: 'part_paid',
        billType: 'credit',
        period: 'week',
      });
      assert.equal(listRes.pagination.total, 15);
      assert.equal(requests[0].headers.authorization, 'Bearer jwt-sales-1');
      assert.equal(requests[0].headers['x-store-id'], 'store-501');
      assert.ok(requests[0].url.includes('page=2'));
      assert.ok(requests[0].url.includes('settlementStatus=part_paid'));
      assert.ok(requests[0].url.includes('billType=credit'));
      assert.ok(requests[0].url.includes('period=week'));

      const exported = await salesApi.exportInvoicesExcel({
        page: 2,
        limit: 10,
        billType: 'credit',
        search: 'Raju',
      });
      assert.equal(exported.filename, 'retaila2z-sales-invoices-2026-12-20.xlsx');
      assert.deepEqual(Array.from(exported.bytes), [0x50, 0x4b, 0x03, 0x04, 0x11, 0x22]);
      assert.ok(!requests[1].url.includes('page='), 'Export must omit pagination params');
      assert.ok(requests[1].url.includes('billType=credit'));

      await salesApi.getInvoiceById('inv-1');
      await salesApi.getInvoicePrintData('inv-1');

      simulateForbiddenExport = true;
      await assert.rejects(
        () => salesApi.exportInvoicesExcel({}),
        (err) => err.status === 403 && err.message.includes('Admin access required')
      );

      let unauthorizedCount = 0;
      const unsub = subscribeUnauthorized(() => {
        unauthorizedCount += 1;
      });
      simulateUnauthorized = true;
      await assert.rejects(() => salesApi.listInvoices({}), (err) => err.status === 401);
      unsub();
      assert.equal(unauthorizedCount, 1);
      assert.equal(await storage.getAccessToken(), null);
    } finally {
      loader.cleanup();
      server.close();
    }
  });

  it('handles useSalesInvoices search debouncing, store isolation, stale response protection, pagination & post-bill refresh', async () => {
    const hookHarness = createHookHarness();
    let currentStore = { id: 'store-A', name: 'Store A' };
    let currentUser = { id: 'u-1', role: 'admin', permissions: ['sales'] };
    const apiQueries = [];
    let delayFirstStoreResponse = false;
    let resolveStoreAResponse;

    const hookLoader = loadTranspiledModule('src/hooks/useSalesInvoices.js', {
      mocks: {
        react: hookHarness.reactStub,
        './useAuth': {
          useAuth: () => ({
            user: currentUser,
            selectedStore: currentStore,
            isAuthenticated: true,
            recordActivity: () => {},
          }),
        },
        '../api/salesApi': {
          salesApi: {
            async listInvoices(params) {
              apiQueries.push({ storeId: currentStore.id, params });
              if (delayFirstStoreResponse && currentStore.id === 'store-A') {
                return new Promise((resolve) => {
                  resolveStoreAResponse = resolve;
                });
              }
              return {
                success: true,
                data: [
                  {
                    id: `inv-${currentStore.id}-${params.page || 1}`,
                    invoiceNumber: `INV-${currentStore.id}-01`,
                    totals: { total: currentStore.id === 'store-A' ? 500 : 900 },
                    payment: { mode: 'CASH', paidAmount: 500, balanceAmount: 0 },
                  },
                ],
                pagination: { page: params.page || 1, limit: params.limit || 20, total: 25, totalPages: 2 },
              };
            },
          },
        },
      },
    });

    try {
      const { useSalesInvoices } = hookLoader.exports;

      delayFirstStoreResponse = true;
      hookHarness.mount(useSalesInvoices, { enabled: true, externalRefreshNonce: 0 });
      await new Promise((r) => setTimeout(r, 15));

      // Switch to Store B while Store A response is still pending -> zero cross-store leak!
      currentStore = { id: 'store-B', name: 'Store B' };
      hookHarness.rerender({ enabled: true, externalRefreshNonce: 0 });
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(hookHarness.current().invoices[0].id, 'inv-store-B-1');

      // Resolving delayed Store A response later MUST NOT overwrite Store B invoices!
      resolveStoreAResponse?.({
        success: true,
        data: [{ id: 'inv-stale-A', invoiceNumber: 'STALE', totals: { total: 1 } }],
        pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      });
      await new Promise((r) => setTimeout(r, 10));
      assert.equal(hookHarness.current().invoices[0].id, 'inv-store-B-1');

      // 300ms debounced search resets page to 1
      hookHarness.current().setPage(2);
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(hookHarness.current().pagination.page, 2);

      hookHarness.current().updateFilter('search', 'Ramesh');
      const countBeforeDebounce = apiQueries.length;
      await new Promise((r) => setTimeout(r, 120));
      assert.equal(apiQueries.length, countBeforeDebounce, 'Search should debounce 300ms');
      await new Promise((r) => setTimeout(r, 230));
      assert.equal(apiQueries.length, countBeforeDebounce + 1);
      assert.equal(apiQueries[apiQueries.length - 1].params.search, 'Ramesh');
      assert.equal(apiQueries[apiQueries.length - 1].params.page, 1);

      // Period vs custom dates cleanup + resetFilters
      hookHarness.current().applyFilters({ period: 'all', fromDate: '2026-12-01', toDate: '2026-12-20' }, 50);
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(apiQueries[apiQueries.length - 1].params.limit, 50);
      assert.equal(apiQueries[apiQueries.length - 1].params.fromDate, '2026-12-01');

      hookHarness.current().resetFilters();
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(hookHarness.current().filters.search, '');
      assert.equal(hookHarness.current().filters.fromDate, '');

      // Billing posting increments externalRefreshNonce -> triggers refresh automatically
      const prePostCalls = apiQueries.length;
      hookHarness.rerender({ enabled: true, externalRefreshNonce: 1 });
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(apiQueries.length, prePostCalls + 1);
    } finally {
      hookHarness.unmount();
      hookLoader.cleanup();
    }
  });

  it('enforces role-based pricing privacy in InvoiceDetailModal and View Invoice permissions in PostSuccessModal', async () => {
    const { stub: rnStub } = createRnStub();
    const detailHarness = createHookHarness();
    const postHarness = createHookHarness();

    let currentRole = 'admin';
    let currentPermissions = ['billing', 'sales'];

    const fullInvoicePayload = {
      id: 'inv-9',
      invoiceNumber: 'INV-2026-0009',
      draftNumber: 'D-19',
      postingDate: '2026-12-20T09:15:00.000Z',
      billType: 'credit',
      settlementStatus: 'part_paid',
      dueDate: '2026-12-10T00:00:00.000Z',
      isOverdue: true,
      overdueDays: 10,
      customer: {
        name: 'Shree Ganesh Hardware',
        mobile: '9876543210',
        businessName: 'Shree Ganesh Traders',
        gstNumber: '27ABCDE1234F1Z5',
      },
      createdBy: { name: 'Suresh', role: 'admin' },
      lines: [
        {
          lineId: 'l1',
          productCode: 'CPVC-20',
          itemName: 'CPVC Pipe 3m',
          specText: 'SDR 11',
          quantity: 4,
          unitLabel: 'PCS',
          rate: 250,
          amount: 1000,
        },
      ],
      totals: {
        subtotal: 847.46,
        discount: 50,
        roundOff: 0.54,
        taxBreakup: [{ ratePercent: 18, cgst: 76.27, sgst: 76.27, tax: 152.54 }],
        total: 950.54,
        unitCount: 4,
      },
      payment: {
        mode: 'CASH',
        paidAmount: 450,
        balanceAmount: 500.54,
        amountReceived: 500,
        changeReturned: 50,
        reference: 'TXN-55',
        notes: 'Remaining next week',
      },
    };

    const detailLoader = loadTranspiledModule('src/components/sales/InvoiceDetailModal.jsx', {
      mocks: {
        react: detailHarness.reactStub,
        'react-native': rnStub,
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
        '../../hooks/useAuth': {
          useAuth: () => ({
            user: { id: 'u1', role: currentRole, permissions: currentPermissions },
            selectedStore: { id: 's1', name: 'Main Retail Store' },
            recordActivity: () => {},
          }),
        },
        '../../api/salesApi': {
          salesApi: {
            async getInvoiceById() {
              return { success: true, data: fullInvoicePayload };
            },
          },
        },
      },
    });

    const postLoader = loadTranspiledModule('src/components/billing/PostSuccessModal.jsx', {
      mocks: {
        react: postHarness.reactStub,
        'react-native': rnStub,
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
        '../../hooks/useAuth': {
          useAuth: () => ({
            user: { id: 'u1', role: currentRole, permissions: currentPermissions },
          }),
        },
      },
    });

    try {
      const InvoiceDetailModal = detailLoader.exports.default;
      const PostSuccessModal = postLoader.exports.default;

      // 1. Admin sees complete financials, CGST/SGST breakup, tendered/change, due date & overdue
      detailHarness.mount(InvoiceDetailModal, {
        visible: true,
        invoiceId: 'inv-9',
        onPrint: () => {},
        onClose: () => {},
      });
      await new Promise((r) => setTimeout(r, 20));
      const adminText = textOf(detailHarness.current());
      assert.ok(adminText.includes('INV-2026-0009'));
      assert.ok(adminText.includes('Shree Ganesh Hardware'));
      assert.ok(adminText.includes('Overdue (10d)'));
      assert.ok(adminText.includes('250.00'));
      assert.ok(adminText.includes('Subtotal'));
      assert.ok(adminText.includes('GST @ 18%'));
      assert.ok(adminText.includes('Change Returned'));
      assert.ok(adminText.includes('Balance Due'));
      assert.ok(adminText.includes('TXN-55'));

      // 2. Salesman hides restricted pricing/subtotal/GST/change while preserving grand total & balance due
      currentRole = 'salesman';
      detailHarness.unmount();
      detailHarness.mount(InvoiceDetailModal, {
        visible: true,
        invoiceId: 'inv-9',
        onPrint: () => {},
        onClose: () => {},
      });
      await new Promise((r) => setTimeout(r, 20));
      const salesmanText = textOf(detailHarness.current());
      assert.ok(salesmanText.includes('CPVC Pipe 3m'));
      assert.ok(salesmanText.includes('950.54'));
      assert.ok(salesmanText.includes('500.54'));
      assert.ok(!salesmanText.includes('Subtotal'));
      assert.ok(!salesmanText.includes('GST @ 18%'));
      assert.ok(!salesmanText.includes('250.00'));
      assert.ok(!salesmanText.includes('Change Returned'));

      // 3. PostSuccessModal shows View Invoice only when Sales permission is present
      let viewedInvoiceCalls = 0;
      currentPermissions = ['billing', 'sales'];
      postHarness.mount(PostSuccessModal, {
        visible: true,
        invoice: fullInvoicePayload,
        onPrint: () => {},
        onViewInvoice: () => {
          viewedInvoiceCalls += 1;
        },
        onNewBill: () => {},
        onViewDrafts: () => {},
      });
      const viewInvBtn = findNodes(
        postHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n).includes('View Invoice')
      )[0];
      assert.ok(viewInvBtn);
      viewInvBtn.props.onPress();
      assert.equal(viewedInvoiceCalls, 1);

      currentPermissions = ['billing']; // lacks sales
      postHarness.rerender({
        visible: true,
        invoice: fullInvoicePayload,
        onPrint: () => {},
        onViewInvoice: () => {},
        onNewBill: () => {},
        onViewDrafts: () => {},
      });
      assert.equal(
        findNodes(
          postHarness.current(),
          (n) => n.type === 'Pressable' && textOf(n).includes('View Invoice')
        ).length,
        0
      );
    } finally {
      postHarness.unmount();
      detailHarness.unmount();
      postLoader.cleanup();
      detailLoader.cleanup();
    }
  });

  it('supports SalesScreen filters, responsive 320-412dp status rows, hides Export, preserves New Bill & handles Android Back', async () => {
    let screenWidth = 360;
    const rnBundle = createRnStub();
    const rnStub = {
      ...rnBundle.stub,
      useWindowDimensions: () => ({ width: screenWidth, height: 800 }),
    };
    const { triggerHardwareBack } = rnBundle;
    const screenHarness = createHookHarness();
    let userRole = 'admin';
    let userPerms = ['sales', 'billing'];

    const filterUpdates = [];
    let newBillCalls = 0;
    let backToDashCalls = 0;
    let resetCalls = 0;

    const sampleInvoices = [
      {
        id: 'inv-101',
        invoiceNumber: 'INV-2026-0101',
        postingDate: '2026-12-20T08:00:00.000Z',
        billType: 'cash',
        settlementStatus: 'settled',
        walkIn: { name: 'Walk-in Customer', mobile: '9988776655' },
        totals: { total: 425, itemCount: 2 },
        payment: { mode: 'UPI', paidAmount: 425, balanceAmount: 0 },
      },
      {
        id: 'inv-102',
        invoiceNumber: 'INV-2026-0102',
        postingDate: '2026-12-19T12:00:00.000Z',
        billType: 'credit',
        settlementStatus: 'unpaid',
        isOverdue: true,
        overdueDays: 4,
        customer: { name: 'Apex Plumbing', mobile: '9123456780' },
        totals: { total: 1200, itemCount: 5 },
        payment: { mode: 'CREDIT', paidAmount: 0, balanceAmount: 1200 },
      },
    ];

    const MockDetailModal = function InvoiceDetailModal() {
      return null;
    };
    const MockPrintModal = function ReceiptPrintModal() {
      return null;
    };

    const screenLoader = loadTranspiledModule('src/screens/SalesScreen.jsx', {
      mocks: {
        react: screenHarness.reactStub,
        'react-native': rnStub,
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
        'expo-file-system': {
          File: class MockFile {},
          Paths: { cache: 'file:///cache/' },
        },
        'expo-sharing': {
          async isAvailableAsync() {
            return true;
          },
          async shareAsync() {},
        },
        'expo-print': {
          printAsync: async () => {},
          printToFileAsync: async () => ({ uri: 'file:///cache/inv.pdf' }),
        },
        '../hooks/useAuth': {
          useAuth: () => ({
            user: { id: 'u1', role: userRole, permissions: userPerms },
            selectedStore: { id: 's1', name: 'Main Store' },
            recordActivity: () => {},
          }),
        },
        '../hooks/useSalesInvoices': {
          useSalesInvoices: () => ({
            isAdmin: userRole === 'admin',
            hasSalesAccess: userRole === 'admin' || userPerms.includes('sales'),
            invoices: sampleInvoices,
            pagination: { page: 1, limit: 20, total: 2, totalPages: 1, hasNext: false, hasPrev: false },
            filters: { search: '', settlementStatus: 'all', billType: 'all', period: 'all', fromDate: '', toDate: '' },
            limit: 20,
            loading: false,
            refreshing: false,
            error: null,
            forbidden: false,
            hasActiveFilters: false,
            updateFilter: (k, v) => filterUpdates.push({ k, v }),
            applyFilters: () => {},
            resetFilters: () => {
              resetCalls += 1;
            },
            setPage: () => {},
            refresh: async () => {},
            pullToRefresh: async () => {},
          }),
        },
        '../components/sales/InvoiceDetailModal': {
          __esModule: true,
          default: MockDetailModal,
        },
        '../components/billing/ReceiptPrintModal': {
          __esModule: true,
          default: MockPrintModal,
        },
      },
    });

    try {
      const SalesScreen = screenLoader.exports.default;
      const InvoiceCard = screenLoader.load('src/components/sales/InvoiceCard.jsx').default;
      const InvoiceDetailModal = MockDetailModal;
      const ReceiptPrintModal = MockPrintModal;

      // 1. Renders cleanly without Export button while keeping New Bill & 4-in-row Status Pills at 360dp, 390dp, 412dp
      for (const widthDp of [360, 390, 412]) {
        screenWidth = widthDp;
        screenHarness.mount(SalesScreen, {
          entryIntent: null,
          externalRefreshNonce: 0,
          onNewBill: () => {
            newBillCalls += 1;
          },
          onBackToDashboard: () => {
            backToDashCalls += 1;
          },
        });
        const statusBtns = findNodes(
          screenHarness.current(),
          (n) =>
            n.type === 'Pressable' &&
            String(n.props.accessibilityLabel || '').startsWith('Filter status ')
        );
        assert.equal(statusBtns.length, 4);
        statusBtns.forEach((btn) => {
          const flatStyle = Array.isArray(btn.props.style)
            ? Object.assign({}, ...btn.props.style.filter(Boolean))
            : btn.props.style;
          assert.equal(flatStyle.flex, 1, `Expected 4-across flex:1 status pills at ${widthDp}dp`);
        });
        screenHarness.unmount();
      }

      // Narrow 320dp switches cleanly to non-overlapping 2x2 grid without flex:1 conflict
      screenWidth = 320;
      screenHarness.mount(SalesScreen, {
        entryIntent: null,
        externalRefreshNonce: 0,
        onNewBill: () => {
          newBillCalls += 1;
        },
        onBackToDashboard: () => {
          backToDashCalls += 1;
        },
      });
      const narrowPills = findNodes(
        screenHarness.current(),
        (n) =>
          n.type === 'Pressable' &&
          String(n.props.accessibilityLabel || '').startsWith('Filter status ')
      );
      narrowPills.forEach((btn) => {
        const flatStyle = Array.isArray(btn.props.style)
          ? Object.assign({}, ...btn.props.style.filter(Boolean))
          : btn.props.style;
        assert.equal(flatStyle.width, '48.8%');
        assert.equal(flatStyle.flex, undefined);
      });

      const joined = textOf(screenHarness.current());
      assert.ok(joined.includes('Sales & Invoices'));
      assert.ok(!joined.includes('Export'), 'Export button must be removed from mobile UI');
      assert.ok(joined.includes('New Bill'));
      assert.ok(joined.includes('Showing 1–2 of 2 invoices'));

      const cardEls = findNodes(screenHarness.current(), (n) => n.type === InvoiceCard);
      assert.equal(cardEls.length, 2);
      const card0Text = textOf(InvoiceCard(cardEls[0].props));
      const card1Tree = InvoiceCard(cardEls[1].props);
      const card1Text = textOf(card1Tree);
      assert.ok(card0Text.includes('INV-2026-0101'));
      assert.ok(card0Text.includes('Walk-in'));
      assert.ok(card1Text.includes('INV-2026-0102'));
      assert.ok(card1Text.includes('Apex Plumbing'));
      assert.ok(card1Text.includes('Overdue 4d'));
      assert.ok(card1Text.includes('View'));
      assert.ok(card1Text.includes('Print'));

      // Quick status pill tap updates filter
      findNodes(
        screenHarness.current(),
        (n) => n.type === 'Pressable' && n.props.accessibilityLabel === 'Filter status Unpaid'
      )[0].props.onPress();
      assert.deepEqual(filterUpdates[0], { k: 'settlementStatus', v: 'unpaid' });

      // New Bill navigation works
      findNodes(
        screenHarness.current(),
        (n) => n.type === 'Pressable' && n.props.accessibilityLabel === 'New Bill'
      )[0].props.onPress();
      assert.equal(newBillCalls, 1);

      // 2. Billing "View Invoice" entryIntent auto-opens InvoiceDetailModal + Print opens ReceiptPrintModal; Hardware Back closes LIFO cleanly!
      screenHarness.rerender({
        entryIntent: { openInvoiceId: 'inv-102', initialInvoice: sampleInvoices[1], nonce: 1 },
        externalRefreshNonce: 0,
        onNewBill: () => {},
        onBackToDashboard: () => {
          backToDashCalls += 1;
        },
      });
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(findNodes(screenHarness.current(), (n) => n.type === InvoiceDetailModal).length, 1);

      // Trigger Print button inside rendered InvoiceCard -> opens ReceiptPrintModal on top
      const printBtnOnCard = findNodes(
        card1Tree,
        (n) => n.type === 'Pressable' && n.props.accessibilityLabel === 'Print INV-2026-0102'
      )[0];
      printBtnOnCard.props.onPress();
      assert.equal(findNodes(screenHarness.current(), (n) => n.type === ReceiptPrintModal).length, 1);

      assert.equal(triggerHardwareBack(), true);
      assert.equal(findNodes(screenHarness.current(), (n) => n.type === ReceiptPrintModal).length, 0);
      assert.equal(findNodes(screenHarness.current(), (n) => n.type === InvoiceDetailModal).length, 1);

      assert.equal(triggerHardwareBack(), true);
      assert.equal(findNodes(screenHarness.current(), (n) => n.type === InvoiceDetailModal).length, 0);
      assert.equal(backToDashCalls, 0);

      assert.equal(triggerHardwareBack(), true);
      assert.equal(backToDashCalls, 1);

      // 3. Unauthorized user missing sales renders Not authorized cleanly
      userRole = 'salesman';
      userPerms = ['billing'];
      screenHarness.rerender({ entryIntent: null, externalRefreshNonce: 0 });
      assert.ok(textOf(screenHarness.current()).includes('Not authorized'));
      assert.equal(resetCalls, 0);
    } finally {
      screenHarness.unmount();
      screenLoader.cleanup();
    }
  });

  it('generates shareable PDFs inside Paths.cache, falls back cleanly to base64 on inaccessible Android Print URIs & rejects empty PDFs', async () => {
    const virtualFs = new Map();
    const deletedUris = [];
    const printCalls = [];
    const shareCalls = [];
    let simulateInaccessiblePrintUri = false;
    let simulateEmptyOutput = false;

    const samplePdfBytes = new Uint8Array(Buffer.from('%PDF-1.4 sample invoice bytes'));
    const samplePdfBase64 = Buffer.from(samplePdfBytes).toString('base64');

    class MockFile {
      constructor(...parts) {
        const joined = parts
          .map((p) => String(p))
          .join('/')
          .replace(/\/+/g, '/')
          .replace('file:/', 'file:///');
        this.uri = joined.startsWith('file:///') ? joined : parts.join('');
      }
      get exists() {
        if (simulateInaccessiblePrintUri && this.uri.includes('/Print/')) {
          return false;
        }
        return virtualFs.has(this.uri);
      }
      get size() {
        return virtualFs.get(this.uri)?.length || 0;
      }
      info() {
        return { size: this.size };
      }
      create() {
        virtualFs.set(this.uri, new Uint8Array(0));
      }
      async write(bytes) {
        virtualFs.set(this.uri, bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
      }
      async bytes() {
        if (simulateInaccessiblePrintUri && this.uri.includes('/Print/')) {
          throw new Error('Not allowed to read file under given URL.');
        }
        return virtualFs.get(this.uri) || new Uint8Array(0);
      }
      delete() {
        deletedUris.push(this.uri);
        virtualFs.delete(this.uri);
      }
    }

    const pdfLoader = loadTranspiledModule('src/utils/receiptPdfShare.js', {
      mocks: {
        'expo-print': {
          async printToFileAsync(opts) {
            printCalls.push(opts);
            const rawUri = 'file:///host/Print/temp-uuid.pdf';
            if (simulateEmptyOutput) {
              return { uri: rawUri, numberOfPages: 0, base64: '' };
            }
            if (!simulateInaccessiblePrintUri) {
              virtualFs.set(rawUri, samplePdfBytes);
            }
            return {
              uri: rawUri,
              numberOfPages: 1,
              base64: opts?.base64 ? samplePdfBase64 : undefined,
            };
          },
        },
        'expo-file-system': {
          File: MockFile,
          Paths: { cache: 'file:///cache/' },
        },
        'expo-sharing': {
          async isAvailableAsync() {
            return true;
          },
          async shareAsync(uri, opts) {
            shareCalls.push({ uri, opts });
          },
        },
      },
    });

    try {
      const { shareInvoicePdfFile } = pdfLoader.exports;

      // 1. Readable Print URI copies into sanitized Paths.cache PDF & shares without deleting cache destination
      const res1 = await shareInvoicePdfFile({
        html: '<html><body>INV-01</body></html>',
        width: 226,
        invoiceNumber: 'INV/2026:01',
      });
      assert.equal(res1.shared, true);
      assert.equal(res1.filename, 'Invoice-INV-2026-01.pdf');
      assert.equal(res1.uri, 'file:///cache/Invoice-INV-2026-01.pdf');
      assert.equal(shareCalls.length, 1);
      assert.equal(shareCalls[0].uri, 'file:///cache/Invoice-INV-2026-01.pdf');
      assert.equal(shareCalls[0].opts.mimeType, 'application/pdf');
      assert.ok(virtualFs.has('file:///cache/Invoice-INV-2026-01.pdf'));
      assert.ok(deletedUris.includes('file:///host/Print/temp-uuid.pdf'));

      // 2. Android inaccessible Print URI falls back cleanly to base64 write into Paths.cache
      printCalls.length = 0;
      shareCalls.length = 0;
      virtualFs.clear();
      simulateInaccessiblePrintUri = true;

      const res2 = await shareInvoicePdfFile({
        html: '<html><body>INV-02</body></html>',
        width: 595,
        invoiceNumber: 'INV-2026-02',
      });
      assert.equal(res2.shared, true);
      assert.equal(printCalls.length, 2);
      assert.equal(printCalls[1].base64, true);
      assert.equal(shareCalls.length, 1);
      assert.equal(shareCalls[0].uri, 'file:///cache/Invoice-INV-2026-02.pdf');
      assert.equal(
        Buffer.from(virtualFs.get('file:///cache/Invoice-INV-2026-02.pdf')).toString(),
        '%PDF-1.4 sample invoice bytes'
      );

      // 3. Empty/zero-byte output rejects cleanly without calling Sharing.shareAsync
      shareCalls.length = 0;
      simulateEmptyOutput = true;
      await assert.rejects(
        () =>
          shareInvoicePdfFile({
            html: '<html><body>Empty</body></html>',
            invoiceNumber: 'INV-EMPTY',
          }),
        /Failed to generate readable PDF bytes/
      );
      assert.equal(shareCalls.length, 0);
    } finally {
      pdfLoader.cleanup();
    }
  });
});
