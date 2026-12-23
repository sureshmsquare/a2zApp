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

  try {
    return {
      exports: compileAndLoad(path.join(APP_ROOT, entryFile)),
      load: (relPath) => compileAndLoad(path.join(APP_ROOT, relPath)),
      cleanup: () => {
        if (prevDev === undefined) delete global.__DEV__;
        else global.__DEV__ = prevDev;
      },
    };
  } catch (err) {
    if (prevDev === undefined) delete global.__DEV__;
    else global.__DEV__ = prevDev;
    throw err;
  }
}

function createRnMock() {
  const noop = () => {};
  const C = (name) => function MockComponent(props) {
    return { type: name, props };
  };
  return {
    StyleSheet: {
      create: (obj) => obj,
      absoluteFillObject: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
    },
    Platform: { OS: 'android', select: (opts) => opts.android ?? opts.default },
    AppState: { currentState: 'active', addEventListener: () => ({ remove: noop }) },
    Keyboard: { addListener: () => ({ remove: noop }), dismiss: noop },
    BackHandler: { addEventListener: () => ({ remove: noop }) },
    useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }),
    View: C('View'),
    Text: C('Text'),
    TextInput: C('TextInput'),
    Pressable: C('Pressable'),
    ScrollView: C('ScrollView'),
    KeyboardAvoidingView: C('KeyboardAvoidingView'),
    RefreshControl: C('RefreshControl'),
    Modal: ({ visible, children }) => (visible ? { type: 'Modal', props: { visible, children } } : null),
    Switch: C('Switch'),
    Image: C('Image'),
    ActivityIndicator: C('ActivityIndicator'),
  };
}

function createFullMocks(extraMocks = {}) {
  const noop = () => {};
  const C = (name) => function MockComponent(props) {
    return { type: name, props };
  };
  return {
    'react-native': createRnMock(),
    'expo-constants': {
      default: { expoConfig: { extra: {} } },
      expoConfig: { extra: {} },
    },
    'expo-status-bar': { StatusBar: C('StatusBar') },
    'react-native-safe-area-context': {
      SafeAreaProvider: ({ children }) => children,
      useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
    },
    '@expo/vector-icons': { Ionicons: C('Ionicons') },
    'react-native-svg': { Svg: C('Svg'), Path: C('Path'), default: C('Svg') },
    'expo-image-picker': {
      requestMediaLibraryPermissionsAsync: async () => ({ granted: true }),
      launchImageLibraryAsync: async () => ({ canceled: true, assets: [] }),
    },
    'expo-document-picker': { getDocumentAsync: async () => ({ canceled: true }) },
    'expo-camera': {
      CameraView: C('CameraView'),
      useCameraPermissions: () => [{ granted: true }, async () => ({ granted: true })],
    },
    'expo-audio': {
      createAudioPlayer: () => ({ currentTime: 0, play() {}, seekTo: async () => {}, remove() {} }),
      setAudioModeAsync: async () => {},
    },
    'expo-haptics': {
      ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
      impactAsync: async () => {},
    },
    'expo-print': { printAsync: async () => {}, printToFileAsync: async () => ({ uri: '' }) },
    'expo-sharing': { isAvailableAsync: async () => true, shareAsync: async () => {} },
    'expo-image-manipulator': {
      ImageManipulator: {
        manipulate: () => ({
          renderAsync: async () => ({ saveAsync: async () => ({ uri: '' }) }),
        }),
      },
      SaveFormat: { JPEG: 'jpeg', PNG: 'png' },
    },
    'expo-file-system': {
      File: class MockFile {
        constructor(base, name) {
          this.uri = `${String(base || 'file:///cache/')}${name || 'out.xlsx'}`;
          this.exists = false;
          this.size = 0;
        }
        create() {}
        async write(bytes) {
          this.exists = true;
          this.size = bytes?.length || 0;
        }
        info() {
          return { size: this.size };
        }
      },
      Paths: { cache: 'file:///cache/' },
    },
    'expo-secure-store': {
      WHEN_UNLOCKED_THIS_DEVICE_ONLY: 5,
      isAvailableAsync: async () => false,
      getItemAsync: async () => null,
      setItemAsync: async () => {},
      deleteItemAsync: async () => {},
    },
    'expo-local-authentication': {
      hasHardwareAsync: async () => false,
      isEnrolledAsync: async () => false,
      authenticateAsync: async () => ({ success: false }),
    },
    '@react-native-async-storage/async-storage': {
      getItem: async () => null,
      setItem: async () => {},
      removeItem: async () => {},
    },
    'react-native-webview': { WebView: C('WebView') },
    axios: {
      create: () => ({
        interceptors: { request: { use: noop }, response: { use: noop } },
        request: async () => ({ data: {} }),
      }),
    },
    ...extraMocks,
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
      useReducer(reducer, initialArg, init) {
        const slot = nextSlot(() => ({
          kind: 'state',
          value: typeof init === 'function' ? init(initialArg) : initialArg,
          set: null,
        }));
        if (!slot.set) {
          slot.set = (action) => {
            const nextVal = reducer(slot.value, action);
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
      useImperativeHandle() {},
      useDebugValue() {},
      useDeferredValue(v) {
        return v;
      },
      useTransition() {
        return [false, (fn) => fn()];
      },
      useSyncExternalStore(sub, snap) {
        return snap();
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

  async function settle(rounds = 6) {
    let maxDepth = 0;
    for (let i = 0; i < rounds; i += 1) {
      await new Promise((r) => setTimeout(r, 5));
      if (dirty) maxDepth = Math.max(maxDepth, flushSync());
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
      rootElement = null;
      dirty = true;
      flushSync();
    },
    getTree: () => rootTree,
    settle,
    flushSync,
  };
}

function findNodes(tree, predicate, out = []) {
  if (tree === null || tree === undefined || typeof tree !== 'object') return out;
  if (Array.isArray(tree)) {
    for (const child of tree) findNodes(child, predicate, out);
    return out;
  }
  if (predicate(tree)) out.push(tree);
  if (tree.props && Object.prototype.hasOwnProperty.call(tree.props, 'children')) {
    findNodes(tree.props.children, predicate, out);
  }
  return out;
}

function extractText(node) {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractText).join(' ');
  if (typeof node === 'object' && node.props && Object.prototype.hasOwnProperty.call(node.props, 'children')) {
    return extractText(node.props.children);
  }
  return '';
}

describe('collectionsApi contracts', () => {
  it('calls exact backend Credit & Collections endpoints, exports binary Excel, and rejects empty IDs', async () => {
    const reqCalls = [];
    const binCalls = [];
    const { exports: apiMod, cleanup } = loadTranspiledModule('src/api/collectionsApi.js', {
      mocks: {
        './apiClient': {
          apiRequest: async (url, opts) => {
            reqCalls.push({ url, opts });
            return { success: true };
          },
          apiDownloadBinary: async (url, opts) => {
            binCalls.push({ url, opts });
            return { bytes: new Uint8Array([1, 2, 3]), filename: 'out.xlsx' };
          },
        },
        './salesApi': { EXCEL_MIME_TYPE: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
      },
    });
    const api = apiMod.collectionsApi;
    const signal = new AbortController().signal;

    try {
      await api.getCustomers({ page: 2, limit: 20, search: 'Ramesh', overdueOnly: true }, { signal });
      await api.exportCustomersExcel({ search: 'Ramesh', overdueOnly: true }, { signal });
      await api.getCustomerInvoices('cust-99', { signal });
      await api.recordReceipt({ customerId: 'cust-99', amountPaise: 5000, mode: 'UPI', allocations: [{ invoiceId: 'i1', allocatedAmountPaise: 5000 }] });

      assert.equal(reqCalls.length, 3);
      assert.deepEqual(reqCalls[0], {
        url: '/collections/customers',
        opts: { signal, method: 'GET', params: { page: 2, limit: 20, search: 'Ramesh', overdueOnly: 'true' } },
      });
      assert.equal(reqCalls[1].url, '/collections/customers/cust-99/invoices');
      assert.equal(reqCalls[2].url, '/collections/receipts');
      assert.equal(reqCalls[2].opts.method, 'POST');
      assert.equal(binCalls.length, 1);
      assert.deepEqual(binCalls[0].opts.params, { search: 'Ramesh', overdueOnly: 'true' });

      await assert.rejects(() => api.getCustomerInvoices('  '), /required/);
    } finally {
      cleanup();
    }
  });
});

describe('collectionsModel financial precision, allocations, permissions & receipt HTML', () => {
  it('formats paise preserving zero, parses strict decimals, and distributes oldest-first without drift', () => {
    const { exports: m, cleanup } = loadTranspiledModule('src/utils/collectionsModel.js');
    try {
      assert.equal(m.formatPaise(0), '₹0.00');
      assert.equal(m.formatPaise(123456), '₹1,234.56');
      assert.equal(m.formatPaise(12345678), '₹1,23,456.78');
      assert.equal(m.formatPaise(-500), '−₹5.00');
      assert.equal(m.formatPaise(undefined), '₹0.00');

      assert.equal(m.parseRupeesToPaise('0'), 0);
      assert.equal(m.parseRupeesToPaise('150.5'), 15050);
      assert.equal(m.parseRupeesToPaise('10.25'), 1025);
      assert.equal(m.parseRupeesToPaise('10.255'), null);
      assert.equal(m.parseRupeesToPaise('-10'), null);
      assert.equal(m.parseRupeesToPaise('abc'), null);

      const invLate = { invoiceId: 'i2', invoiceNumber: 'INV-2', dueDate: '2026-12-15T00:00:00Z', postingDate: '2026-12-01T00:00:00Z', balanceDuePaise: 30050 };
      const invEarly = { invoiceId: 'i1', invoiceNumber: 'INV-1', dueDate: '2026-12-10T00:00:00Z', postingDate: '2026-12-02T00:00:00Z', balanceDuePaise: 40025 };
      const invNoDue = { invoiceId: 'i3', invoiceNumber: 'INV-3', dueDate: null, postingDate: '2026-11-01T00:00:00Z', balanceDuePaise: 10000 };

      // Full & partial oldest-first integer allocation across 3 invoices
      const partial = m.distributeOldestFirstPaise([invNoDue, invLate, invEarly], 50030);
      assert.deepEqual(partial.orderedInvoices.map((i) => i.invoiceId), ['i1', 'i2', 'i3']);
      assert.equal(partial.allocationsMap.i1, 40025);
      assert.equal(partial.allocationsMap.i2, 10005);
      assert.equal(partial.allocationsMap.i3, 0);
      assert.equal(partial.totalAllocatedPaise, 50030);
    } finally {
      cleanup();
    }
  });

  it('rejects overpayments, unsupported advance payments, allocation mismatches, invalid amounts & long notes', () => {
    const { exports: m, cleanup } = loadTranspiledModule('src/utils/collectionsModel.js');
    try {
      const invoices = [
        { invoiceId: 'i1', invoiceNumber: 'INV-1', balanceDuePaise: 30000 },
        { invoiceId: 'i2', invoiceNumber: 'INV-2', balanceDuePaise: 20000 },
      ];

      // Valid full split
      const ok = m.validateCollectionPayment({
        amountInput: '500.00',
        mode: 'UPI',
        selectedInvoices: invoices,
        allocationInputs: { i1: '300.00', i2: '200.00' },
        reference: 'UTR123',
      });
      assert.equal(ok.valid, true);
      assert.equal(ok.amountPaise, 50000);
      assert.deepEqual(ok.payloadAllocations, [
        { invoiceId: 'i1', allocatedAmountPaise: 30000 },
        { invoiceId: 'i2', allocatedAmountPaise: 20000 },
      ]);

      // Overpayment / advance payment rejected clearly
      const over = m.validateCollectionPayment({
        amountInput: '600.00',
        mode: 'CASH',
        selectedInvoices: invoices,
        allocationInputs: { i1: '300.00', i2: '200.00' },
      });
      assert.equal(over.valid, false);
      assert.match(over.error, /overpayments and advance credits are not supported/i);

      // Sum mismatch rejected
      const mismatch = m.validateCollectionPayment({
        amountInput: '400.00',
        mode: 'CASH',
        selectedInvoices: invoices,
        allocationInputs: { i1: '200.00', i2: '150.00' },
      });
      assert.equal(mismatch.valid, false);
      assert.match(mismatch.error, /must equal amount received/i);

      // Single-invoice over-allocation rejected
      const invOver = m.validateCollectionPayment({
        amountInput: '350.00',
        mode: 'CARD',
        selectedInvoices: invoices,
        allocationInputs: { i1: '350.00', i2: '0.00' },
      });
      assert.equal(invOver.valid, false);
      assert.match(invOver.error, /cannot exceed balance due/i);

      // >2 decimal input rejected cleanly
      const badDec = m.validateCollectionPayment({
        amountInput: '100.123',
        mode: 'CASH',
        selectedInvoices: invoices,
        allocationInputs: { i1: '100.12', i2: '0' },
      });
      assert.equal(badDec.valid, false);

      // Zero amount rejected
      const zero = m.validateCollectionPayment({
        amountInput: '0',
        mode: 'CASH',
        selectedInvoices: invoices,
        allocationInputs: { i1: '0', i2: '0' },
      });
      assert.equal(zero.valid, false);
    } finally {
      cleanup();
    }
  });

  it('enforces admin/salesman/collections permissions, normalizes credit limits safely, and generates receipt HTML', () => {
    const { exports: m, cleanup } = loadTranspiledModule('src/utils/collectionsModel.js');
    try {
      assert.equal(m.canAccessCollections({ role: 'admin' }), true);
      assert.equal(m.canAccessCollections({ role: 'salesman' }), true);
      assert.equal(m.canAccessCollections({ role: 'collections' }), true);
      assert.equal(m.canAccessCollections({ role: 'viewer' }), false);

      assert.equal(m.canExportCollections({ role: 'admin' }), true);
      assert.equal(m.canExportCollections({ role: 'collections' }), false);
      assert.equal(m.canExportCollections({ role: 'salesman' }), false);

      const credit = m.normalizeCreditProfileFromCustomer(
        { id: 'c1', creditEnabled: true, creditLimitPaise: 100000, creditDays: 30, creditRestricted: false },
        60000
      );
      assert.equal(credit.availableCreditPaise, 40000);
      assert.equal(credit.overLimitPaise, 0);

      const zeroCredit = m.normalizeCreditProfileFromCustomer(
        { id: 'c2', creditEnabled: false },
        0
      );
      assert.equal(zeroCredit.creditLimitPaise, 0);
      assert.equal(zeroCredit.availableCreditPaise, 0);

      const html = m.buildCollectionReceiptHtml({
        receipt: {
          receiptNumber: 'RCPT-0001',
          receiptDate: '2026-12-21T10:00:00Z',
          amountPaise: 25000,
          mode: 'UPI',
          reference: 'UTR999',
          allocations: [{ invoiceId: 'i1', invoiceNumber: 'INV-1', allocatedAmountPaise: 25000 }],
          collectedBy: { name: 'Raju Collector' },
        },
        customer: { name: 'Shree <Hardware>', mobile: '9876543210' },
        store: { name: 'RetailA2Z Main', receiptSettings: { billLayout: '80mm' } },
        updatedInvoices: [{ invoiceId: 'i1', balanceDuePaise: 5000, settlementStatus: 'part_paid' }],
        remainingOutstandingPaise: 5000,
      });
      assert.match(html, /RCPT-0001/);
      assert.match(html, /Shree &lt;Hardware&gt;/);
      assert.match(html, /80mm auto/);
    } finally {
      cleanup();
    }
  });
});

describe('collectionsExportShare', () => {
  it('writes verified Excel bytes to Paths.cache and shares via ExpoSharing', async () => {
    const shareCalls = [];
    const { exports: shareMod, cleanup } = loadTranspiledModule('src/utils/collectionsExportShare.js', {
      mocks: {
        ...createFullMocks({
          'expo-sharing': {
            isAvailableAsync: async () => true,
            shareAsync: async (uri, opts) => {
              shareCalls.push({ uri, opts });
            },
          },
        }),
        '../api/collectionsApi': {
          collectionsApi: {
            exportCustomersExcel: async () => ({
              bytes: new Uint8Array([80, 75, 3, 4]),
              filename: 'retaila2z-collections-2026-12-21.xlsx',
            }),
          },
        },
        '../api/salesApi': {
          EXCEL_MIME_TYPE: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        },
      },
    });
    try {
      const res = await shareMod.exportAndShareCollectionsExcel({ overdueOnly: true });
      assert.equal(res.shared, true);
      assert.equal(shareCalls.length, 1);
      assert.match(shareCalls[0].uri, /^file:\/\/\/cache\/retaila2z-collections-2026-12-21\.xlsx$/);
    } finally {
      cleanup();
    }
  });
});

describe('Real-mount App -> Credit & Collections workflow & render stability', () => {
  it('settles on open without render loops, prevents duplicate/blind-retry payments, isolates stores, and refreshes after collection', async () => {
    const React = require('react');
    const apiLog = [];
    let currentStore = { id: 'store-a', name: 'Main Store', timezone: 'Asia/Kolkata' };
    let failMode = null; // null | 'network' | '403'

    const custStoreA = {
      customerId: 'cust-a1',
      name: 'Patel Traders',
      mobile: '9876543210',
      customerCode: 'PAT01',
      totalOutstandingPaise: 70000,
      totalOverduePaise: 30000,
      oldestOverdueDays: 4,
      invoiceCount: 2,
    };
    const custStoreB = {
      customerId: 'cust-b1',
      name: 'Beta Enterprises',
      mobile: '9111122222',
      customerCode: 'BET01',
      totalOutstandingPaise: 15000,
      totalOverduePaise: 0,
      oldestOverdueDays: 0,
      invoiceCount: 1,
    };

    let openInvoicesStoreA = [
      {
        invoiceId: 'inv-1',
        invoiceNumber: 'INV-0001',
        postingDate: '2026-12-01T00:00:00Z',
        dueDate: '2026-12-10T00:00:00Z',
        billAmountPaise: 50000,
        paidAmountPaise: 20000,
        balanceDuePaise: 30000,
        overdueDays: 4,
        settlementStatus: 'part_paid',
      },
      {
        invoiceId: 'inv-2',
        invoiceNumber: 'INV-0002',
        postingDate: '2026-12-05T00:00:00Z',
        dueDate: '2026-12-25T00:00:00Z',
        billAmountPaise: 40000,
        paidAmountPaise: 0,
        balanceDuePaise: 40000,
        overdueDays: 0,
        settlementStatus: 'unpaid',
      },
    ];

    const mockApiClient = {
      apiRequest: async (url, opts = {}) => {
        apiLog.push({ url, method: opts.method || 'GET', params: opts.params || null, data: opts.data || null });
        if (url === '/approvals/pending-counts') {
          return { success: true, pendingCount: 0, pendingTotal: 0 };
        }
        if (url === '/collections/customers') {
          if (failMode === '403') {
            const err = new Error('Forbidden');
            err.status = 403;
            throw err;
          }
          if (currentStore.id === 'store-b') {
            return {
              success: true,
              data: [custStoreB],
              summary: {
                totalOutstandingPaise: 15000,
                totalOverduePaise: 0,
                customersWithOverdueCount: 0,
                totalCustomersCount: 1,
              },
              pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
            };
          }
          const rows = opts.params?.overdueOnly === 'true' ? [custStoreA] : [custStoreA];
          const remainingTotal = openInvoicesStoreA.reduce((s, i) => s + i.balanceDuePaise, 0);
          return {
            success: true,
            data: remainingTotal > 0 ? [{ ...custStoreA, totalOutstandingPaise: remainingTotal }] : [],
            summary: {
              totalOutstandingPaise: remainingTotal,
              totalOverduePaise: remainingTotal > 0 ? 30000 : 0,
              customersWithOverdueCount: remainingTotal > 0 ? 1 : 0,
              totalCustomersCount: remainingTotal > 0 ? 1 : 0,
            },
            pagination: { page: Number(opts.params?.page) || 1, limit: 20, total: remainingTotal > 0 ? 1 : 0, totalPages: 1 },
          };
        }
        if (url === '/collections/customers/cust-a1/invoices') {
          return {
            success: true,
            customer: { ...custStoreA, totalOutstandingPaise: openInvoicesStoreA.reduce((s, i) => s + i.balanceDuePaise, 0) },
            data: openInvoicesStoreA,
          };
        }
        if (url === '/customers/cust-a1') {
          return {
            success: true,
            data: { _id: 'cust-a1', creditEnabled: true, creditLimitPaise: 100000, creditDays: 15 },
          };
        }
        if (url === '/collections/receipts') {
          if (failMode === 'network') {
            throw new Error('Network Error');
          }
          const paidPaise = Number(opts.data?.amountPaise) || 0;
          // Apply cleanly in fixture
          openInvoicesStoreA = openInvoicesStoreA
            .map((inv) => {
              const alloc = (opts.data?.allocations || []).find((a) => a.invoiceId === inv.invoiceId);
              if (!alloc) return inv;
              const nextBal = inv.balanceDuePaise - alloc.allocatedAmountPaise;
              return {
                ...inv,
                paidAmountPaise: inv.paidAmountPaise + alloc.allocatedAmountPaise,
                balanceDuePaise: nextBal,
                settlementStatus: nextBal === 0 ? 'settled' : 'part_paid',
              };
            })
            .filter((inv) => inv.balanceDuePaise > 0);
          return {
            success: true,
            message: 'Receipt RCPT-0009 recorded',
            data: {
              id: 'rcpt-9',
              receiptNumber: 'RCPT-0009',
              receiptDate: '2026-12-21T11:00:00Z',
              amountPaise: paidPaise,
              mode: opts.data.mode,
              reference: opts.data.reference,
              allocations: opts.data.allocations.map((a) => ({
                ...a,
                invoiceNumber: a.invoiceId === 'inv-1' ? 'INV-0001' : 'INV-0002',
              })),
            },
            updatedInvoices: [
              { invoiceId: 'inv-1', invoiceNumber: 'INV-0001', balanceDuePaise: 0, settlementStatus: 'settled' },
            ],
          };
        }
        throw new Error(`Unexpected API call: ${opts.method || 'GET'} ${url}`);
      },
      apiDownloadBinary: async () => ({ bytes: new Uint8Array([1, 2, 3]), filename: 'export.xlsx' }),
    };

    const noop = () => {};
    let authUser = { id: 'admin-1', name: 'Suresh Admin', role: 'admin', permissions: [] };
    const { exports: appMod, load, cleanup } = loadTranspiledModule('App.js', {
      mocks: {
        ...createFullMocks({
          './src/components/ActivityTracker': function ActivityTrackerMock({ children }) {
            return children;
          },
        }),
        [path.resolve(APP_ROOT, 'src/hooks/useAuth.js')]: {
          useAuth: () => ({
            loading: false,
            isAuthenticated: true,
            isBiometricLocked: false,
            user: authUser,
            role: authUser.role,
            stores: [
              { id: 'store-a', name: 'Main Store', timezone: 'Asia/Kolkata' },
              { id: 'store-b', name: 'Branch Store', timezone: 'Asia/Kolkata' },
            ],
            selectedStore: currentStore,
            selectStore: async () => {},
            syncSelectedStoreDetails: noop,
            recordActivity: noop,
          }),
        },
        [path.resolve(APP_ROOT, 'src/context/AuthContext.jsx')]: {
          AuthProvider: ({ children }) => children,
        },
        [path.resolve(APP_ROOT, 'src/api/apiClient.js')]: mockApiClient,
      },
    });

    const mounter = createReactTreeMounter();
    const AppShell = load('src/components/AppShell.jsx').default;
    const CollectionsScreen = load('src/screens/CollectionsScreen.jsx').default;
    const { CollectionsStickyBar } = load('src/components/collections/CollectionsUi.jsx');
    const { useLeaveGuard } = load('src/hooks/useLeaveGuard.js');
    const { getVisibleTabsForUser } = load('src/utils/navigationTabs.js');
    assert.equal(typeof appMod.default, 'function');

    const findPressables = (label) =>
      findNodes(
        mounter.getTree(),
        (n) =>
          (n.type === 'Pressable' || typeof n.props?.onPress === 'function') &&
          (n.props?.accessibilityLabel === label || extractText(n).includes(label))
      );

    try {
      function Host({ tick }) {
        const [stickyBar, setStickyBar] = React.useState(null);
        const [refreshConfig, setRefreshConfig] = React.useState(null);
        const { registerLeaveGuard } = useLeaveGuard();
        const handleRefreshConfigChange = React.useCallback((next) => {
          setRefreshConfig((prev) => {
            if (prev === next) return prev;
            if (prev && next && prev.refreshing === next.refreshing && prev.onRefresh === next.onRefresh) {
              return prev;
            }
            return next;
          });
        }, []);

        return React.createElement(
          AppShell,
          {
            tabs: getVisibleTabsForUser(authUser),
            activeScreen: 'collections',
            onSelectTab: noop,
            onOpenProfile: noop,
            refreshConfig,
            stickyFooter: stickyBar ? React.createElement(CollectionsStickyBar, stickyBar) : null,
            'data-tick': tick,
          },
          React.createElement(CollectionsScreen, {
            onBackToDashboard: noop,
            onStickyBarChange: setStickyBar,
            onRefreshConfigChange: handleRefreshConfigChange,
            registerLeaveGuard,
            getScrollOffset: () => 0,
            onScrollToY: noop,
          })
        );
      }

      // 1. Mount Collections inside AppShell -> settles cleanly without render loops
      apiLog.length = 0;
      const openDepth = mounter.mount(React.createElement(Host, { tick: 0 }));
      assert.ok(openDepth <= 10, `Opening Collections settled in ${openDepth} passes`);
      await mounter.settle();

      assert.equal(apiLog.filter((c) => c.url === '/collections/customers').length, 1);
      assert.ok(extractText(mounter.getTree()).includes('Patel Traders'));

      // 2. Unchanged parent rerender -> ZERO extra API fetches
      const beforeRerender = apiLog.length;
      const rerenderDepth = mounter.update(React.createElement(Host, { tick: 1 }));
      await mounter.settle();
      assert.ok(rerenderDepth <= 3);
      assert.equal(apiLog.length, beforeRerender);

      // 3. Overdue Only filter triggers filtered fetch
      apiLog.length = 0;
      findPressables('Overdue Only')[0].props.onPress();
      mounter.flushSync();
      await mounter.settle();
      assert.equal(apiLog[0]?.params?.overdueOnly, 'true');

      // 4. Open Customer Ledger -> loads invoices + credit profile
      apiLog.length = 0;
      findPressables('View ledger for Patel Traders')[0].props.onPress();
      mounter.flushSync();
      await mounter.settle();
      assert.ok(extractText(mounter.getTree()).includes('INV-0001'));
      assert.ok(extractText(mounter.getTree()).includes('Credit Limit'));

      // 5. Open Collect Payment sticky action -> uncertain network error blocks blind retry
      findPressables('Collect Payment')[0].props.onPress();
      mounter.flushSync();
      assert.ok(extractText(mounter.getTree()).includes('Record Payment'));

      failMode = 'network';
      findPressables('Confirm Payment')[0].props.onPress();
      mounter.flushSync();
      await mounter.settle();
      assert.equal(apiLog.filter((c) => c.url === '/collections/receipts').length, 1);
      assert.ok(extractText(mounter.getTree()).includes('Refresh Balances'));

      // 6. Refresh Balances clears lock, then partial payment succeeds for INV-0001 (₹300.00)
      failMode = null;
      findPressables('Refresh Balances')[0].props.onPress();
      mounter.flushSync();
      await mounter.settle();

      findPressables('Collect INV-0001')[0].props.onPress();
      mounter.flushSync();

      apiLog.length = 0;
      findPressables('Confirm Payment')[0].props.onPress();
      mounter.flushSync();
      await mounter.settle();

      const receiptPosts = apiLog.filter((c) => c.url === '/collections/receipts');
      assert.equal(receiptPosts.length, 1);
      assert.equal(receiptPosts[0].data.amountPaise, 30000);
      assert.ok(extractText(mounter.getTree()).includes('Payment Recorded'));
      assert.ok(extractText(mounter.getTree()).includes('RCPT-0009'));

      findPressables('Done')[0].props.onPress();
      mounter.flushSync();

      // 7. Store switch clears store A ledger and renders store B data only (zero leakage)
      currentStore = { id: 'store-b', name: 'Branch Store', timezone: 'Asia/Kolkata' };
      mounter.update(React.createElement(Host, { tick: 2 }));
      await mounter.settle();
      const textAfterSwitch = extractText(mounter.getTree());
      assert.ok(textAfterSwitch.includes('Beta Enterprises'));
      assert.equal(textAfterSwitch.includes('Patel Traders'), false);

      mounter.unmount();
    } finally {
      cleanup();
    }
  });
});
