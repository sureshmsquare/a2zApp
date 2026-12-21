const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const path = require('node:path');
const babel = require('@babel/core');

const APP_ROOT = path.resolve(__dirname, '..');

function loadTranspiledModule(entryFile, { mocks = {} } = {}) {
  const prevDev = global.__DEV__;
  global.__DEV__ = false;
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
        if (/\.(png|jpe?g|webp|gif)$/i.test(request)) {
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
        const normalizedTarget = path.resolve(target);
        if (Object.prototype.hasOwnProperty.call(mocks, normalizedTarget)) {
          return mocks[normalizedTarget];
        }
        return compileAndLoad(target);
      }
      return Module.createRequire(resolved)(request);
    }

    const fn = new Function('exports', 'require', 'module', '__filename', '__dirname', transformed.code);
    fn(mod.exports, localRequire, mod, resolved, localDir);
    return mod.exports;
  }

  return {
    exports: compileAndLoad(path.join(APP_ROOT, entryFile)),
    load: (relPath) => compileAndLoad(path.join(APP_ROOT, relPath)),
    cleanup: () => {
      if (prevDev === undefined) delete global.__DEV__;
      else global.__DEV__ = prevDev;
    },
  };
}

function createReactTreeMounter() {
  const React = require('react');
  const internals = React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const instances = new Map();
  let dirty = false;
  let rootElement = null;
  let rootTree = null;

  function depsChanged(prevDeps, nextDeps) {
    if (!prevDeps || !nextDeps) return true;
    if (prevDeps.length !== nextDeps.length) return true;
    for (let i = 0; i < nextDeps.length; i += 1) {
      if (!Object.is(prevDeps[i], nextDeps[i])) return true;
    }
    return false;
  }

  function renderComposite(el, instPath, ctxMap, activePaths, pendingEffects) {
    activePaths.add(instPath);
    let inst = instances.get(instPath);
    if (!inst || inst.type !== el.type) {
      if (inst) {
        for (const s of inst.slots) {
          if (s?.kind === 'effect' && typeof s.cleanup === 'function') s.cleanup();
        }
      }
      inst = { type: el.type, slots: [], renderCount: 0 };
      instances.set(instPath, inst);
    }

    inst.renderCount += 1;
    let cursor = 0;
    const prevDispatcher = internals.H;

    function nextSlot(create) {
      const idx = cursor++;
      if (idx >= inst.slots.length) {
        inst.slots.push(create());
      }
      return inst.slots[idx];
    }

    internals.H = {
      useState(initial) {
        let isNew = false;
        const slot = nextSlot(() => {
          isNew = true;
          return {
            kind: 'state',
            value: typeof initial === 'function' ? initial() : initial,
            set: null,
          };
        });
        if (isNew || !slot.set) {
          slot.set = (updater) => {
            const nextVal = typeof updater === 'function' ? updater(slot.value) : updater;
            if (!Object.is(nextVal, slot.value)) {
              slot.value = nextVal;
              dirty = true;
            }
          };
        }
        return [slot.value, slot.set];
      },
      useRef(initial) {
        return nextSlot(() => ({ kind: 'ref', current: initial }));
      },
      useMemo(factory, deps) {
        const slot = nextSlot(() => ({
          kind: 'memo',
          deps: undefined,
          value: undefined,
          initialized: false,
        }));
        if (!slot.initialized || depsChanged(slot.deps, deps)) {
          slot.value = factory();
          slot.deps = deps ? [...deps] : undefined;
          slot.initialized = true;
        }
        return slot.value;
      },
      useCallback(fn, deps) {
        return internals.H.useMemo(() => fn, deps);
      },
      useEffect(create, deps) {
        const slot = nextSlot(() => ({
          kind: 'effect',
          deps: undefined,
          create,
          cleanup: null,
          initialized: false,
        }));
        slot.create = create;
        if (!slot.initialized || deps === undefined || depsChanged(slot.deps, deps)) {
          slot.deps = deps ? [...deps] : undefined;
          slot.initialized = true;
          pendingEffects.push(slot);
        }
      },
      useLayoutEffect(create, deps) {
        return internals.H.useEffect(create, deps);
      },
      useContext(ContextObj) {
        if (ctxMap.has(ContextObj)) return ctxMap.get(ContextObj);
        return ContextObj?._currentValue;
      },
      useId() {
        return nextSlot(() => ({ kind: 'id', value: `:r${cursor}:` })).value;
      },
    };

    let output;
    try {
      output = el.type(el.props);
    } finally {
      internals.H = prevDispatcher;
    }

    return visit(output, `${instPath}>`, ctxMap, activePaths, pendingEffects);
  }

  function visit(node, nodePath, ctxMap, activePaths, pendingEffects) {
    if (node === null || node === undefined || typeof node === 'boolean') return null;
    if (typeof node === 'string' || typeof node === 'number') return node;
    if (Array.isArray(node)) {
      return node.map((child, idx) => {
        const seg = child && child.key != null ? `k:${child.key}` : `i:${idx}`;
        return visit(child, `${nodePath}[${seg}]`, ctxMap, activePaths, pendingEffects);
      });
    }
    if (typeof node === 'object') {
      const sym = node.$$typeof ? String(node.$$typeof) : '';
      if (node.type && typeof node.type === 'object' && node.type.$$typeof) {
        const nextMap = new Map(ctxMap);
        nextMap.set(node.type, node.props?.value);
        if (node.type._context) nextMap.set(node.type._context, node.props?.value);
        return visit(node.props?.children, `${nodePath}P`, nextMap, activePaths, pendingEffects);
      }
      if (String(node.type) === 'Symbol(react.fragment)' || (sym && node.type === React.Fragment)) {
        return visit(node.props?.children, `${nodePath}F`, ctxMap, activePaths, pendingEffects);
      }
      if (typeof node.type === 'function') {
        const seg = node.key != null ? `K:${node.key}` : `C:${node.type.name || 'Anon'}`;
        return renderComposite(node, `${nodePath}${seg}`, ctxMap, activePaths, pendingEffects);
      }
      const nextProps = node.props ? { ...node.props } : {};
      if (Object.prototype.hasOwnProperty.call(nextProps, 'children')) {
        nextProps.children = visit(
          nextProps.children,
          `${nodePath}H:${String(node.type)}`,
          ctxMap,
          activePaths,
          pendingEffects
        );
      }
      return { ...node, props: nextProps };
    }
    return node;
  }

  function commitOnce() {
    const activePaths = new Set();
    const pendingEffects = [];
    rootTree = visit(rootElement, 'root', new Map(), activePaths, pendingEffects);
    for (const [p, inst] of [...instances.entries()]) {
      if (!activePaths.has(p)) {
        for (const s of inst.slots) {
          if (s?.kind === 'effect' && typeof s.cleanup === 'function') s.cleanup();
        }
        instances.delete(p);
      }
    }
    for (const slot of pendingEffects) {
      if (typeof slot.cleanup === 'function') {
        slot.cleanup();
        slot.cleanup = null;
      }
      const cleanupFn = slot.create?.();
      slot.cleanup = typeof cleanupFn === 'function' ? cleanupFn : null;
    }
  }

  function flushSync() {
    let depth = 0;
    do {
      depth += 1;
      if (depth > 50) throw new Error('Maximum update depth exceeded');
      dirty = false;
      commitOnce();
    } while (dirty);
    return depth;
  }

  async function settle(rounds = 8) {
    let maxDepth = 0;
    for (let i = 0; i < rounds; i += 1) {
      await new Promise((r) => setTimeout(r, 5));
      if (dirty) {
        maxDepth = Math.max(maxDepth, flushSync());
      }
    }
    return maxDepth;
  }

  return {
    mount(el) {
      rootElement = el;
      dirty = true;
      return flushSync();
    },
    update(el) {
      rootElement = el;
      dirty = true;
      return flushSync();
    },
    unmount() {
      for (const [, inst] of instances.entries()) {
        for (const s of inst.slots) {
          if (s?.kind === 'effect' && typeof s.cleanup === 'function') s.cleanup();
        }
      }
      instances.clear();
    },
    settle,
    getTree: () => rootTree,
  };
}

function collectTexts(tree) {
  const texts = [];
  function walk(node) {
    if (node == null || typeof node === 'boolean') return;
    if (typeof node === 'string' || typeof node === 'number') {
      texts.push(String(node));
      return;
    }
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (typeof node === 'object') {
      if (node.type === 'Text') {
        const flatten = (ch) => {
          if (typeof ch === 'string' || typeof ch === 'number') return String(ch);
          if (Array.isArray(ch)) return ch.map(flatten).join('');
          return '';
        };
        texts.push(flatten(node.props?.children));
        return;
      }
      walk(node.props?.children);
    }
  }
  walk(tree);
  return texts;
}

function findElements(tree, predicate) {
  const found = [];
  function walk(node) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (predicate(node)) found.push(node);
    walk(node.props?.children);
  }
  walk(tree);
  return found;
}

describe('Dashboard API & Model Parity', () => {
  it('calls exact backend dashboard & overview endpoints with signal support', async () => {
    const calls = [];
    const loader = loadTranspiledModule('src/api/dashboardApi.js', {
      mocks: {
        [path.resolve(APP_ROOT, 'src/api/apiClient.js')]: {
          async apiRequest(url, config) {
            calls.push({ url, config });
            return { success: true, kpis: {} };
          },
        },
      },
    });
    try {
      const { dashboardApi } = loader.exports;
      const controller = new AbortController();
      await dashboardApi.getSummary({ date: '2026-12-21' }, { signal: controller.signal });
      await dashboardApi.getOverviewSummary({ signal: controller.signal });

      assert.equal(calls.length, 2);
      assert.equal(calls[0].url, '/dashboard/summary');
      assert.deepEqual(calls[0].config.params, { date: '2026-12-21' });
      assert.equal(calls[0].config.signal, controller.signal);
      assert.equal(calls[1].url, '/overview/summary');
      assert.equal(calls[1].config.signal, controller.signal);
    } finally {
      loader.cleanup();
    }
  });

  it('formats paise, scopes roles, preserves zeros and guards against store mismatch', () => {
    const loader = loadTranspiledModule('src/utils/dashboardModel.js');
    try {
      const {
        formatInrFromPaise,
        getDashboardAccessScope,
        normalizeDashboardMetrics,
      } = loader.exports;

      assert.equal(formatInrFromPaise(0), '₹0.00');
      assert.equal(formatInrFromPaise(12345678), '₹1,23,456.78');
      assert.equal(formatInrFromPaise(-500), '−₹5.00');
      assert.equal(formatInrFromPaise(null), '—');
      assert.equal(formatInrFromPaise(12.5), '—');

      assert.deepEqual(getDashboardAccessScope({ role: 'admin' }), {
        mode: 'admin',
        canFetch: true,
        showCollections: true,
        showOutstanding: true,
        showOverdue: true,
      });
      assert.deepEqual(getDashboardAccessScope({ role: 'salesman' }), {
        mode: 'overview',
        canFetch: true,
        showCollections: true,
        showOutstanding: false,
        showOverdue: false,
      });
      assert.deepEqual(getDashboardAccessScope({ role: 'collections' }), {
        mode: 'overview',
        canFetch: true,
        showCollections: true,
        showOutstanding: false,
        showOverdue: false,
      });
      assert.equal(getDashboardAccessScope({ role: 'unknown' }).canFetch, false);

      const adminNorm = normalizeDashboardMetrics(
        {
          success: true,
          storeId: 'store-a',
          date: '2026-12-21',
          timezone: 'Asia/Kolkata',
          kpis: {
            salesPaise: 0,
            billsCount: 0,
            collectionsPaise: 50000,
            totalOutstandingPaise: 120050,
            openInvoicesCount: 1,
            overdueAmountPaise: 0,
            overdueCustomersCount: 0,
          },
        },
        { mode: 'admin', expectedStoreId: 'store-a' }
      );
      assert.equal(adminNorm.salesPaise, 0);
      assert.equal(adminNorm.billsCount, 0);
      assert.equal(adminNorm.collectionsPaise, 50000);
      assert.equal(adminNorm.outstandingPaise, 120050);
      assert.equal(adminNorm.unpaidInvoiceCount, 1);
      assert.equal(adminNorm.overduePaise, 0);
      assert.equal(adminNorm.overdueCustomerCount, 0);
      assert.equal(adminNorm.showOutstanding, true);

      assert.throws(
        () =>
          normalizeDashboardMetrics(
            { success: true, storeId: 'store-b', kpis: {} },
            { mode: 'admin', expectedStoreId: 'store-a' }
          ),
        (err) => err.isStaleStore === true
      );

      const salesNorm = normalizeDashboardMetrics(
        {
          success: true,
          storeId: 'store-a',
          todayDate: '2026-12-21',
          timezone: 'Asia/Kolkata',
          kpis: {
            todaySalesPaise: 90000,
            todayBillsCount: 3,
            todayCollectionsPaise: 40000,
            creditCustomersCount: 5,
          },
        },
        { mode: 'overview', expectedStoreId: 'store-a' }
      );
      assert.equal(salesNorm.salesPaise, 90000);
      assert.equal(salesNorm.billsCount, 3);
      assert.equal(salesNorm.collectionsPaise, 40000);
      assert.equal(salesNorm.outstandingPaise, null);
      assert.equal(salesNorm.showCollections, true);
      assert.equal(salesNorm.showOutstanding, false);
      assert.equal(salesNorm.showOverdue, false);
    } finally {
      loader.cleanup();
    }
  });
});

describe('DashboardMetrics Component', () => {
  function mountMetrics(props, dimensions = { width: 390, fontScale: 1 }) {
    const loader = loadTranspiledModule('src/components/dashboard/DashboardMetrics.jsx', {
      mocks: {
        'react-native': {
          StyleSheet: { create: (s) => s },
          Text: 'Text',
          View: 'View',
          useWindowDimensions: () => dimensions,
        },
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
      },
    });
    const mounter = createReactTreeMounter();
    const React = require('react');
    mounter.mount(React.createElement(loader.exports.default, props));
    return {
      tree: mounter.getTree(),
      cleanup: () => {
        mounter.unmount();
        loader.cleanup();
      },
    };
  }

  it('renders collections, outstanding and overdue with exact Indian INR formatting and counts', () => {
    const res = mountMetrics({
      collectionsPaise: 1250000,
      outstandingPaise: 4820050,
      unpaidInvoiceCount: 1,
      overduePaise: 910000,
      overdueCustomerCount: 2,
    });
    try {
      const texts = collectTexts(res.tree);
      assert.ok(texts.includes("Today's Collections"));
      assert.ok(texts.includes('₹12,500.00'));
      assert.ok(texts.includes('Total Outstanding'));
      assert.ok(texts.includes('₹48,200.50'));
      assert.ok(texts.includes('1 unpaid invoice'));
      assert.ok(texts.includes('Overdue Amount'));
      assert.ok(texts.includes('₹9,100.00'));
      assert.ok(texts.includes('2 customers'));
    } finally {
      res.cleanup();
    }
  });

  it('handles zero values, loading state, error state and responsive breakpoints (320dp/360dp/fontScale)', () => {
    const loadingRes = mountMetrics({ loading: true }, { width: 360, fontScale: 1 });
    try {
      const texts = collectTexts(loadingRes.tree);
      assert.equal(texts.filter((t) => t === '…').length, 3);
    } finally {
      loadingRes.cleanup();
    }

    const errRes = mountMetrics({ error: true }, { width: 360, fontScale: 1 });
    try {
      const texts = collectTexts(errRes.tree);
      assert.equal(texts.filter((t) => t === '—').length, 5);
    } finally {
      errRes.cleanup();
    }

    const row360 = mountMetrics(
      {
        collectionsPaise: 1000,
        outstandingPaise: 2000,
        unpaidInvoiceCount: 1,
        overduePaise: 3000,
        overdueCustomerCount: 1,
      },
      { width: 360, fontScale: 1 }
    );
    try {
      const sideBySide = findElements(
        row360.tree,
        (n) => Array.isArray(n.props?.style) && n.props.style.some((s) => s && s.flexDirection === 'row' && s.alignItems === 'stretch')
      );
      assert.equal(sideBySide.length, 1);
    } finally {
      row360.cleanup();
    }

    const narrowRes = mountMetrics(
      {
        collectionsPaise: 0,
        outstandingPaise: 4820050,
        unpaidInvoiceCount: 0,
        overduePaise: 0,
        overdueCustomerCount: 0,
      },
      { width: 320, fontScale: 1 }
    );
    try {
      const texts = collectTexts(narrowRes.tree);
      assert.equal(texts.filter((t) => t === '₹0.00').length, 2);
      assert.ok(texts.includes('₹48,200.50'));
      assert.ok(texts.includes('0 unpaid invoices'));
      assert.ok(texts.includes('0 customers'));
      const sideBySide = findElements(
        narrowRes.tree,
        (n) => Array.isArray(n.props?.style) && n.props.style.some((s) => s && s.flexDirection === 'row' && s.alignItems === 'stretch')
      );
      assert.equal(sideBySide.length, 0);
    } finally {
      narrowRes.cleanup();
    }

    const scaledRes = mountMetrics(
      {
        collectionsPaise: 100,
        outstandingPaise: 200,
        unpaidInvoiceCount: 1,
        overduePaise: 300,
        overdueCustomerCount: 1,
      },
      { width: 412, fontScale: 1.25 }
    );
    try {
      const sideBySide = findElements(
        scaledRes.tree,
        (n) => Array.isArray(n.props?.style) && n.props.style.some((s) => s && s.flexDirection === 'row' && s.alignItems === 'stretch')
      );
      assert.equal(sideBySide.length, 0);
    } finally {
      scaledRes.cleanup();
    }
  });
});

describe('App -> DashboardScreen -> DashboardMetrics Lifecycle & Data Parity', () => {
  it('fetches once per mount, supports pull-to-refresh, isolates stores and respects salesman permissions', async () => {
    const React = require('react');
    const summaryCalls = [];
    const overviewCalls = [];
    let pendingResolvers = [];

    let authState = {
      loading: false,
      isAuthenticated: true,
      isBiometricLocked: false,
      user: { name: 'Suresh', role: 'admin', permissions: [] },
      role: 'admin',
      selectedStore: { id: 'store-1', name: 'RetailA2Z Main Store' },
      stores: [
        { id: 'store-1', name: 'RetailA2Z Main Store' },
        { id: 'store-2', name: 'Branch Two' },
      ],
      recordActivity: () => {},
    };

    const Stub = (name) => () => React.createElement(name, {});

    const loader = loadTranspiledModule('App.js', {
      mocks: {
        'react-native': {
          ActivityIndicator: 'ActivityIndicator',
          Image: 'Image',
          Pressable: 'Pressable',
          ScrollView: 'ScrollView',
          StyleSheet: { create: (s) => s },
          Text: 'Text',
          View: 'View',
          useWindowDimensions: () => ({ width: 390, fontScale: 1 }),
        },
        'expo-status-bar': { StatusBar: Stub('StatusBar') },
        'react-native-safe-area-context': {
          SafeAreaProvider: ({ children }) => children,
        },
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
        [path.resolve(APP_ROOT, 'src/context/AuthContext.jsx')]: {
          AuthProvider: ({ children }) => children,
        },
        [path.resolve(APP_ROOT, 'src/hooks/useAuth.js')]: {
          useAuth: () => authState,
        },
        [path.resolve(APP_ROOT, 'src/hooks/useLeaveGuard.js')]: {
          useLeaveGuard: () => ({
            registerLeaveGuard: () => () => {},
            requestLeave: (fn) => fn?.(),
          }),
        },
        [path.resolve(APP_ROOT, 'src/components/ActivityTracker.jsx')]: {
          __esModule: true,
          default: ({ children }) => children,
        },
        [path.resolve(APP_ROOT, 'src/components/BiometricLockScreen.jsx')]: {
          __esModule: true,
          default: Stub('BiometricLockScreen'),
        },
        [path.resolve(APP_ROOT, 'src/components/AppShell.jsx')]: {
          __esModule: true,
          default: ({ refreshConfig, children }) =>
            React.createElement('AppShellMock', { refreshConfig }, children),
        },
        [path.resolve(APP_ROOT, 'src/api/approvalsApi.js')]: {
          approvalsApi: {
            async getPendingCounts() {
              return { pendingTotal: 2 };
            },
          },
        },
        [path.resolve(APP_ROOT, 'src/api/dashboardApi.js')]: {
          dashboardApi: {
            getSummary(params = {}, options = {}) {
              summaryCalls.push({ storeId: authState.selectedStore?.id, params, signal: options.signal });
              if (authState.selectedStore?.id === 'store-1' && summaryCalls.length === 2) {
                // Pull-to-refresh response for store-1
                return Promise.resolve({
                  success: true,
                  storeId: 'store-1',
                  date: '2026-12-21',
                  timezone: 'Asia/Kolkata',
                  kpis: {
                    salesPaise: 3000000,
                    billsCount: 40,
                    collectionsPaise: 1500000,
                    totalOutstandingPaise: 4500000,
                    openInvoicesCount: 3,
                    overdueAmountPaise: 800000,
                    overdueCustomersCount: 1,
                  },
                });
              }
              if (authState.selectedStore?.id === 'store-2') {
                return new Promise((resolve) => {
                  pendingResolvers.push({ storeId: 'store-2', resolve });
                });
              }
              return Promise.resolve({
                success: true,
                storeId: 'store-1',
                date: '2026-12-21',
                timezone: 'Asia/Kolkata',
                kpis: {
                  salesPaise: 2485000,
                  billsCount: 32,
                  collectionsPaise: 1250000,
                  totalOutstandingPaise: 4820050,
                  openInvoicesCount: 4,
                  overdueAmountPaise: 910000,
                  overdueCustomersCount: 2,
                },
              });
            },
            getOverviewSummary() {
              overviewCalls.push({ storeId: authState.selectedStore?.id });
              return Promise.resolve({
                success: true,
                storeId: authState.selectedStore?.id,
                todayDate: '2026-12-21',
                timezone: 'Asia/Kolkata',
                kpis: {
                  todaySalesPaise: 750000,
                  todayBillsCount: 9,
                  todayCollectionsPaise: 250000,
                  creditCustomersCount: 3,
                },
              });
            },
          },
        },
        [path.resolve(APP_ROOT, 'src/screens/LoginScreen.jsx')]: { __esModule: true, default: Stub('LoginScreen') },
        [path.resolve(APP_ROOT, 'src/screens/StoreSelectScreen.jsx')]: { __esModule: true, default: Stub('StoreSelectScreen') },
        [path.resolve(APP_ROOT, 'src/screens/BillingScreen.jsx')]: { __esModule: true, default: Stub('BillingScreen') },
        [path.resolve(APP_ROOT, 'src/screens/SalesScreen.jsx')]: { __esModule: true, default: Stub('SalesScreen') },
        [path.resolve(APP_ROOT, 'src/screens/ReportsScreen.jsx')]: { __esModule: true, default: Stub('ReportsScreen') },
        [path.resolve(APP_ROOT, 'src/screens/CollectionsScreen.jsx')]: { __esModule: true, default: Stub('CollectionsScreen') },
        [path.resolve(APP_ROOT, 'src/screens/ApprovalsScreen.jsx')]: { __esModule: true, default: Stub('ApprovalsScreen') },
        [path.resolve(APP_ROOT, 'src/screens/SettingsScreen.jsx')]: { __esModule: true, default: Stub('SettingsScreen') },
        [path.resolve(APP_ROOT, 'src/screens/ProfileScreen.jsx')]: { __esModule: true, default: Stub('ProfileScreen') },
        [path.resolve(APP_ROOT, 'src/screens/ModulePlaceholderScreen.jsx')]: {
          __esModule: true,
          default: Stub('ModulePlaceholderScreen'),
        },
        [path.resolve(APP_ROOT, 'src/components/billing/BillStickyBar.jsx')]: {
          __esModule: true,
          default: Stub('BillStickyBar'),
        },
        [path.resolve(APP_ROOT, 'src/components/settings/SettingsUi.jsx')]: {
          SaveStickyBar: Stub('SaveStickyBar'),
        },
        [path.resolve(APP_ROOT, 'src/components/approvals/ApprovalsUi.jsx')]: {
          ApprovalsStickyBar: Stub('ApprovalsStickyBar'),
        },
        [path.resolve(APP_ROOT, 'src/components/collections/CollectionsUi.jsx')]: {
          CollectionsStickyBar: Stub('CollectionsStickyBar'),
        },
      },
    });

    const mounter = createReactTreeMounter();
    try {
      const App = loader.exports.default;
      mounter.mount(React.createElement(App));
      await mounter.settle();

      // Single fetch on mount, no infinite loop
      assert.equal(summaryCalls.length, 1);
      assert.equal(overviewCalls.length, 0);

      let texts = collectTexts(mounter.getTree());
      assert.ok(!texts.includes('Stock alert'));
      assert.ok(!texts.includes('Default GST'));
      assert.ok(texts.includes('₹24,850.00'));
      assert.ok(texts.includes('32 bills today'));
      assert.ok(texts.includes("Today's Collections"));
      assert.ok(texts.includes('₹12,500.00'));
      assert.ok(texts.includes('Total Outstanding'));
      assert.ok(texts.includes('₹48,200.50'));
      assert.ok(texts.includes('4 unpaid invoices'));
      assert.ok(texts.includes('Overdue Amount'));
      assert.ok(texts.includes('₹9,100.00'));
      assert.ok(texts.includes('2 customers'));
      assert.ok(!texts.includes('Credit & Collections'));

      // Unchanged rerender must trigger zero additional API calls
      mounter.update(React.createElement(App));
      await mounter.settle();
      assert.equal(summaryCalls.length, 1);

      // Pull-to-refresh triggers a single refresh and updates values
      const shell = findElements(mounter.getTree(), (n) => n.type === 'AppShellMock')[0];
      assert.equal(typeof shell.props.refreshConfig?.onRefresh, 'function');
      shell.props.refreshConfig.onRefresh();
      await mounter.settle();

      assert.equal(summaryCalls.length, 2);
      texts = collectTexts(mounter.getTree());
      assert.ok(texts.includes('₹30,000.00'));
      assert.ok(texts.includes('40 bills today'));
      assert.ok(texts.includes('1 customer'));

      // Switching stores clears old store values while loading and commits new store only
      authState = {
        ...authState,
        selectedStore: { id: 'store-2', name: 'Branch Two' },
      };
      mounter.update(React.createElement(App));
      let duringSwitchTexts = collectTexts(mounter.getTree());
      assert.ok(!duringSwitchTexts.includes('₹30,000.00'));
      assert.ok(duringSwitchTexts.includes('…'));

      assert.equal(pendingResolvers.length, 1);
      pendingResolvers[0].resolve({
        success: true,
        storeId: 'store-2',
        date: '2026-12-21',
        timezone: 'Asia/Kolkata',
        kpis: {
          salesPaise: 510000,
          billsCount: 1,
          collectionsPaise: 210000,
          totalOutstandingPaise: 90000,
          openInvoicesCount: 1,
          overdueAmountPaise: 0,
          overdueCustomersCount: 0,
        },
      });
      await mounter.settle();
      texts = collectTexts(mounter.getTree());
      assert.ok(texts.includes('₹5,100.00'));
      assert.ok(texts.includes('1 bill today'));
      assert.ok(texts.includes('₹2,100.00'));
      assert.ok(texts.includes('0 customers'));

      // Non-admin user hits /overview/summary only and hides unauthorized Total Outstanding / Overdue
      authState = {
        ...authState,
        user: { name: 'Raju', role: 'salesman', permissions: ['billing'] },
        role: 'salesman',
      };
      mounter.update(React.createElement(App));
      await mounter.settle();
      assert.equal(summaryCalls.length, 3);
      assert.equal(overviewCalls.length, 1);
      texts = collectTexts(mounter.getTree());
      assert.ok(texts.includes('₹7,500.00'));
      assert.ok(texts.includes('9 bills today'));
      assert.ok(texts.includes("Today's Collections"));
      assert.ok(texts.includes('₹2,500.00'));
      assert.ok(!texts.includes('Total Outstanding'));
      assert.ok(!texts.includes('Overdue Amount'));
    } finally {
      mounter.unmount();
      loader.cleanup();
    }
  });
});
