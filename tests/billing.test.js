const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const Module = require('node:module');
const path = require('node:path');
const babel = require('@babel/core');

const APP_ROOT = path.resolve(__dirname, '..');

function loadTranspiledModule(entryFile, { env = {}, mocks = {}, isDev = false } = {}) {
  const prevEnv = { ...process.env };
  const prevDev = global.__DEV__;
  Object.assign(process.env, env);
  global.__DEV__ = isDev;

  const cache = {};

  function compileAndLoad(filePath) {
    const resolved = require.resolve(filePath);
    if (cache[resolved]) {
      return cache[resolved].exports;
    }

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
        if (/\.(png|jpe?g|webp|gif|wav|mp3|ogg|m4a)$/i.test(request)) {
          return { uri: request };
        }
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

      const rootRequire = Module.createRequire(resolved);
      return rootRequire(request);
    }

    const fn = new Function('exports', 'require', 'module', '__filename', '__dirname', transformed.code);
    fn(mod.exports, localRequire, mod, resolved, localDir);
    return mod.exports;
  }

  try {
    return {
      exports: compileAndLoad(path.join(APP_ROOT, entryFile)),
      load: (relPath) => compileAndLoad(path.join(APP_ROOT, relPath)),
      cleanup: () => {
        process.env = prevEnv;
        if (prevDev === undefined) {
          delete global.__DEV__;
        } else {
          global.__DEV__ = prevDev;
        }
      },
    };
  } catch (err) {
    process.env = prevEnv;
    if (prevDev === undefined) delete global.__DEV__;
    else global.__DEV__ = prevDev;
    throw err;
  }
}

function createStorageMocks() {
  const secureMap = new Map();
  const asyncMap = new Map();

  const secureStoreMock = {
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: 5,
    async isAvailableAsync() {
      return true;
    },
    async setItemAsync(key, value) {
      secureMap.set(key, String(value));
    },
    async getItemAsync(key) {
      return secureMap.has(key) ? secureMap.get(key) : null;
    },
    async deleteItemAsync(key) {
      secureMap.delete(key);
    },
  };

  const asyncStorageMock = {
    async setItem(key, value) {
      asyncMap.set(key, String(value));
    },
    async getItem(key) {
      return asyncMap.has(key) ? asyncMap.get(key) : null;
    },
    async removeItem(key) {
      asyncMap.delete(key);
    },
    async multiRemove(keys) {
      for (const k of keys) asyncMap.delete(k);
    },
  };

  return { secureMap, asyncMap, secureStoreMock, asyncStorageMock };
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
          if (typeof slot.cleanup === 'function') {
            slot.cleanup();
          }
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
        slots[idx] = {
          kind: 'state',
          value: typeof init === 'function' ? init() : init,
        };
      }
      const setState = (updater) => {
        if (!mounted) return;
        const nextVal =
          typeof updater === 'function' ? updater(slots[idx].value) : updater;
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
        slots[idx] = { kind: 'ref', ref: { current: init } };
      }
      return slots[idx].ref;
    },
    useCallback(fn, deps) {
      const idx = cursor++;
      const prev = slots[idx];
      if (!prev || depsChanged(prev.deps, deps)) {
        slots[idx] = { kind: 'memo', value: fn, deps };
      }
      return slots[idx].value;
    },
    useMemo(factory, deps) {
      const idx = cursor++;
      const prev = slots[idx];
      if (!prev || depsChanged(prev.deps, deps)) {
        slots[idx] = { kind: 'memo', value: factory(), deps };
      }
      return slots[idx].value;
    },
    useEffect(create, deps) {
      const idx = cursor++;
      const prev = slots[idx];
      if (!prev || depsChanged(prev.deps, deps)) {
        slots[idx] = {
          kind: 'effect',
          create,
          deps,
          cleanup: prev?.cleanup || null,
          pending: true,
        };
      }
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

function createRnStub({ appState = 'active' } = {}) {
  let currentAppState = appState;
  const appStateListeners = new Set();
  const backListeners = [];

  const stub = {
    StyleSheet: { create: (obj) => obj },
    View: 'View',
    Text: 'Text',
    TextInput: 'TextInput',
    Image: 'Image',
    Pressable: 'Pressable',
    ScrollView: 'ScrollView',
    Modal: 'Modal',
    ActivityIndicator: 'ActivityIndicator',
    KeyboardAvoidingView: 'KeyboardAvoidingView',
    Platform: { OS: 'android' },
    Switch: 'Switch',
    AppState: {
      get currentState() {
        return currentAppState;
      },
      addEventListener(event, listener) {
        if (event === 'change') {
          appStateListeners.add(listener);
        }
        return {
          remove() {
            appStateListeners.delete(listener);
          },
        };
      },
    },
    BackHandler: {
      addEventListener(event, listener) {
        if (event === 'hardwareBackPress') {
          backListeners.push(listener);
        }
        return {
          remove() {
            const idx = backListeners.indexOf(listener);
            if (idx >= 0) backListeners.splice(idx, 1);
          },
        };
      },
    },
  };

  return {
    rnStub: stub,
    emitAppState(nextState) {
      currentAppState = nextState;
      for (const listener of [...appStateListeners]) {
        listener(nextState);
      }
    },
    triggerHardwareBack() {
      for (let i = backListeners.length - 1; i >= 0; i -= 1) {
        if (backListeners[i]() === true) {
          return true;
        }
      }
      return false;
    },
  };
}

describe('a2zApp Phase 2 Billing Foundation', () => {
  it('verifies billingApi, customerApi, itemApi, salesApi endpoints, FormData multipart boundaries & timeout overrides', async () => {
    const { secureStoreMock, asyncStorageMock } = createStorageMocks();
    const requests = [];

    const server = http.createServer((req, res) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const rawBody = Buffer.concat(chunks).toString('utf8');
        requests.push({
          method: req.method,
          url: req.url,
          headers: req.headers,
          body: rawBody,
        });

        res.setHeader('Content-Type', 'application/json');
        if (req.url === '/api/billing/drafts/d1/slow-timeout-test') {
          setTimeout(() => {
            res.end(JSON.stringify({ success: true }));
          }, 150);
          return;
        }
        if (req.method === 'POST' && req.url === '/api/billing/drafts') {
          res.statusCode = 201;
          res.end(JSON.stringify({ success: true, data: { id: 'd1', version: 1, billType: 'cash' } }));
          return;
        }
        res.statusCode = 200;
        res.end(JSON.stringify({ success: true, data: { ok: true } }));
      });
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
      await storage.setAccessToken('jwt-abc');
      await storage.setActiveStoreId('store-101');
      const { apiRequest } = loader.exports;
      const { billingApi } = loader.load('src/api/billingApi.js');
      const { customerApi } = loader.load('src/api/customerApi.js');
      const { itemApi } = loader.load('src/api/itemApi.js');
      const { salesApi } = loader.load('src/api/salesApi.js');

      await billingApi.createDraft({ billType: 'cash' });
      await billingApi.getDrafts({ page: 2, limit: 10, search: 'raju', billType: 'credit', status: 'all' });
      await billingApi.getDraftById('d1');
      await billingApi.updateDraft('d1', { billType: 'credit', expectedVersion: 1 });
      await billingApi.parseLines('d1', 'pipe x 2', 1);
      await billingApi.addLine('d1', { itemId: 'it1', quantity: 2, unitType: 'UNIT', expectedVersion: 2 });
      await billingApi.updateLine('d1', 'l1', { quantity: 3, expectedVersion: 3 });
      await billingApi.deleteLine('d1', 'l1', 4);
      await billingApi.refreshPrices('d1', 5);
      await billingApi.searchItems('elbow', 8);
      await billingApi.getCustomerCredit('c1');
      await billingApi.requestDiscount('d1', { reason: 'Regular buyer', requestedPercent: 5, expectedVersion: 5 });
      await billingApi.cancelDiscount('d1', 6);
      await billingApi.requestCreditOverride('d1', { reason: 'Assured settlement', expectedVersion: 6 });
      await billingApi.cancelCreditOverride('d1', 7);
      await billingApi.postDraftBill('d1', { expectedVersion: 7, mode: 'CASH', amountReceived: 500 });
      await billingApi.discardDraft('d1', 8, { headers: { 'x-store-id': 'store-override' } });

      // Multipart FormData OCR upload with boundary
      const fd = new FormData();
      fd.append('file', new Blob(['bill-image'], { type: 'image/png' }), 'handwritten.png');
      fd.append('expectedVersion', '9');
      await billingApi.extractFromFile('d1', fd, 9, { timeout: 45000 });

      // Customer, Barcode scan & Sales invoice print helpers
      await customerApi.getCustomers({ search: 'Anil', page: 1 });
      await customerApi.lookupCustomers('9876543210');
      await customerApi.createCustomer({ name: 'Anil', mobile: '9876543210' });
      await itemApi.scanItem('8901234567890');
      await salesApi.getInvoicePrintData('inv-1');

      // Per-request timeout override works without mutating global 15s default
      await assert.rejects(
        () => apiRequest('/billing/drafts/d1/slow-timeout-test', { timeout: 30 }),
        (err) => err.code === 'ECONNABORTED'
      );

      // Verify exact HTTP contracts & headers
      const jsonPost = requests.find((r) => r.method === 'POST' && r.url === '/api/billing/drafts');
      assert.equal(jsonPost.headers.authorization, 'Bearer jwt-abc');
      assert.equal(jsonPost.headers['x-store-id'], 'store-101');
      assert.match(jsonPost.headers['content-type'], /^application\/json/);

      const deleteLineReq = requests.find((r) => r.method === 'DELETE' && r.url === '/api/billing/drafts/d1/lines/l1');
      assert.deepEqual(JSON.parse(deleteLineReq.body), { expectedVersion: 4 });

      const discardOverrideReq = requests.find((r) => r.method === 'DELETE' && r.url === '/api/billing/drafts/d1');
      assert.equal(discardOverrideReq.headers['x-store-id'], 'store-override');
      assert.deepEqual(JSON.parse(discardOverrideReq.body), { expectedVersion: 8 });

      const ocrReq = requests.find((r) => r.url === '/api/billing/drafts/d1/extract-from-file');
      assert.match(ocrReq.headers['content-type'], /^multipart\/form-data;\s*boundary=/i);
      assert.match(ocrReq.body, /filename="handwritten\.png"/);
      assert.match(ocrReq.body, /name="expectedVersion"\r\n\r\n9/);

      const expectedEndpoints = [
        'GET /api/billing/drafts?page=2&limit=10&search=raju&billType=credit',
        'GET /api/billing/drafts/d1',
        'PATCH /api/billing/drafts/d1',
        'POST /api/billing/drafts/d1/lines/parse',
        'POST /api/billing/drafts/d1/lines',
        'PATCH /api/billing/drafts/d1/lines/l1',
        'POST /api/billing/drafts/d1/refresh-prices',
        'GET /api/billing/items/search?q=elbow&limit=8',
        'GET /api/billing/customers/c1/credit',
        'POST /api/billing/drafts/d1/discount/request',
        'POST /api/billing/drafts/d1/discount/cancel',
        'POST /api/billing/drafts/d1/credit-override/request',
        'POST /api/billing/drafts/d1/credit-override/cancel',
        'POST /api/billing/drafts/d1/post',
        'GET /api/customers?page=1&search=Anil',
        'GET /api/customers/lookup?mobile=9876543210',
        'POST /api/customers',
        'GET /api/items/scan/8901234567890',
        'GET /api/sales/invoices/inv-1/print',
      ];
      const observedSet = new Set(requests.map((r) => `${r.method} ${r.url}`));
      for (const sig of expectedEndpoints) {
        assert.ok(observedSet.has(sig), `Missing expected endpoint call: ${sig}`);
      }
    } finally {
      loader.cleanup();
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('enforces serialized expectedVersion chaining, 409 stale draft recovery, AppState 5s approval polling & store isolation in useBillDraft', async () => {
    const harness = createHookHarness();
    const { rnStub, emitAppState } = createRnStub({ appState: 'active' });

    const intervalTimers = [];
    const clearedIntervals = [];
    let nextTimerId = 1;
    const origSetInterval = global.setInterval;
    const origClearInterval = global.clearInterval;

    global.setInterval = (fn, ms) => {
      const id = nextTimerId++;
      intervalTimers.push({ id, fn, ms });
      return id;
    };
    global.clearInterval = (id) => {
      clearedIntervals.push(id);
    };

    let currentAuth = {
      user: { id: 'u1', role: 'salesman', permissions: ['billing'] },
      selectedStore: { id: 'store-A', name: 'Store A' },
      isAuthenticated: true,
      recordActivity: () => {},
    };

    let serverVersion = 1;
    let draftStatusState = {
      discountStatus: 'none',
      creditOverrideStatus: 'none',
    };
    const seenAddVersions = [];
    let pollCalls = 0;
    let shouldConflictNextAdd = false;

    const loader = loadTranspiledModule('src/hooks/useBillDraft.js', {
      mocks: {
        react: harness.reactStub,
        'react-native': rnStub,
        '../hooks/useAuth': { useAuth: () => currentAuth },
        '../api/billingApi': {
          billingApi: {
            async getDraftById(id) {
              pollCalls += 1;
              return {
                success: true,
                data: {
                  id,
                  draftNumber: 'D-001',
                  status: 'open',
                  version: serverVersion,
                  billType: 'cash',
                  discountStatus: draftStatusState.discountStatus,
                  creditOverrideStatus: draftStatusState.creditOverrideStatus,
                  lines: [],
                  totals: { total: 450 },
                  updatedAt: '2026-12-19T12:00:00.000Z',
                },
              };
            },
            async addLine(id, payload) {
              seenAddVersions.push(payload.expectedVersion);
              await new Promise((r) => setTimeout(r, 15));
              if (shouldConflictNextAdd) {
                shouldConflictNextAdd = false;
                serverVersion = 7;
                const err = new Error('Draft changed elsewhere');
                err.status = 409;
                err.data = { code: 'DRAFT_VERSION_MISMATCH', message: 'Draft changed elsewhere' };
                throw err;
              }
              serverVersion += 1;
              return {
                success: true,
                data: {
                  id,
                  draftNumber: 'D-001',
                  status: 'open',
                  version: serverVersion,
                  billType: 'cash',
                  discountStatus: 'pending',
                  creditOverrideStatus: 'none',
                  lines: [{ lineId: `l-${serverVersion}`, itemName: 'Pipe', quantity: 1 }],
                  totals: { total: 450 },
                },
              };
            },
            async discardDraft() {
              return { success: true };
            },
          },
        },
      },
      isDev: false,
    });

    try {
      const { useBillDraft } = loader.exports;
      harness.mount(useBillDraft, 'd-1', { isActive: true });

      // Wait initial draft load
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(harness.current().draft.version, 1);
      assert.equal(harness.current().canViewPrices, false);
      // Zero approval polling timers when discount/credit override is not pending
      assert.equal(intervalTimers.length, 0);

      // Fire two rapid addLine mutations -> queue serializes versions 1 then 2
      const p1 = harness.current().addLine({ itemId: 'i1', quantity: 1, unitType: 'UNIT' });
      const p2 = harness.current().addLine({ itemId: 'i2', quantity: 2, unitType: 'UNIT' });
      await Promise.all([p1, p2]);
      assert.deepEqual(seenAddVersions, [1, 2]);
      assert.equal(harness.current().draft.version, 3);

      // Now discountStatus became 'pending', so one 5-second interval should be registered
      assert.equal(harness.current().hasPendingApproval, true);
      assert.equal(intervalTimers.length, 1);
      assert.equal(intervalTimers[0].ms, 5000);

      // Trigger interval poll and confirm discount approval updates draft
      const pollsBeforeTick = pollCalls;
      draftStatusState.discountStatus = 'approved';
      serverVersion = 4;
      await intervalTimers[0].fn();
      assert.equal(pollCalls, pollsBeforeTick + 1);
      assert.equal(harness.current().draft.discountStatus, 'approved');
      assert.equal(harness.current().hasPendingApproval, false);

      // Switch back to pending -> interval arms, backgrounding clears it, foregrounding polls immediately
      serverVersion = 4;
      draftStatusState.discountStatus = 'pending';
      await harness.current().addLine({ itemId: 'i3', quantity: 1, unitType: 'UNIT' });
      const activeTimerId = intervalTimers[intervalTimers.length - 1].id;
      emitAppState('background');
      assert.ok(clearedIntervals.includes(activeTimerId));

      const pollsBeforeResume = pollCalls;
      emitAppState('active');
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(pollCalls, pollsBeforeResume + 1);

      // 409 Version Mismatch triggers automatic recovery reload from server
      shouldConflictNextAdd = true;
      const conflictRes = await harness.current().addLine({ itemId: 'i4', quantity: 1, unitType: 'UNIT' });
      assert.equal(conflictRes.success, false);
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(harness.current().draft.version, 7);

      // Cross-store switch immediately wipes draft before new store fetch completes
      currentAuth = { ...currentAuth, selectedStore: { id: 'store-B', name: 'Store B' } };
      harness.rerender('d-1', { isActive: true });
      assert.equal(harness.current().draft, null);
      assert.equal(harness.current().currentStoreId, 'store-B');
    } finally {
      harness.unmount();
      global.setInterval = origSetInterval;
      global.clearInterval = origClearInterval;
      loader.cleanup();
    }
  });

  it('prevents cross-store leakage, aborts stale list queries & deduplicates rapid creates in useBillDrafts', async () => {
    const harness = createHookHarness();
    let currentAuth = {
      user: { id: 'u1', role: 'admin', permissions: [] },
      selectedStore: { id: 'store-A', name: 'Store A' },
      recordActivity: () => {},
    };

    let createCalls = 0;
    let discardCalls = [];
    const getDraftCalls = [];

    const loader = loadTranspiledModule('src/hooks/useBillDrafts.js', {
      mocks: {
        react: harness.reactStub,
        '../hooks/useAuth': { useAuth: () => currentAuth },
        '../api/billingApi': {
          billingApi: {
            async getDrafts(params, options) {
              const storeSnapshot = currentAuth.selectedStore.id;
              getDraftCalls.push({ store: storeSnapshot, params, aborted: Boolean(options?.signal?.aborted) });
              await new Promise((r) => setTimeout(r, storeSnapshot === 'store-A' ? 50 : 10));
              if (options?.signal?.aborted) {
                const err = new Error('Canceled');
                err.isCanceled = true;
                err.code = 'ERR_CANCELED';
                throw err;
              }
              return {
                success: true,
                data: [{ id: `draft-${storeSnapshot}`, draftNumber: storeSnapshot, totals: { total: 100 } }],
                pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
              };
            },
            async createDraft() {
              createCalls += 1;
              await new Promise((r) => setTimeout(r, 20));
              return { success: true, data: { id: 'new-d1', version: 1 } };
            },
            async discardDraft(id, expectedVersion) {
              discardCalls.push({ id, expectedVersion });
              return { success: true };
            },
          },
        },
      },
      isDev: false,
    });

    try {
      const { useBillDrafts } = loader.exports;
      harness.mount(useBillDrafts, { enabled: true });

      // Rapidly switch stores before slow store-A response completes
      currentAuth = { ...currentAuth, selectedStore: { id: 'store-B', name: 'Store B' } };
      harness.rerender({ enabled: true });
      assert.deepEqual(harness.current().drafts, []);

      await new Promise((r) => setTimeout(r, 70));
      assert.equal(harness.current().drafts.length, 1);
      assert.equal(harness.current().drafts[0].id, 'draft-store-B');

      // Double-tap createDraft coalesces into single network POST
      const [c1, c2] = await Promise.all([
        harness.current().createDraft({ billType: 'cash' }),
        harness.current().createDraft({ billType: 'cash' }),
      ]);
      assert.equal(createCalls, 1);
      assert.equal(c1.data.id, 'new-d1');
      assert.equal(c2.data.id, 'new-d1');

      // Confirmed discard sends exact expectedVersion
      harness.current().openDiscardDialog({ id: 'draft-store-B', version: 3 });
      await harness.current().confirmDiscard();
      assert.deepEqual(discardCalls, [{ id: 'draft-store-B', expectedVersion: 3 }]);
    } finally {
      harness.unmount();
      loader.cleanup();
    }
  });

  it('enforces role/permission gating, Dashboard New Bill vs Workspace intent, price privacy & Android Back empty draft cleanup', async () => {
    const { rnStub, triggerHardwareBack } = createRnStub({ appState: 'active' });

    // 1. Permission & helper checks
    const helperLoader = loadTranspiledModule('src/utils/billingHelpers.js', { isDev: false });
    try {
      const helpers = helperLoader.exports;
      assert.equal(helpers.canAccessBilling({ role: 'admin', permissions: [] }), true);
      assert.equal(helpers.canAccessBilling({ role: 'salesman', permissions: ['billing'] }), true);
      assert.equal(helpers.canAccessBilling({ role: 'salesman', permissions: ['inventory'] }), false);
      assert.equal(helpers.canAccessBilling({ role: 'collections', permissions: [] }), false);
      assert.equal(helpers.canViewFinancialDetails({ role: 'admin' }), true);
      assert.equal(helpers.canViewFinancialDetails({ role: 'salesman' }), false);
      assert.equal(helpers.isDraftEmpty({ status: 'open', lines: [], walkIn: { name: '', mobile: '' } }), true);
      assert.equal(helpers.isDraftEmpty({ status: 'open', lines: [{ lineId: '1' }] }), false);
      assert.equal(helpers.getDraftTotalAmount({ totals: { total: 1299.5 } }), 1299.5);
    } finally {
      helperLoader.cleanup();
    }

    // 2. DashboardScreen "New bill" passes { openNewDraft: true }, Workspace Billing passes no flag
    const navCalls = [];
    const dashLoader = loadTranspiledModule('src/screens/DashboardScreen.jsx', {
      mocks: {
        'react-native': rnStub,
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
        '../hooks/useAuth': {
          useAuth: () => ({
            user: { name: 'Raju', role: 'salesman', permissions: ['billing'] },
            role: 'salesman',
            selectedStore: { id: 's1', name: 'Main Store' },
            recordActivity: () => {},
          }),
        },
      },
      isDev: false,
    });
    try {
      const DashboardScreen = dashLoader.exports.default;
      const tree = DashboardScreen({
        workspaceModules: [{ key: 'billing', tabKey: 'billing', title: 'Billing', subtitle: 'Bills', icon: 'receipt-outline' }],
        onNavigateTab: (tabKey, opts) => navCalls.push({ tabKey, opts }),
      });

      const pressables = [];
      (function collect(node) {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) return node.forEach(collect);
        if (node.type === 'Pressable' && typeof node.props?.onPress === 'function') {
          pressables.push(node);
        }
        collect(node.props?.children);
      })(tree);

      assert.equal(pressables.length, 2);
      pressables[0].props.onPress(); // Hero "New bill" button
      pressables[1].props.onPress(); // Workspace "Billing" row
      assert.deepEqual(navCalls, [
        { tabKey: 'billing', opts: { openNewDraft: true } },
        { tabKey: 'billing', opts: undefined },
      ]);
    } finally {
      dashLoader.cleanup();
    }

    // 3. BillingScreen entry intents, real BillEditorView Android Back cleanup, and role-based price privacy
    const screenHarness = createHookHarness();
    const emptyEditorHarness = createHookHarness();
    const discardedOnExit = [];
    let backToDashCount = 0;

    const currentMockDraft = {
      id: 'd-empty',
      draftNumber: 'D-900',
      status: 'open',
      version: 2,
      billType: 'cash',
      walkIn: { name: '', mobile: '' },
      lines: [],
      totals: { total: 0, subtotal: 0 },
    };

    const { secureStoreMock: bSec, asyncStorageMock: bAsync } = createStorageMocks();
    const billingLoader = loadTranspiledModule('src/screens/BillingScreen.jsx', {
      mocks: {
        react: screenHarness.reactStub,
        'react-native': rnStub,
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
        '../api/billingApi': {
          billingApi: {
            async discardDraft(id, expectedVersion) {
              discardedOnExit.push({ id, version: expectedVersion });
              return { success: true };
            },
          },
        },
        '../components/billing/BillEditorView': {
          __esModule: true,
          default: function BillEditorView() {
            return null;
          },
        },
        '../hooks/useAuth': {
          useAuth: () => ({
            user: { id: 'u-sales', role: 'salesman', permissions: ['billing'] },
            selectedStore: { id: 's1', name: 'Main Store' },
            isAuthenticated: true,
            recordActivity: () => {},
          }),
        },
        '../hooks/useBillDrafts': {
          useBillDrafts: () => ({
            userRole: 'salesman',
            drafts: [],
            pagination: { page: 1, totalPages: 1, total: 0 },
            filters: { billType: 'all', search: '', showDiscarded: false },
            loading: false,
            error: null,
            isCreating: false,
            discardingDraft: null,
            isDiscarding: false,
            discardError: null,
            fetchDrafts: async () => {},
            setPage: () => {},
            setBillType: () => {},
            setSearch: () => {},
            setShowDiscarded: () => {},
            openDiscardDialog: () => {},
            closeDiscardDialog: () => {},
            confirmDiscard: async () => {},
            createDraft: async () => ({ success: true, data: currentMockDraft }),
          }),
        },
      },
      isDev: false,
    });

    const emptyEditorLoader = loadTranspiledModule('src/components/billing/BillEditorView.jsx', {
      mocks: {
        react: emptyEditorHarness.reactStub,
        'react-native': rnStub,
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
        'expo-constants': { default: { expoConfig: { extra: {} } }, expoConfig: { extra: {} } },
        'expo-secure-store': bSec,
        '@react-native-async-storage/async-storage': bAsync,
        'expo-camera': {
          CameraView: 'CameraView',
          useCameraPermissions: () => [null, async () => ({ granted: false })],
        },
        'expo-audio': {
          createAudioPlayer: () => ({ currentTime: 0, play() {}, seekTo: async () => {}, remove() {} }),
          setAudioModeAsync: async () => {},
        },
        'expo-haptics': {
          ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
          impactAsync: async () => {},
        },
        'expo-image-picker': {
          launchCameraAsync: async () => ({ canceled: true }),
          launchImageLibraryAsync: async () => ({ canceled: true }),
          requestCameraPermissionsAsync: async () => ({ granted: false }),
          requestMediaLibraryPermissionsAsync: async () => ({ granted: false }),
        },
        'expo-document-picker': {
          getDocumentAsync: async () => ({ canceled: true }),
        },
        'expo-image-manipulator': {
          SaveFormat: { JPEG: 'jpeg', PNG: 'png', WEBP: 'webp' },
          ImageManipulator: { manipulate: () => ({ renderAsync: async () => ({ saveAsync: async () => ({ uri: '' }), release: () => {} }), release: () => {} }) },
        },
        'expo-file-system': {
          File: class MockFile { constructor() { this.exists = false; this.size = 0; } info() { return { size: 0 }; } delete() {} },
        },
        'expo-print': {
          printAsync: async () => {},
          printToFileAsync: async () => ({ uri: 'file:///mock.pdf' }),
        },
        'expo-sharing': {
          isAvailableAsync: async () => false,
          shareAsync: async () => {},
        },
        '../../api/itemApi': {
          itemApi: { scanItem: async () => ({ data: {} }) },
        },
        '../../api/salesApi': {
          salesApi: { getInvoiceById: async () => ({ data: {} }) },
        },
        '../../hooks/useAuth': {
          useAuth: () => ({
            selectedStore: { id: 's1', name: 'Main Store' },
            isAuthenticated: true,
            recordActivity: () => {},
          }),
        },
        '../../hooks/useBillDraft': {
          useBillDraft: () => ({
            canViewPrices: false,
            draft: currentMockDraft,
            loading: false,
            error: null,
            savingStatus: 'saved',
            lastSavedTime: '10:00 AM',
            isStale: false,
            hasPendingApproval: false,
            toast: null,
            reloadDraft: async () => {},
            extractFromFile: async () => ({ success: true }),
            requestDiscount: async () => ({ success: true }),
            cancelDiscount: async () => ({ success: true }),
            requestCreditOverride: async () => ({ success: true }),
            cancelCreditOverride: async () => ({ success: true }),
            discardDraft: async () => {
              discardedOnExit.push({ id: currentMockDraft.id, version: currentMockDraft.version });
              return { success: true };
            },
            dismissToast: () => {},
          }),
        },
        '../../api/billingApi': {
          billingApi: {
            async discardDraft(id, expectedVersion) {
              discardedOnExit.push({ id, version: expectedVersion });
              return { success: true };
            },
          },
        },
      },
      isDev: false,
    });

    try {
      const BillingScreen = billingLoader.exports.default;
      const RealBillEditorView = emptyEditorLoader.exports.default;

      // Opening from Dashboard "New bill" creates a draft and selects BillEditorView
      screenHarness.mount(BillingScreen, {
        entryIntent: { mode: 'new-draft', nonce: 1 },
        onBackToDashboard: () => {
          backToDashCount += 1;
        },
      });

      await new Promise((r) => setTimeout(r, 20));
      const editorEl = screenHarness.current();
      assert.equal(editorEl.type.name, 'BillEditorView');
      assert.equal(editorEl.props.draftId, 'd-empty');

      // Mount real BillEditorView with props provided by BillingScreen
      emptyEditorHarness.mount(RealBillEditorView, editorEl.props);

      // Hardware back inside empty BillEditorView auto-discards empty draft and returns to DraftListView
      assert.equal(triggerHardwareBack(), true);
      await new Promise((r) => setTimeout(r, 15));
      assert.deepEqual(discardedOnExit, [{ id: 'd-empty', version: 2 }]);
      assert.equal(screenHarness.current().type.name, 'DraftListView');

      // Hardware back from DraftListView navigates back to Dashboard
      assert.equal(triggerHardwareBack(), true);
      assert.equal(backToDashCount, 1);

      // Bottom Billing tab / Workspace entry intent renders DraftListView directly
      screenHarness.rerender({
        entryIntent: { mode: 'list', nonce: 2 },
        onBackToDashboard: () => {},
      });
      assert.equal(screenHarness.current().type.name, 'DraftListView');
    } finally {
      emptyEditorHarness.unmount();
      emptyEditorLoader.cleanup();
      screenHarness.unmount();
      billingLoader.cleanup();
    }

    // 4. Verify non-empty draft skips auto-discard and hides unit rate / amount / subtotal for salesman
    const editorHarness = createHookHarness();
    let nonEmptyDiscardCalls = 0;
    const editorLoader = loadTranspiledModule('src/components/billing/BillEditorView.jsx', {
      mocks: {
        react: editorHarness.reactStub,
        'react-native': rnStub,
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
        'expo-constants': { default: { expoConfig: { extra: {} } }, expoConfig: { extra: {} } },
        'expo-secure-store': bSec,
        '@react-native-async-storage/async-storage': bAsync,
        'expo-camera': {
          CameraView: 'CameraView',
          useCameraPermissions: () => [null, async () => ({ granted: false })],
        },
        'expo-audio': {
          createAudioPlayer: () => ({ currentTime: 0, play() {}, seekTo: async () => {}, remove() {} }),
          setAudioModeAsync: async () => {},
        },
        'expo-haptics': {
          ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
          impactAsync: async () => {},
        },
        'expo-image-picker': {
          launchCameraAsync: async () => ({ canceled: true }),
          launchImageLibraryAsync: async () => ({ canceled: true }),
          requestCameraPermissionsAsync: async () => ({ granted: false }),
          requestMediaLibraryPermissionsAsync: async () => ({ granted: false }),
        },
        'expo-document-picker': {
          getDocumentAsync: async () => ({ canceled: true }),
        },
        'expo-image-manipulator': {
          SaveFormat: { JPEG: 'jpeg', PNG: 'png', WEBP: 'webp' },
          ImageManipulator: { manipulate: () => ({ renderAsync: async () => ({ saveAsync: async () => ({ uri: '' }), release: () => {} }), release: () => {} }) },
        },
        'expo-file-system': {
          File: class MockFile { constructor() { this.exists = false; this.size = 0; } info() { return { size: 0 }; } delete() {} },
        },
        'expo-print': {
          printAsync: async () => {},
          printToFileAsync: async () => ({ uri: 'file:///mock.pdf' }),
        },
        'expo-sharing': {
          isAvailableAsync: async () => false,
          shareAsync: async () => {},
        },
        '../../api/itemApi': {
          itemApi: { scanItem: async () => ({ data: {} }) },
        },
        '../../api/salesApi': {
          salesApi: { getInvoiceById: async () => ({ data: {} }) },
        },
        '../../hooks/useAuth': {
          useAuth: () => ({
            selectedStore: { id: 's1', name: 'Main Store' },
            isAuthenticated: true,
            recordActivity: () => {},
          }),
        },
        '../../hooks/useBillDraft': {
          useBillDraft: () => ({
            canViewPrices: false,
            draft: {
              id: 'd-2',
              draftNumber: 'D-901',
              status: 'open',
              version: 3,
              billType: 'cash',
              lines: [
                {
                  lineId: 'l1',
                  status: 'matched',
                  itemName: 'CPVC Elbow',
                  quantity: 2,
                  unitType: 'UNIT',
                  rate: 55,
                  amount: 110,
                  stock: { availableBase: 10, enough: true },
                },
              ],
              summary: { lineCount: 1, matchedCount: 1, unclearCount: 0 },
              totals: {
                total: 110,
                subtotal: 93.22,
                taxBreakup: [{ ratePercent: 18, tax: 16.78 }],
              },
            },
            loading: false,
            error: null,
            savingStatus: 'saved',
            lastSavedTime: '10:15 AM',
            isStale: false,
            hasPendingApproval: false,
            toast: null,
            reloadDraft: async () => {},
            extractFromFile: async () => ({ success: true }),
            requestDiscount: async () => ({ success: true }),
            cancelDiscount: async () => ({ success: true }),
            requestCreditOverride: async () => ({ success: true }),
            cancelCreditOverride: async () => ({ success: true }),
            discardDraft: async () => {
              nonEmptyDiscardCalls += 1;
            },
            dismissToast: () => {},
          }),
        },
        '../../api/billingApi': {
          billingApi: {
            discardDraft: async () => {
              nonEmptyDiscardCalls += 1;
            },
          },
        },
      },
      isDev: false,
    });

    try {
      const BillEditorView = editorLoader.exports.default;
      function findByType(node, targetType) {
        if (!node || typeof node !== 'object') return null;
        if (Array.isArray(node)) {
          for (const item of node) {
            const match = findByType(item, targetType);
            if (match) return match;
          }
          return null;
        }
        if (node.type === targetType) return node;
        return findByType(node.props?.children, targetType);
      }
      let registeredExit = null;
      let exitedNonEmpty = false;
      const tree = editorHarness.mount(BillEditorView, {
        draftId: 'd-2',
        onBackToList: () => {
          exitedNonEmpty = true;
        },
        onRegisterBackHandler: (fn) => {
          registeredExit = fn;
        },
      });
      const ReviewLines = editorLoader.load('src/components/billing/ReviewLines.jsx').default;
      const BillSummaryCard = editorLoader.load('src/components/billing/BillSummaryCard.jsx').default;
      const reviewEl = findByType(tree, ReviewLines);
      const summaryEl = findByType(tree, BillSummaryCard);
      assert.ok(reviewEl, 'BillEditorView must render ReviewLines');
      assert.ok(summaryEl, 'BillEditorView must render BillSummaryCard');

      const reviewHarness = createHookHarness();
      const summaryHarness = createHookHarness();
      try {
        const reviewTree = reviewHarness.mount(ReviewLines, reviewEl.props);
        const summaryTree = summaryHarness.mount(BillSummaryCard, summaryEl.props);

        const texts = [];
        function collectText(node) {
          if (typeof node === 'string' || typeof node === 'number') {
            texts.push(String(node));
            return;
          }
          if (Array.isArray(node)) return node.forEach(collectText);
          if (node && typeof node === 'object') collectText(node.props?.children);
        }
        collectText(reviewTree);
        collectText(summaryTree);

        const joined = texts.join(' | ');
        assert.ok(joined.includes('₹110.00'), 'Grand total should be visible to salesman');
        assert.ok(!joined.includes('₹55.00'), 'Unit rate must stay hidden for salesman');
        assert.ok(!joined.includes('93.22'), 'Subtotal must stay hidden for salesman');
        assert.ok(!joined.includes('16.78'), 'Tax breakup must stay hidden for salesman');
      } finally {
        reviewHarness.unmount();
        summaryHarness.unmount();
      }

      await registeredExit?.();
      assert.equal(exitedNonEmpty, true);
      assert.equal(nonEmptyDiscardCalls, 0);
    } finally {
      editorHarness.unmount();
      editorLoader.cleanup();
    }
  });
});

