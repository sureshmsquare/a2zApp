const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const path = require('node:path');
const babel = require('@babel/core');

const APP_ROOT = path.resolve(__dirname, '..');

function loadTranspiledModule(entryFile, { mocks = {}, isDev = false } = {}) {
  const prevDev = global.__DEV__;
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
        if (/\.(png|jpe?g|webp|gif|wav|mp3|ogg|m4a)$/i.test(request)) return { uri: request };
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
        if (!mounted) return;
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
      if (!slots[idx]) slots[idx] = { kind: 'ref', ref: { current: init } };
      return slots[idx].ref;
    },
    useCallback(fn, deps) {
      const idx = cursor++;
      const prev = slots[idx];
      if (!prev || depsChanged(prev.deps, deps)) slots[idx] = { kind: 'memo', value: fn, deps };
      return slots[idx].value;
    },
    useMemo(factory, deps) {
      const idx = cursor++;
      const prev = slots[idx];
      if (!prev || depsChanged(prev.deps, deps)) slots[idx] = { kind: 'memo', value: factory(), deps };
      return slots[idx].value;
    },
    useEffect(create, deps) {
      const idx = cursor++;
      const prev = slots[idx];
      if (!prev || depsChanged(prev.deps, deps)) {
        slots[idx] = { kind: 'effect', create, deps, cleanup: prev?.cleanup || null, pending: true };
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
        if (slot?.kind === 'effect' && typeof slot.cleanup === 'function') slot.cleanup();
      }
      slots = [];
    },
  };
}

function createRnStub() {
  return {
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
      currentState: 'active',
      addEventListener: () => ({ remove() {} }),
    },
    BackHandler: {
      addEventListener: () => ({ remove() {} }),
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

describe('a2zApp Phase 3 Core Billing Workflows', () => {
  it('supports CustomerPicker debounced >=2 char search, 403 permission handling & QuickCustomerModal duplicate flow', async () => {
    const rnStub = createRnStub();
    const pickerHarness = createHookHarness();
    const modalHarness = createHookHarness();
    const customerQueries = [];
    const createdPayloads = [];
    let simulateForbidden = false;

    const customerApiMock = {
      customerApi: {
        async getCustomers(params) {
          customerQueries.push(params);
          if (simulateForbidden) {
            const err = new Error('Missing permission');
            err.status = 403;
            throw err;
          }
          return {
            success: true,
            data: [
              {
                _id: 'c-1',
                name: 'Ramesh Traders',
                customer_code: 'CUS001',
                mobile: '9876543210',
                locality: 'MG Road',
                credit_enabled: true,
              },
            ],
          };
        },
        async createCustomer(payload) {
          createdPayloads.push(payload);
          if (!payload.confirmDuplicate) {
            const err = new Error('Duplicate mobile found');
            err.status = 409;
            err.data = {
              warning: 'DUPLICATE_MOBILE',
              message: 'Duplicate mobile exists',
              duplicates: [{ id: 'c-dup', name: 'Existing Buyer', mobile: payload.mobile }],
            };
            throw err;
          }
          return { success: true, data: { _id: 'c-new', ...payload } };
        },
      },
    };

    const pickerLoader = loadTranspiledModule('src/components/billing/CustomerPicker.jsx', {
      mocks: {
        react: pickerHarness.reactStub,
        'react-native': rnStub,
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
        '../../api/customerApi': customerApiMock,
      },
    });
    const modalLoader = loadTranspiledModule('src/components/billing/QuickCustomerModal.jsx', {
      mocks: {
        react: modalHarness.reactStub,
        'react-native': rnStub,
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
        '../../api/customerApi': customerApiMock,
      },
    });

    try {
      const CustomerPicker = pickerLoader.exports.default;
      const QuickCustomerModal = modalLoader.exports.default;
      let selectedCustomer = null;

      pickerHarness.mount(CustomerPicker, {
        onSelect: (c) => {
          selectedCustomer = c;
        },
        canSearchCustomers: true,
      });

      // Single character must not query backend
      findNodes(pickerHarness.current(), (n) => n.type === 'TextInput')[0].props.onChangeText('R');
      await new Promise((r) => setTimeout(r, 290));
      assert.equal(customerQueries.length, 0);

      // >= 2 characters triggers debounced search and renders result row
      findNodes(pickerHarness.current(), (n) => n.type === 'TextInput')[0].props.onChangeText('Ra');
      await new Promise((r) => setTimeout(r, 290));
      assert.equal(customerQueries.length, 1);
      assert.equal(customerQueries[0].search, 'Ra');

      const resultRow = findNodes(
        pickerHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n).includes('Ramesh Traders')
      )[0];
      assert.ok(resultRow, 'Customer search result should render');
      resultRow.props.onPress();
      assert.equal(selectedCustomer._id, 'c-1');

      // HTTP 403 displays clean permission notice
      simulateForbidden = true;
      findNodes(pickerHarness.current(), (n) => n.type === 'TextInput')[0].props.onChangeText('Anil');
      await new Promise((r) => setTimeout(r, 290));
      assert.ok(
        textOf(pickerHarness.current()).includes('Missing Customers permission'),
        'Should handle 403 gracefully'
      );

      // When canSearchCustomers is false, renders locked message without inputs
      pickerHarness.rerender({ onSelect: () => {}, canSearchCustomers: false });
      assert.ok(
        textOf(pickerHarness.current()).includes('Customer search requires Customers module permission')
      );

      // QuickCustomerModal handles soft duplicate confirmation (confirmDuplicate: true)
      let savedCustomer = null;
      modalHarness.mount(QuickCustomerModal, {
        visible: true,
        userRole: 'salesman',
        onClose: () => {},
        onSaved: (c) => {
          savedCustomer = c;
        },
      });

      findNodes(modalHarness.current(), (n) => n.type === 'TextInput')[0].props.onChangeText('Suresh Patil');
      findNodes(modalHarness.current(), (n) => n.type === 'TextInput')[1].props.onChangeText('9876543210');

      const createBtn = findNodes(
        modalHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n).includes('Create & select')
      )[0];
      await createBtn.props.onPress();
      assert.equal(createdPayloads.length, 1);
      assert.equal(createdPayloads[0].confirmDuplicate, false);
      assert.ok(
        textOf(modalHarness.current()).includes('Duplicate mobile exists'),
        'Soft duplicate warning should be shown'
      );

      const confirmDupBtn = findNodes(
        modalHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n).includes('Create duplicate customer anyway')
      )[0];
      await confirmDupBtn.props.onPress();
      assert.equal(createdPayloads.length, 2);
      assert.equal(createdPayloads[1].confirmDuplicate, true);
      assert.equal(savedCustomer._id, 'c-new');
    } finally {
      pickerHarness.unmount();
      modalHarness.unmount();
      pickerLoader.cleanup();
      modalLoader.cleanup();
    }
  });

  it('supports EntryPanel smart parse (5,000 char guard), SmartMatchModal disambiguation/retry & ItemFinder multi-add', async () => {
    const rnStub = createRnStub();
    const entryHarness = createHookHarness();
    const modalHarness = createHookHarness();
    const finderHarness = createHookHarness();
    const parsedCalls = [];
    const addedItems = [];
    const searchCalls = [];

    const authMock = {
      useAuth: () => ({
        selectedStore: { id: 's1', lowStockAlert: 5 },
        recordActivity: () => {},
      }),
    };
    const billingApiMock = {
      billingApi: {
        async searchItems(q, limit) {
          searchCalls.push({ q, limit });
          if (q === 'elbow') {
            return {
              success: true,
              data: [
                { itemId: 'it-1', productCode: 'P001', name: 'CPVC Elbow 1/2', availableQty: 12, unitsPerPack: 10, unitLabel: 'PCS', rate: 25 },
                { itemId: 'it-2', productCode: 'P002', name: 'CPVC Elbow 3/4', availableQty: 0, unitsPerPack: 1, unitLabel: 'PCS', rate: 40 },
              ],
            };
          }
          return {
            success: true,
            data: [
              { itemId: 'it-fixed', productCode: 'P009', name: 'Water Tank 500L', availableQty: 3, unitsPerPack: 1, unitLabel: 'UNIT', rate: 2800 },
            ],
          };
        },
      },
    };

    const entryLoader = loadTranspiledModule('src/components/billing/EntryPanel.jsx', {
      mocks: {
        react: entryHarness.reactStub,
        'react-native': rnStub,
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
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
          ImageManipulator: {
            manipulate: () => ({
              renderAsync: async () => ({ saveAsync: async () => ({ uri: '' }), release: () => {} }),
              release: () => {},
            }),
          },
        },
        'expo-file-system': {
          File: class MockFile {
            constructor() {
              this.exists = false;
              this.size = 0;
            }
            info() {
              return { size: 0 };
            }
            delete() {}
          },
        },
        '../../hooks/useAuth': authMock,
        '../../api/billingApi': billingApiMock,
      },
    });
    const modalLoader = loadTranspiledModule('src/components/billing/SmartMatchModal.jsx', {
      mocks: {
        react: modalHarness.reactStub,
        'react-native': rnStub,
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
        '../../api/billingApi': billingApiMock,
      },
    });
    const finderLoader = loadTranspiledModule('src/components/billing/ItemFinder.jsx', {
      mocks: {
        react: finderHarness.reactStub,
        'react-native': rnStub,
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
        '../../api/billingApi': billingApiMock,
      },
    });

    try {
      const EntryPanel = entryLoader.exports.default;
      const SmartMatchModal = entryLoader.load('src/components/billing/SmartMatchModal.jsx').default;
      const ItemFinder = entryLoader.load('src/components/billing/ItemFinder.jsx').default;
      const RealSmartMatchModal = modalLoader.exports.default;
      const RealItemFinder = finderLoader.exports.default;

      entryHarness.mount(EntryPanel, {
        onParseLines: async (txt) => {
          parsedCalls.push(txt);
          return {
            success: true,
            results: [
              { status: 'perfect', name: 'pipe', qty: 2 },
              {
                status: 'multiple',
                name: 'elbow',
                inputText: 'elbow 2.5',
                qty: 2.5,
                options: [
                  { itemId: 'it-1', productCode: 'P001', name: 'CPVC Elbow 1/2', availableQty: 12, unitsPerPack: 10, unitLabel: 'PCS', rate: 25 },
                  { itemId: 'it-2', productCode: 'P002', name: 'CPVC Elbow 3/4', availableQty: 2, unitsPerPack: 1, unitLabel: 'PCS', rate: 40 },
                ],
              },
              { status: 'none', name: 'takn', inputText: 'takn' },
            ],
          };
        },
        onAddItem: async (item) => {
          addedItems.push(item);
          return { success: true };
        },
        userRole: 'admin',
      });

      // Reject >5,000 characters
      findNodes(entryHarness.current(), (n) => n.type === 'TextInput')[0].props.onChangeText('a'.repeat(5001));
      let matchBtn = findNodes(
        entryHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n).includes('Match items')
      )[0];
      await matchBtn.props.onPress();
      assert.equal(parsedCalls.length, 0);
      assert.ok(textOf(entryHarness.current()).includes('5000'));

      // Valid text parses and opens SmartMatchModal for unresolved items
      findNodes(entryHarness.current(), (n) => n.type === 'TextInput')[0].props.onChangeText('pipe x 2\nelbow 2.5\ntakn');
      matchBtn = findNodes(
        entryHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n).includes('Match items')
      )[0];
      await matchBtn.props.onPress();
      assert.equal(parsedCalls.length, 1);

      const modalEl = findNodes(entryHarness.current(), (n) => n.type === SmartMatchModal)[0];
      assert.ok(modalEl, 'SmartMatchModal should open when unresolved items exist');

      // Mount real SmartMatchModal: select option 1 + Pack(10), retry 'none' row -> promotes single match -> Confirm & Add
      modalHarness.mount(RealSmartMatchModal, modalEl.props);
      const opt1 = findNodes(
        modalHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n).includes('CPVC Elbow 1/2')
      )[0];
      opt1.props.onPress();

      const packPill = findNodes(
        modalHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n).includes('Pack (10)')
      )[0];
      assert.ok(packPill, 'Pack option should be shown for item with unitsPerPack > 1');
      packPill.props.onPress();

      const retryInput = findNodes(
        modalHarness.current(),
        (n) => n.type === 'TextInput' && n.props.placeholder === 'Item name or code...'
      )[0];
      retryInput.props.onChangeText('water tank');
      const searchBtn = findNodes(
        modalHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n) === 'Search'
      )[0];
      await searchBtn.props.onPress();

      const confirmBtn = findNodes(
        modalHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n).includes('Confirm & Add')
      )[0];
      await confirmBtn.props.onPress();

      assert.deepEqual(addedItems, [
        { itemId: 'it-1', quantity: 2.5, unitType: 'PACK' },
        { itemId: 'it-fixed', quantity: 1, unitType: 'UNIT' },
      ]);

      // Switch to Find tab and test multi-add debounced ItemFinder
      const findTabBtn = findNodes(
        entryHarness.current(),
        (n) =>
          n.type === 'Pressable' &&
          (n.props.accessibilityLabel === 'Find item tab' || textOf(n).includes('Find'))
      )[0];
      findTabBtn.props.onPress();
      const finderEl = findNodes(entryHarness.current(), (n) => n.type === ItemFinder)[0];
      assert.ok(finderEl, 'Find item tab renders ItemFinder');

      finderHarness.mount(RealItemFinder, finderEl.props);
      findNodes(finderHarness.current(), (n) => n.type === 'TextInput')[0].props.onChangeText('elbow');
      await new Promise((r) => setTimeout(r, 280));
      assert.equal(searchCalls.some((c) => c.q === 'elbow'), true);

      const addBtns = findNodes(
        finderHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n) === 'Add'
      );
      assert.equal(addBtns.length, 2);
      await addBtns[0].props.onPress();
      await addBtns[1].props.onPress();
      assert.equal(addedItems.length, 4);
    } finally {
      finderHarness.unmount();
      modalHarness.unmount();
      entryHarness.unmount();
      finderLoader.cleanup();
      modalLoader.cleanup();
      entryLoader.cleanup();
    }
  });

  it('enforces pending qty flush on Cash/Credit switch & Save Draft, 500ms qty debounce, delete cancel guard, UNIT/PACK conversion & admin vs salesman summary', async () => {
    const rnStub = createRnStub();
    const editorHarness = createHookHarness();
    const reviewHarness = createHookHarness();
    const toggleHarness = createHookHarness();
    const summaryHarness = createHookHarness();
    const callOrder = [];

    const sampleDraft = {
      id: 'd-live',
      draftNumber: 'D-777',
      status: 'open',
      version: 4,
      billType: 'cash',
      customer: null,
      walkIn: { name: '', mobile: '' },
      lines: [
        {
          lineId: 'l-unclear',
          status: 'unclear',
          unclearReason: 'not_found',
          inputText: 'elbo 2',
          suggestions: [{ itemId: 'it-1', productCode: 'P001', name: 'Elbow 1/2' }],
        },
        {
          lineId: 'l-1',
          status: 'matched',
          productCode: 'P002',
          itemName: 'CPVC Pipe 1m',
          quantity: 1.5,
          unitType: 'UNIT',
          unitLabel: 'PCS',
          rate: 120,
          amount: 180,
          stock: { availableBase: 1, enough: false },
          priceChanged: true,
        },
      ],
      summary: { lineCount: 2, matchedCount: 1, unclearCount: 1, unitCount: 1.5 },
      totals: {
        total: 212.4,
        subtotal: 180,
        roundOff: 0,
        taxBreakup: [{ ratePercent: 18, taxable: 180, tax: 32.4 }],
      },
      blockers: [{ code: 'UNCLEAR_LINES', message: '1 item needs clarification' }],
      warnings: [{ code: 'PRICE_CHANGED', message: 'Catalog price changed' }],
      requiredApprovals: [],
      readyToSubmit: false,
      discountStatus: 'none',
      creditOverrideStatus: 'none',
    };

    let currentRole = 'admin';
    const editorMocks = (reactObj) => ({
      react: reactObj,
      'react-native': rnStub,
      '@expo/vector-icons': { Ionicons: 'Ionicons' },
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
      '../../api/itemApi': { itemApi: { scanItem: async () => ({ data: {} }) } },
      '../../api/salesApi': { salesApi: { getInvoiceById: async () => ({ data: {} }) } },
      '../../hooks/useAuth': {
        useAuth: () => ({
          user: { id: 'u1', role: currentRole, permissions: ['billing', 'customers'] },
          selectedStore: { id: 's1', name: 'Main Store', allowNegativeStock: true },
          isAuthenticated: true,
          recordActivity: () => {},
        }),
      },
      '../../hooks/useBillDraft': {
        useBillDraft: () => ({
          userRole: currentRole,
          canViewPrices: currentRole === 'admin',
          draft: sampleDraft,
          loading: false,
          error: null,
          savingStatus: 'saved',
          lastSavedTime: '11:00 AM',
          isStale: false,
          hasPendingApproval: false,
          toast: null,
          matchSummary: null,
          reloadDraft: async () => {
            callOrder.push('reloadDraft');
            return sampleDraft;
          },
          updateHeader: async (patch) => {
            callOrder.push({ type: 'updateHeader', patch });
            return { success: true, data: { ...sampleDraft, ...patch, version: 5 } };
          },
          parseLines: async () => ({ success: true, results: [] }),
          extractFromFile: async () => ({ success: true }),
          requestDiscount: async () => ({ success: true }),
          cancelDiscount: async () => ({ success: true }),
          requestCreditOverride: async () => ({ success: true }),
          cancelCreditOverride: async () => ({ success: true }),
          addLine: async () => ({ success: true }),
          updateLine: async (lineId, data) => {
            callOrder.push({ type: 'updateLine', lineId, data });
            return { success: true, data: sampleDraft };
          },
          deleteLine: async (lineId) => {
            callOrder.push({ type: 'deleteLine', lineId });
            return { success: true, data: sampleDraft };
          },
          refreshPrices: async () => {
            callOrder.push('refreshPrices');
            return { success: true };
          },
          discardDraft: async () => ({ success: true }),
          showToast: () => {},
          dismissToast: () => {},
        }),
      },
      '../../api/billingApi': { billingApi: { discardDraft: async () => ({ success: true }) } },
      '../../api/customerApi': { customerApi: { getCustomers: async () => ({ data: [] }) } },
    });

    const editorLoader = loadTranspiledModule('src/components/billing/BillEditorView.jsx', {
      mocks: editorMocks(editorHarness.reactStub),
    });
    const reviewLoader = loadTranspiledModule('src/components/billing/ReviewLines.jsx', {
      mocks: editorMocks(reviewHarness.reactStub),
    });
    const toggleLoader = loadTranspiledModule('src/components/billing/BillTypeToggle.jsx', {
      mocks: editorMocks(toggleHarness.reactStub),
    });
    const summaryLoader = loadTranspiledModule('src/components/billing/BillSummaryCard.jsx', {
      mocks: editorMocks(summaryHarness.reactStub),
    });
    const qtyHarness = createHookHarness();
    const qtyLoader = loadTranspiledModule('src/components/billing/ReviewLines.jsx', {
      mocks: editorMocks(qtyHarness.reactStub),
    });

    try {
      const BillEditorView = editorLoader.exports.default;
      const ChildReviewLines = editorLoader.load('src/components/billing/ReviewLines.jsx').default;
      const ChildQuantityStepper = reviewLoader.exports.QuantityStepper;
      const ChildBillTypeToggle = editorLoader.load('src/components/billing/BillTypeToggle.jsx').default;
      const ChildBillSummaryCard = editorLoader.load('src/components/billing/BillSummaryCard.jsx').default;

      const RealReviewLines = reviewLoader.exports.default;
      const RealQuantityStepper = qtyLoader.exports.QuantityStepper;
      const RealBillTypeToggle = toggleLoader.exports.default;
      const RealBillSummaryCard = summaryLoader.exports.default;

      const rootTree = editorHarness.mount(BillEditorView, { draftId: 'd-live' });
      const reviewEl = findNodes(rootTree, (n) => n.type === ChildReviewLines)[0];
      const toggleEl = findNodes(rootTree, (n) => n.type === ChildBillTypeToggle)[0];
      const summaryEl = findNodes(rootTree, (n) => n.type === ChildBillSummaryCard)[0];

      const reviewTree = reviewHarness.mount(RealReviewLines, reviewEl.props);
      const toggleTree = toggleHarness.mount(RealBillTypeToggle, toggleEl.props);
      const summaryTree = summaryHarness.mount(RealBillSummaryCard, summaryEl.props);
      const qtyEl = findNodes(reviewTree, (n) => n.type === ChildQuantityStepper)[0];
      assert.ok(qtyEl, 'ReviewLines must render QuantityStepper');
      const qtyTree = qtyHarness.mount(RealQuantityStepper, qtyEl.props);

      // Verify negative-stock allowed warning + unclear prioritized + admin breakdown visible
      const reviewTexts = textOf(reviewTree);
      assert.ok(reviewTexts.includes('Only 1 left (neg. stock on)'));
      assert.ok(reviewTexts.includes('@ ₹120.00'));
      assert.ok(reviewTexts.includes('₹180.00'));
      assert.ok(textOf(summaryTree).includes('Tax breakup'));

      // Quick Qty edit (3 decimal places) + immediate switch to Credit flushes pending qty BEFORE header patch
      const qtyInput = findNodes(
        qtyTree,
        (n) => n.type === 'TextInput' && n.props.accessibilityLabel === 'Item quantity'
      )[0];
      qtyInput.props.onChangeText('2.375');

      const creditRadio = findNodes(
        toggleTree,
        (n) => n.type === 'Pressable' && textOf(n).includes('Credit bill')
      )[0];
      await creditRadio.props.onPress();

      assert.deepEqual(callOrder.slice(0, 2), [
        { type: 'updateLine', lineId: 'l-1', data: { quantity: 2.375 } },
        { type: 'updateHeader', patch: { billType: 'credit' } },
      ]);

      // Save draft flushes pending qty before reloadDraft
      callOrder.length = 0;
      findNodes(
        qtyHarness.current(),
        (n) => n.type === 'TextInput' && n.props.accessibilityLabel === 'Item quantity'
      )[0].props.onChangeText('3.125');
      const saveDraftBtn = findNodes(
        summaryTree,
        (n) => n.type === 'Pressable' && textOf(n).includes('Save draft')
      )[0];
      await saveDraftBtn.props.onPress();
      assert.deepEqual(callOrder, [
        { type: 'updateLine', lineId: 'l-1', data: { quantity: 3.125 } },
        'reloadDraft',
      ]);

      // Delete after typing quantity cancels 500ms timer so updateLine does NOT run after deleteLine
      callOrder.length = 0;
      findNodes(
        qtyHarness.current(),
        (n) => n.type === 'TextInput' && n.props.accessibilityLabel === 'Item quantity'
      )[0].props.onChangeText('4.5');
      const deleteMatchedBtn = findNodes(
        reviewHarness.current(),
        (n) => n.type === 'Pressable' && n.props.accessibilityLabel === 'Delete CPVC Pipe 1m'
      )[0];
      await deleteMatchedBtn.props.onPress();
      await new Promise((r) => setTimeout(r, 540));
      assert.deepEqual(callOrder, [{ type: 'deleteLine', lineId: 'l-1' }]);

      // Unit switch (UNIT -> PACK) calls onUpdateLine with { unitType: 'PACK' }
      callOrder.length = 0;
      const packBtn = findNodes(
        reviewHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n) === 'Pack'
      )[0];
      await packBtn.props.onPress();
      assert.deepEqual(callOrder, [{ type: 'updateLine', lineId: 'l-1', data: { unitType: 'PACK' } }]);

      // Refresh prices triggers refreshPrices
      callOrder.length = 0;
      const refreshBtn = findNodes(
        summaryHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n).includes('Refresh prices')
      )[0];
      await refreshBtn.props.onPress();
      assert.deepEqual(callOrder, ['refreshPrices']);

      // Salesman summary view hides subtotal/roundOff/tax breakup while preserving grand total
      currentRole = 'salesman';
      const salesmanRoot = editorHarness.rerender({ draftId: 'd-live' });
      const salesmanSummary = summaryHarness.rerender(
        findNodes(salesmanRoot, (n) => n.type === ChildBillSummaryCard)[0].props
      );
      const summaryJoined = textOf(salesmanSummary);
      assert.ok(summaryJoined.includes('₹212.40'));
      assert.ok(!summaryJoined.includes('Subtotal'));
      assert.ok(!summaryJoined.includes('Tax breakup'));

      // Verify Phase 3 entry/review/summary UI components never post invoices directly (PaymentModal owns Phase 4 posting)
      const phase3OnlyFiles = [
        'BillTypeToggle.jsx',
        'CustomerStrip.jsx',
        'EntryPanel.jsx',
        'ReviewLines.jsx',
        'BillSummaryCard.jsx',
      ];
      for (const file of phase3OnlyFiles) {
        const contents = fs.readFileSync(path.join(APP_ROOT, 'src', 'components', 'billing', file), 'utf8');
        assert.ok(!contents.includes('/post-draft'), `Phase 3 UI ${file} must not post invoices`);
        assert.ok(!contents.includes('postDraftBill'), `Phase 3 UI ${file} must not post invoices`);
      }
    } finally {
      qtyHarness.unmount();
      summaryHarness.unmount();
      toggleHarness.unmount();
      reviewHarness.unmount();
      editorHarness.unmount();
      qtyLoader.cleanup();
      summaryLoader.cleanup();
      toggleLoader.cleanup();
      reviewLoader.cleanup();
      editorLoader.cleanup();
    }
  });
});
