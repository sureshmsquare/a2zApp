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

function createRnStub({ initialAppState = 'active' } = {}) {
  let currentAppState = initialAppState;
  const appStateListeners = new Set();

  return {
    stub: {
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
        addEventListener: () => ({ remove() {} }),
      },
    },
    emitAppState(nextState) {
      currentAppState = nextState;
      for (const fn of [...appStateListeners]) {
        fn(nextState);
      }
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

describe('a2zApp Phase 4 Advanced Billing, Approvals, Payment & Receipt Print', () => {
  it('validates OCR file limits/formats, handles denied permissions, prevents duplicate uploads & exposes no AI keys', async () => {
    const { stub: rnStub } = createRnStub();
    const entryHarness = createHookHarness();
    const helpersLoader = loadTranspiledModule('src/utils/billingHelpers.js');
    const { validateBillingUploadAsset, MAX_BILLING_UPLOAD_BYTES } = helpersLoader.exports;

    // 1. Format & 5 MB size checks
    assert.equal(
      validateBillingUploadAsset({
        uri: 'file:///bill.jpg',
        fileName: 'bill.jpg',
        mimeType: 'image/jpeg',
        fileSize: 1024 * 500,
      }).valid,
      true
    );
    assert.equal(
      validateBillingUploadAsset({
        uri: 'file:///list.pdf',
        name: 'list.pdf',
        mimeType: 'application/pdf',
        size: 1024 * 900,
      }).valid,
      true
    );
    assert.equal(
      validateBillingUploadAsset({
        uri: 'file:///items.docx',
        name: 'items.docx',
        size: 120000,
      }).valid,
      true
    );
    const oversized = validateBillingUploadAsset({
      uri: 'file:///huge.png',
      fileName: 'huge.png',
      mimeType: 'image/png',
      fileSize: MAX_BILLING_UPLOAD_BYTES + 1,
    });
    assert.equal(oversized.valid, false);
    assert.ok(oversized.error.includes('5 MB'));

    const unsupported = validateBillingUploadAsset({
      uri: 'file:///notes.txt',
      name: 'notes.txt',
      mimeType: 'text/plain',
      size: 1200,
    });
    assert.equal(unsupported.valid, false);
    assert.ok(unsupported.error.includes('JPG'));

    // 2. Denied permission + duplicate upload guard + SmartMatch flow in EntryPanel
    let permissionGranted = false;
    let resolveExtract;
    const extractCalls = [];
    const entryLoader = loadTranspiledModule('src/components/billing/EntryPanel.jsx', {
      mocks: {
        react: entryHarness.reactStub,
        'react-native': rnStub,
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
        'expo-image-picker': {
          requestCameraPermissionsAsync: async () => ({ granted: permissionGranted }),
          requestMediaLibraryPermissionsAsync: async () => ({ granted: permissionGranted }),
          launchCameraAsync: async () => ({ canceled: true }),
          launchImageLibraryAsync: async () => ({ canceled: true }),
        },
        'expo-document-picker': {
          getDocumentAsync: async () => ({
            canceled: false,
            assets: [
              {
                uri: 'file:///cache/order-list.pdf',
                name: 'order-list.pdf',
                mimeType: 'application/pdf',
                size: 48200,
              },
            ],
          }),
        },
        'expo-image-manipulator': {
          SaveFormat: { JPEG: 'jpeg', PNG: 'png', WEBP: 'webp' },
          ImageManipulator: {
            manipulate: () => ({
              renderAsync: async () => ({
                saveAsync: async () => ({ uri: '' }),
                release: () => {},
              }),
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
        '../../hooks/useAuth': {
          useAuth: () => ({
            selectedStore: { id: 's1', lowStockAlert: 5 },
            recordActivity: () => {},
          }),
        },
        '../../api/billingApi': { billingApi: { searchItems: async () => ({ data: [] }) } },
      },
    });

    try {
      const EntryPanel = entryLoader.exports.default;
      const SmartMatchModal = entryLoader.load('src/components/billing/SmartMatchModal.jsx').default;

      entryHarness.mount(EntryPanel, {
        onParseLines: async () => ({ success: true }),
        onExtractFromFile: async (file) => {
          extractCalls.push(file);
          return new Promise((resolve) => {
            resolveExtract = resolve;
          });
        },
        onAddItem: async () => ({ success: true }),
        onOpenBarcodeScanner: () => {},
      });

      const uploadTab = findNodes(
        entryHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n).includes('Upload')
      )[0];
      uploadTab.props.onPress();

      const cameraBtn = findNodes(
        entryHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n).includes('Camera')
      )[0];
      await cameraBtn.props.onPress();
      assert.ok(textOf(entryHarness.current()).includes('Camera permission denied'));

      const docBtn = findNodes(
        entryHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n).includes('PDF / Doc')
      )[0];
      await docBtn.props.onPress();
      assert.ok(textOf(entryHarness.current()).includes('order-list.pdf'));

      const extractBtn = findNodes(
        entryHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n).includes('Extract Items')
      )[0];

      // Trigger first extraction, then attempt a rapid second click while still processing
      const p1 = extractBtn.props.onPress();
      const extractBtnDuringFlight = findNodes(
        entryHarness.current(),
        (n) =>
          n.type === 'Pressable' &&
          n.props.accessibilityLabel === 'Extract items from file'
      )[0];
      await extractBtnDuringFlight.props.onPress();
      assert.equal(extractCalls.length, 1, 'Duplicate simultaneous upload must be prevented');

      resolveExtract({
        success: true,
        results: [
          { rawLine: 'CPVC Elbow 2', query: 'CPVC Elbow', qty: 2, status: 'perfect' },
          {
            rawLine: 'Valve',
            query: 'Valve',
            qty: 1,
            status: 'multiple',
            matches: [{ itemId: 'v1', name: 'Ball Valve 1 inch', rate: 140 }],
          },
        ],
      });
      await p1;

      const smartModal = findNodes(
        entryHarness.current(),
        (n) => n.type === SmartMatchModal
      )[0];
      assert.equal(smartModal.props.visible, true);
      assert.equal(smartModal.props.unresolvedItems.length, 1);

      // 3. Verify zero OpenAI / AI API keys anywhere in mobile source or config
      const scanTargets = [
        path.join(APP_ROOT, 'app.json'),
        path.join(APP_ROOT, 'app.config.js'),
      ];
      const walkSrc = (dir) => {
        for (const entry of fs.readdirSync(dir)) {
          const full = path.join(dir, entry);
          if (fs.statSync(full).isDirectory()) walkSrc(full);
          else if (/\.(js|jsx)$/i.test(entry)) scanTargets.push(full);
        }
      };
      walkSrc(path.join(APP_ROOT, 'src'));
      for (const filePath of scanTargets) {
        const content = fs.readFileSync(filePath, 'utf8');
        assert.ok(!content.includes('OPENAI_API_KEY'), `Must not expose OPENAI_API_KEY in ${filePath}`);
        assert.ok(!/\bsk-[A-Za-z0-9]{16,}/.test(content), `Must not contain API secret key in ${filePath}`);
      }
    } finally {
      entryHarness.unmount();
      entryLoader.cleanup();
      helpersLoader.cleanup();
    }
  });

  it('deduplicates BarcodeScannerModal frames, supports manual/continuous modes, handles inactive/unknown items & releases camera on background', async () => {
    const { stub: rnStub, emitAppState } = createRnStub({ initialAppState: 'active' });
    const harness = createHookHarness();
    const scannedCodes = [];
    const addedPayloads = [];
    let closeCount = 0;

    const scannerLoader = loadTranspiledModule('src/components/billing/BarcodeScannerModal.jsx', {
      mocks: {
        react: harness.reactStub,
        'react-native': rnStub,
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
        'expo-camera': {
          CameraView: 'CameraView',
          useCameraPermissions: () => [{ granted: true, canAskAgain: true }, async () => ({ granted: true })],
        },
        'expo-audio': {
          createAudioPlayer: () => ({ currentTime: 0, play() {}, seekTo: async () => {}, remove() {} }),
          setAudioModeAsync: async () => {},
        },
        'expo-haptics': {
          ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
          impactAsync: async () => {},
        },
        '../../hooks/useAuth': {
          useAuth: () => ({ recordActivity: () => {} }),
        },
        '../../api/itemApi': {
          itemApi: {
            async scanItem(code) {
              scannedCodes.push(code);
              if (code === 'UNKNOWN-999') {
                const err = new Error('Item not found for barcode UNKNOWN-999');
                err.status = 404;
                throw err;
              }
              if (code === 'INACTIVE-001') {
                return {
                  success: true,
                  data: { _id: 'it-dead', name: 'Old Pipe', isActive: false },
                };
              }
              return {
                success: true,
                data: { _id: 'it-cpvc', name: 'CPVC Tee 1/2', isActive: true },
              };
            },
          },
        },
      },
    });

    try {
      const BarcodeScannerModal = scannerLoader.exports.default;
      harness.mount(BarcodeScannerModal, {
        visible: true,
        disabled: false,
        onClose: () => {
          closeCount += 1;
        },
        onAddScannedItem: async (payload) => {
          addedPayloads.push(payload);
          return {
            success: true,
            mergedInto: addedPayloads.length > 1 ? 'line-1' : null,
          };
        },
      });

      // Camera active in foreground
      const camera = findNodes(harness.current(), (n) => n.type === 'CameraView')[0];
      assert.ok(camera, 'CameraView should mount while active and permitted');

      // Duplicate rapid camera frames must be deduplicated during cooldown
      await camera.props.onBarcodeScanned({ data: '8901001002003' });
      await camera.props.onBarcodeScanned({ data: '8901001002003' });
      assert.equal(scannedCodes.length, 1);
      assert.deepEqual(addedPayloads, [{ itemId: 'it-cpvc', quantity: 1, unitType: 'UNIT' }]);

      // Camera releases immediately when app moves to background
      emitAppState('background');
      assert.equal(findNodes(harness.current(), (n) => n.type === 'CameraView').length, 0);
      emitAppState('active');
      assert.equal(findNodes(harness.current(), (n) => n.type === 'CameraView').length, 1);

      // Manual entry unknown & inactive checks
      const manualInput = findNodes(
        harness.current(),
        (n) => n.type === 'TextInput' && n.props.placeholder?.includes('Enter barcode')
      )[0];
      manualInput.props.onChangeText('UNKNOWN-999');
      const addManualBtn = findNodes(
        harness.current(),
        (n) => n.type === 'Pressable' && textOf(n) === 'Add'
      )[0];
      await addManualBtn.props.onPress();
      assert.ok(textOf(harness.current()).includes('UNKNOWN-999'));
      assert.equal(addedPayloads.length, 1);

      findNodes(
        harness.current(),
        (n) => n.type === 'TextInput' && n.props.placeholder?.includes('Enter barcode')
      )[0].props.onChangeText('INACTIVE-001');
      await findNodes(
        harness.current(),
        (n) => n.type === 'Pressable' && textOf(n) === 'Add'
      )[0].props.onPress();
      assert.ok(textOf(harness.current()).includes('inactive'));
      assert.equal(addedPayloads.length, 1);

      // Turning off continuous mode closes modal automatically after adding
      const modeSwitch = findNodes(harness.current(), (n) => n.type === 'Switch')[0];
      modeSwitch.props.onValueChange(false);
      findNodes(
        harness.current(),
        (n) => n.type === 'TextInput' && n.props.placeholder?.includes('Enter barcode')
      )[0].props.onChangeText('8901001002004');
      await findNodes(
        harness.current(),
        (n) => n.type === 'Pressable' && textOf(n) === 'Add'
      )[0].props.onPress();
      assert.equal(addedPayloads.length, 2);
      assert.equal(closeCount, 1);
    } finally {
      harness.unmount();
      scannerLoader.cleanup();
    }
  });

  it('enforces 1000ms per-barcode cooldown (0/300/900/1000ms -> qty 2), allows rapid A->B->A (A=1,B=1), blocks concurrent async duplicates, shows 500ms green frame + 1.5s overlay, plays beep/haptic, and handles red error retry', async () => {
    const { stub: rnStub } = createRnStub({ initialAppState: 'active' });
    const harness = createHookHarness();

    let fakeNow = 0;
    const origNow = Date.now;
    const origSetTimeout = global.setTimeout;
    const origClearTimeout = global.clearTimeout;
    let nextTimerId = 1;
    const activeTimers = new Map();

    Date.now = () => fakeNow;
    global.setTimeout = (fn, delay = 0) => {
      const id = nextTimerId++;
      activeTimers.set(id, { id, runAt: fakeNow + Number(delay || 0), fn });
      return id;
    };
    global.clearTimeout = (id) => {
      activeTimers.delete(id);
    };

    const advanceClock = (ms) => {
      fakeNow += ms;
      while (true) {
        const due = [...activeTimers.values()]
          .filter((t) => t.runAt <= fakeNow)
          .sort((a, b) => a.runAt - b.runAt);
        if (due.length === 0) break;
        for (const t of due) {
          if (activeTimers.has(t.id)) {
            activeTimers.delete(t.id);
            t.fn();
          }
        }
      }
    };

    const setClock = (absMs) => {
      if (absMs < fakeNow) throw new Error('Fake clock cannot go backwards');
      advanceClock(absMs - fakeNow);
    };

    let playCalls = 0;
    let seekCalls = 0;
    let removeCalls = 0;
    let audioModeCalls = 0;
    const hapticCalls = [];
    const mockPlayer = {
      currentTime: 0,
      play() {
        playCalls += 1;
        this.currentTime = 0.095;
      },
      async seekTo(pos) {
        seekCalls += 1;
        this.currentTime = pos;
      },
      remove() {
        removeCalls += 1;
      },
    };

    const scanApiCalls = [];
    const quantitiesByItemId = new Map();
    let failUnknownError = false;
    let deferredCodeA = null;

    const scannerLoader = loadTranspiledModule('src/components/billing/BarcodeScannerModal.jsx', {
      mocks: {
        react: harness.reactStub,
        'react-native': rnStub,
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
        'expo-camera': {
          CameraView: 'CameraView',
          useCameraPermissions: () => [{ granted: true, canAskAgain: true }, async () => ({ granted: true })],
        },
        'expo-audio': {
          createAudioPlayer: () => mockPlayer,
          setAudioModeAsync: async () => {
            audioModeCalls += 1;
          },
        },
        'expo-haptics': {
          ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
          impactAsync: async (style) => {
            hapticCalls.push(style);
          },
        },
        '../../hooks/useAuth': {
          useAuth: () => ({ recordActivity: () => {} }),
        },
        '../../api/itemApi': {
          itemApi: {
            async scanItem(code) {
              scanApiCalls.push(code);
              if (code === 'RETRY-ERR' && failUnknownError) {
                const err = new Error('Item not found for barcode RETRY-ERR');
                err.status = 404;
                throw err;
              }
              if (code === 'DEFER-A' && deferredCodeA) {
                return deferredCodeA.promise;
              }
              if (code === 'CODE-B') {
                return { success: true, data: { _id: 'it-b', name: 'Tee 1/2', isActive: true } };
              }
              return { success: true, data: { _id: 'it-elbow', name: 'Elbow', isActive: true } };
            },
          },
        },
      },
    });

    const getFrameBorderColor = (tree) => {
      const frame = findNodes(tree, (n) => n.props?.testID === 'scanner-frame')[0];
      assert.ok(frame, 'Scanner reticle frame must exist');
      const merged = Object.assign(
        {},
        ...(Array.isArray(frame.props?.style) ? frame.props.style : [frame.props?.style]).filter(Boolean)
      );
      return merged.borderColor;
    };

    const getCameraOverlay = (tree) =>
      findNodes(tree, (n) => n.props?.testID === 'scanner-feedback-overlay')[0] || null;

    try {
      const BarcodeScannerModal = scannerLoader.exports.default;
      const addScannedItem = async ({ itemId, quantity = 1, unitType = 'UNIT' }) => {
        const nextQty = (quantitiesByItemId.get(itemId) || 0) + quantity;
        quantitiesByItemId.set(itemId, nextQty);
        return {
          success: true,
          mergedInto: nextQty > quantity ? `line-${itemId}` : null,
          data: {
            lines: [...quantitiesByItemId.entries()].map(([id, q]) => ({
              lineId: `line-${id}`,
              itemId: id,
              status: 'matched',
              unitType,
              quantity: q,
            })),
          },
        };
      };

      harness.mount(BarcodeScannerModal, {
        visible: true,
        disabled: false,
        onClose: () => {},
        onAddScannedItem: addScannedItem,
      });

      assert.equal(audioModeCalls, 1);

      const getCam = () => findNodes(harness.current(), (n) => n.type === 'CameraView')[0];
      // Default frame color is orange (#ed7922)
      assert.equal(getFrameBorderColor(harness.current()), '#ed7922');

      // --- Scenario 1: Same barcode at 0ms, 300ms, 900ms, 1000ms -> Total qty 2 ---
      setClock(0);
      await getCam().props.onBarcodeScanned({ data: 'ELBOW-001' });
      assert.equal(quantitiesByItemId.get('it-elbow'), 1);
      assert.equal(playCalls, 1);
      assert.deepEqual(hapticCalls, ['light']);
      assert.equal(getFrameBorderColor(harness.current()), '#22c55e');
      assert.ok(textOf(harness.current()).includes('✓ Elbow added (+1) | Qty: 1'));

      // 300ms duplicate -> ignored, no API/sound/haptic/cooldown reset
      setClock(300);
      await getCam().props.onBarcodeScanned({ data: 'ELBOW-001' });
      assert.equal(quantitiesByItemId.get('it-elbow'), 1);
      assert.equal(scanApiCalls.length, 1);
      assert.equal(playCalls, 1);
      assert.equal(hapticCalls.length, 1);

      // At 500ms frame returns to orange, green confirmation overlay stays visible until 1500ms
      setClock(500);
      assert.equal(getFrameBorderColor(harness.current()), '#ed7922');
      assert.ok(textOf(getCameraOverlay(harness.current())).includes('✓ Elbow added (+1) | Qty: 1'));

      // 900ms duplicate -> still ignored & does not restart cooldown
      setClock(900);
      await getCam().props.onBarcodeScanned({ data: 'ELBOW-001' });
      assert.equal(quantitiesByItemId.get('it-elbow'), 1);
      assert.equal(scanApiCalls.length, 1);
      assert.equal(playCalls, 1);

      // 1000ms -> allowed again! Qty becomes 2, beep replays via seekTo(0)
      setClock(1000);
      await getCam().props.onBarcodeScanned({ data: 'ELBOW-001' });
      assert.equal(quantitiesByItemId.get('it-elbow'), 2);
      assert.equal(scanApiCalls.length, 2);
      assert.equal(seekCalls, 1);
      assert.equal(playCalls, 2);
      assert.equal(hapticCalls.length, 2);
      assert.equal(getFrameBorderColor(harness.current()), '#22c55e');
      assert.ok(textOf(getCameraOverlay(harness.current())).includes('✓ Elbow added (+1) | Qty: 2'));

      // Overlay clears 1500ms after last success (at t=2500ms)
      setClock(2500);
      assert.equal(getFrameBorderColor(harness.current()), '#ed7922');
      assert.equal(getCameraOverlay(harness.current()), null);

      // --- Scenario 2: Rapid A -> B -> A within 1 second -> A=1, B=1 ---
      quantitiesByItemId.clear();
      scanApiCalls.length = 0;
      setClock(3000);
      await getCam().props.onBarcodeScanned({ data: 'CODE-A' });
      setClock(3050);
      await getCam().props.onBarcodeScanned({ data: 'CODE-B' });
      setClock(3200);
      await getCam().props.onBarcodeScanned({ data: 'CODE-A' });

      assert.equal(quantitiesByItemId.get('it-elbow'), 1); // CODE-A = 1
      assert.equal(quantitiesByItemId.get('it-b'), 1); // CODE-B = 1
      assert.deepEqual(scanApiCalls, ['CODE-A', 'CODE-B']);

      // --- Scenario 3: Per-barcode async in-flight lock allows B while A is pending ---
      let resolveA;
      deferredCodeA = {
        promise: new Promise((r) => {
          resolveA = r;
        }),
      };
      setClock(5000);
      const pA1 = getCam().props.onBarcodeScanned({ data: 'DEFER-A' });
      const pA2 = getCam().props.onBarcodeScanned({ data: 'DEFER-A' }); // concurrent dup -> blocked
      const pB = getCam().props.onBarcodeScanned({ data: 'CODE-B' }); // different barcode -> immediate
      await pB;
      assert.equal(quantitiesByItemId.get('it-b'), 2);
      resolveA({ success: true, data: { _id: 'it-a-async', name: 'Brass Valve', isActive: true } });
      await Promise.all([pA1, pA2]);
      assert.equal(quantitiesByItemId.get('it-a-async'), 1);
      assert.equal(scanApiCalls.filter((c) => c === 'DEFER-A').length, 1);

      // --- Scenario 4: Error triggers red frame, zero success sound/haptic, and releases for retry ---
      const playsBeforeErr = playCalls;
      const hapticsBeforeErr = hapticCalls.length;
      failUnknownError = true;
      setClock(7000);
      await getCam().props.onBarcodeScanned({ data: 'RETRY-ERR' });
      assert.equal(getFrameBorderColor(harness.current()), '#ef4444');
      assert.ok(textOf(harness.current()).includes('RETRY-ERR'));
      assert.equal(playCalls, playsBeforeErr);
      assert.equal(hapticCalls.length, hapticsBeforeErr);

      // Retry immediately after failure (within 50ms) succeeds once item exists
      failUnknownError = false;
      setClock(7050);
      await getCam().props.onBarcodeScanned({ data: 'RETRY-ERR' });
      assert.equal(getFrameBorderColor(harness.current()), '#22c55e');
      assert.equal(playCalls, playsBeforeErr + 1);
      assert.equal(hapticCalls.length, hapticsBeforeErr + 1);

      // Closing/unmounting releases audio player and clears all timers cleanly
      harness.unmount();
      assert.equal(removeCalls, 1);
      assert.equal(activeTimers.size, 0);
    } finally {
      Date.now = origNow;
      global.setTimeout = origSetTimeout;
      global.clearTimeout = origClearTimeout;
      harness.unmount();
      scannerLoader.cleanup();
    }
  });

  it('keeps scanning & billing working cleanly even when expo-audio and expo-haptics fail', async () => {
    const { stub: rnStub } = createRnStub({ initialAppState: 'active' });
    const harness = createHookHarness();
    const added = [];

    const scannerLoader = loadTranspiledModule('src/components/billing/BarcodeScannerModal.jsx', {
      mocks: {
        react: harness.reactStub,
        'react-native': rnStub,
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
        'expo-camera': {
          CameraView: 'CameraView',
          useCameraPermissions: () => [{ granted: true, canAskAgain: true }, async () => ({ granted: true })],
        },
        'expo-audio': {
          createAudioPlayer: () => {
            throw new Error('Audio device unavailable');
          },
          setAudioModeAsync: async () => {
            throw new Error('Audio session error');
          },
        },
        'expo-haptics': {
          ImpactFeedbackStyle: { Light: 'light' },
          impactAsync: async () => {
            throw new Error('Haptics unsupported');
          },
        },
        '../../hooks/useAuth': {
          useAuth: () => ({ recordActivity: () => {} }),
        },
        '../../api/itemApi': {
          itemApi: {
            async scanItem() {
              return { success: true, data: { _id: 'it-safe', name: 'Safe Pipe', isActive: true } };
            },
          },
        },
      },
    });

    try {
      const BarcodeScannerModal = scannerLoader.exports.default;
      harness.mount(BarcodeScannerModal, {
        visible: true,
        disabled: false,
        onClose: () => {},
        onAddScannedItem: async ({ itemId, quantity, unitType }) => {
          added.push({ itemId, quantity, unitType });
          return {
            success: true,
            data: { lines: [{ lineId: 'l1', itemId, status: 'matched', unitType, quantity: 1 }] },
          };
        },
      });

      const cam = findNodes(harness.current(), (n) => n.type === 'CameraView')[0];
      await cam.props.onBarcodeScanned({ data: 'SAFE-1' });
      await new Promise((r) => setTimeout(r, 10));

      assert.deepEqual(added, [{ itemId: 'it-safe', quantity: 1, unitType: 'UNIT' }]);
      assert.ok(textOf(harness.current()).includes('✓ Safe Pipe added (+1) | Qty: 1'));
    } finally {
      harness.unmount();
      scannerLoader.cleanup();
    }
  });

  it('validates Discount & Credit Override approval requests and gates Continue to Payment on blockers/approvals', async () => {
    const { stub: rnStub } = createRnStub();
    const discHarness = createHookHarness();
    const credHarness = createHookHarness();
    const sumHarness = createHookHarness();

    const submittedDiscounts = [];
    const submittedCredits = [];

    const discLoader = loadTranspiledModule('src/components/billing/RequestDiscountModal.jsx', {
      mocks: {
        react: discHarness.reactStub,
        'react-native': rnStub,
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
      },
    });
    const credLoader = loadTranspiledModule('src/components/billing/RequestCreditOverrideModal.jsx', {
      mocks: {
        react: credHarness.reactStub,
        'react-native': rnStub,
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
      },
    });
    const sumLoader = loadTranspiledModule('src/components/billing/BillSummaryCard.jsx', {
      mocks: {
        react: sumHarness.reactStub,
        'react-native': rnStub,
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
      },
    });

    try {
      const RequestDiscountModal = discLoader.exports.default;
      const RequestCreditOverrideModal = credLoader.exports.default;
      const BillSummaryCard = sumLoader.exports.default;

      // 1. Discount request validation (0.01-100%, 3-500 char reason)
      discHarness.mount(RequestDiscountModal, {
        visible: true,
        draft: { id: 'd1', draftNumber: 'D-1', totals: { total: 1000 } },
        onSubmit: async (payload) => {
          submittedDiscounts.push(payload);
          return { success: true };
        },
        onClose: () => {},
      });

      const pctTab = findNodes(
        discHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n).includes('Percentage (%)')
      )[0];
      pctTab.props.onPress();

      findNodes(discHarness.current(), (n) => n.type === 'TextInput')[0].props.onChangeText('120');
      findNodes(discHarness.current(), (n) => n.type === 'TextInput')[1].props.onChangeText('Regular customer');
      await findNodes(
        discHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n).includes('Submit Request')
      )[0].props.onPress();
      assert.equal(submittedDiscounts.length, 0);
      assert.ok(textOf(discHarness.current()).includes('0.01% and 100%'));

      findNodes(discHarness.current(), (n) => n.type === 'TextInput')[0].props.onChangeText('10');
      findNodes(discHarness.current(), (n) => n.type === 'TextInput')[1].props.onChangeText('hi');
      await findNodes(
        discHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n).includes('Submit Request')
      )[0].props.onPress();
      assert.equal(submittedDiscounts.length, 0);
      assert.ok(textOf(discHarness.current()).includes('at least 3 characters'));

      findNodes(discHarness.current(), (n) => n.type === 'TextInput')[1].props.onChangeText('Festive loyalty discount');
      await findNodes(
        discHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n).includes('Submit Request')
      )[0].props.onPress();
      assert.deepEqual(submittedDiscounts, [
        { requestedPercent: 10, reason: 'Festive loyalty discount' },
      ]);

      // 2. Credit Override request validation & exposure preview
      credHarness.mount(RequestCreditOverrideModal, {
        visible: true,
        draft: {
          id: 'd1',
          draftNumber: 'D-1',
          totals: { total: 800 },
          credit: { creditLimit: 2000, outstanding: 1500, overdue: 200 },
        },
        onSubmit: async (payload) => {
          submittedCredits.push(payload);
          return { success: true };
        },
        onClose: () => {},
      });
      const credText = textOf(credHarness.current());
      assert.ok(credText.includes('2,300.00'), 'Should display projected exposure ₹2,300.00');
      findNodes(credHarness.current(), (n) => n.type === 'TextInput')[0].props.onChangeText('Settling next Monday');
      await findNodes(
        credHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n).includes('Submit Request')
      )[0].props.onPress();
      assert.deepEqual(submittedCredits, [{ reason: 'Settling next Monday' }]);

      // 3. BillSummaryCard gates Continue to payment while pending approval or blocker exists
      let cancelledDisc = 0;
      let continuedPayment = 0;
      sumHarness.mount(BillSummaryCard, {
        draft: {
          id: 'd1',
          status: 'open',
          billType: 'cash',
          discountStatus: 'pending',
          discountRequestId: 'dr1',
          discountRequest: { type: 'percent', value: 10, reason: 'Loyalty' },
          readyToSubmit: false,
          blockers: [],
          requiredApprovals: [{ type: 'discount', message: 'Discount approval pending' }],
          summary: { matchedCount: 2, unitCount: 3 },
          totals: { total: 900 },
        },
        userRole: 'salesman',
        onCancelDiscount: () => {
          cancelledDisc += 1;
        },
        onContinueToPayment: () => {
          continuedPayment += 1;
        },
      });

      const cancelDiscBtn = findNodes(
        sumHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n).includes('Cancel')
      )[0];
      cancelDiscBtn.props.onPress();
      assert.equal(cancelledDisc, 1);

      const disabledPayBtn = findNodes(
        sumHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n).includes('Continue to payment')
      )[0];
      assert.equal(disabledPayBtn.props.disabled, true);
      assert.equal(continuedPayment, 0);

      // Once approved and readyToSubmit=true with zero blockers/approvals -> Continue to payment enabled
      sumHarness.rerender({
        draft: {
          id: 'd1',
          status: 'open',
          billType: 'cash',
          discountStatus: 'approved',
          discountApprovedPaise: 10000,
          readyToSubmit: true,
          blockers: [],
          requiredApprovals: [],
          summary: { matchedCount: 2, unitCount: 3 },
          totals: { total: 900 },
        },
        userRole: 'salesman',
        onContinueToPayment: () => {
          continuedPayment += 1;
        },
      });
      const enabledPayBtn = findNodes(
        sumHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n).includes('Continue to payment')
      )[0];
      assert.equal(enabledPayBtn.props.disabled, false);
      enabledPayBtn.props.onPress();
      assert.equal(continuedPayment, 1);
    } finally {
      discHarness.unmount();
      credHarness.unmount();
      sumHarness.unmount();
      discLoader.cleanup();
      credLoader.cleanup();
      sumLoader.cleanup();
    }
  });

  it('handles Cash/Split/Credit settlement, store paymentModes, duplicate submit guard & uncertain network timeout reconciliation', async () => {
    const { stub: rnStub } = createRnStub();
    const payHarness = createHookHarness();

    const postCalls = [];
    const draftPollCalls = [];
    const successCalls = [];
    let postBehavior = 'success';

    const payLoader = loadTranspiledModule('src/components/billing/PaymentModal.jsx', {
      mocks: {
        react: payHarness.reactStub,
        'react-native': rnStub,
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
        '../../hooks/useAuth': {
          useAuth: () => ({
            user: { id: 'u-admin', role: 'admin', permissions: ['billing', 'sales'] },
            selectedStore: {
              id: 's1',
              paymentModes: { cash: true, upi: false, card: true, credit: true },
            },
            recordActivity: () => {},
          }),
        },
        '../../api/billingApi': {
          billingApi: {
            async postDraftBill(id, payload) {
              postCalls.push({ id, payload });
              if (postBehavior === 'timeout-posted' || postBehavior === 'timeout-open') {
                const err = new Error('timeout of 30000ms exceeded');
                err.code = 'ECONNABORTED';
                throw err;
              }
              return {
                success: true,
                data: {
                  id: 'inv-100',
                  invoiceNumber: 'INV-2026-100',
                  billType: payload.mode === 'CREDIT' ? 'credit' : 'cash',
                  settlementStatus: 'settled',
                  totals: { total: 425 },
                  payment: { mode: payload.mode, paidAmount: payload.amountReceived, balanceAmount: 0 },
                },
                receipt: { receiptNumber: 'RCPT-100' },
              };
            },
            async getDraftById(id) {
              draftPollCalls.push(id);
              if (postBehavior === 'timeout-posted') {
                return {
                  success: true,
                  data: { id, status: 'posted', invoiceId: 'inv-reconciled', invoiceNumber: 'INV-2026-999' },
                };
              }
              return {
                success: true,
                data: { id, status: 'open', version: 4 },
              };
            },
          },
        },
        '../../api/salesApi': {
          salesApi: {
            async getInvoiceById(invId) {
              return {
                success: true,
                data: {
                  id: invId,
                  invoiceNumber: 'INV-2026-999',
                  billType: 'cash',
                  settlementStatus: 'settled',
                  totals: { total: 425 },
                  payment: { mode: 'CASH', paidAmount: 500, changeReturned: 75, balanceAmount: 0 },
                },
              };
            },
          },
        },
      },
    });

    try {
      const PaymentModal = payLoader.exports.default;
      const cashDraft = {
        id: 'd-cash',
        draftNumber: 'D-20',
        billType: 'cash',
        version: 4,
        totals: { total: 425 },
        readyToSubmit: true,
      };

      payHarness.mount(PaymentModal, {
        visible: true,
        draft: cashDraft,
        onSuccess: (inv, receipt) => successCalls.push({ inv, receipt }),
        onReloadDraft: async () => {},
        onClose: () => {},
      });

      // Disabled UPI mode must stay hidden
      const initialTexts = textOf(payHarness.current());
      assert.ok(initialTexts.includes('Cash'));
      assert.ok(initialTexts.includes('Card'));
      assert.ok(initialTexts.includes('Split'));
      assert.ok(!initialTexts.includes('UPI'), 'Store disabled UPI must not render');

      // Shortfall blocked cleanly (< totalAmount) & Exact/₹500 shortcuts work
      const cashAmountInput = findNodes(
        payHarness.current(),
        (n) => n.type === 'TextInput' && n.props.placeholder === '0.00'
      )[0];
      cashAmountInput.props.onChangeText('100');
      assert.ok(textOf(payHarness.current()).includes('Shortfall'));
      await findNodes(
        payHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n).includes('Complete Sale')
      )[0].props.onPress();
      assert.equal(postCalls.length, 0);

      // Exact shortcut sets tendered = totalAmount (0 change, 0 shortfall)
      findNodes(
        payHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n) === 'Exact'
      )[0].props.onPress();
      assert.ok(!textOf(payHarness.current()).includes('Shortfall'));

      // ₹500 quick shortcut computes ₹75.00 change
      findNodes(
        payHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n) === '₹500'
      )[0].props.onPress();
      assert.ok(textOf(payHarness.current()).includes('Change to return'));
      assert.ok(textOf(payHarness.current()).includes('75.00'));

      // Timeout reconciliation: already posted on server -> recovers invoice WITHOUT second POST!
      postBehavior = 'timeout-posted';
      await findNodes(
        payHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n).includes('Complete Sale')
      )[0].props.onPress();
      assert.equal(postCalls.length, 1, 'Never blind-retry POST on network timeout');
      assert.deepEqual(draftPollCalls, ['d-cash']);
      assert.equal(successCalls.length, 1);
      assert.equal(successCalls[0].inv.id, 'inv-reconciled');

      // Split mode validation & posting
      postCalls.length = 0;
      draftPollCalls.length = 0;
      successCalls.length = 0;
      postBehavior = 'success';
      payHarness.unmount();
      payHarness.mount(PaymentModal, {
        visible: true,
        draft: cashDraft,
        onSuccess: (inv, receipt) => successCalls.push({ inv, receipt }),
        onReloadDraft: async () => {},
        onClose: () => {},
      });

      const splitBtn = findNodes(
        payHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n) === 'Split'
      )[0];
      splitBtn.props.onPress();

      const splitCashInput = findNodes(
        payHarness.current(),
        (n) => n.type === 'TextInput' && n.props.accessibilityLabel === 'Split Cash amount'
      )[0];
      const splitCardInput = findNodes(
        payHarness.current(),
        (n) => n.type === 'TextInput' && n.props.accessibilityLabel === 'Split Card amount'
      )[0];
      splitCashInput.props.onChangeText('225');
      splitCardInput.props.onChangeText('200');
      await findNodes(
        payHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n).includes('Complete Sale')
      )[0].props.onPress();
      assert.equal(postCalls.length, 1);
      assert.equal(postCalls[0].payload.mode, 'SPLIT');
      assert.equal(postCalls[0].payload.amountReceived, 425);
      assert.ok(postCalls[0].payload.notes.includes('Split:'));

      // Credit bill: Full Credit & Partial payment
      postCalls.length = 0;
      payHarness.unmount();
      payHarness.mount(PaymentModal, {
        visible: true,
        draft: {
          id: 'd-credit',
          draftNumber: 'D-21',
          billType: 'credit',
          version: 2,
          customer: { name: 'Mohan Hardware' },
          credit: { creditEligible: true, creditLimit: 5000, outstanding: 500, availableCredit: 4500 },
          totals: { total: 1000 },
          readyToSubmit: true,
        },
        onSuccess: () => {},
        onReloadDraft: async () => {},
        onClose: () => {},
      });
      assert.ok(textOf(payHarness.current()).includes('Full Credit'));
      await findNodes(
        payHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n).includes('Complete Sale')
      )[0].props.onPress();
      assert.equal(postCalls[0].payload.mode, 'CREDIT');
      assert.equal(postCalls[0].payload.amountReceived, 0);

      // Part Card payment on credit bill
      const partCardBtn = findNodes(
        payHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n) === 'Part Card'
      )[0];
      partCardBtn.props.onPress();
      findNodes(
        payHarness.current(),
        (n) => n.type === 'TextInput' && n.props.placeholder === '0.00'
      )[0].props.onChangeText('400');
      assert.ok(textOf(payHarness.current()).includes('Remaining added to ledger'));
      assert.ok(textOf(payHarness.current()).includes('600.00'));
    } finally {
      payHarness.unmount();
      payLoader.cleanup();
    }
  });

  it('respects Salesman print permissions, generates 80mm/A4 HTML without restricted totals & supports ReceiptPrintModal reprint/share without posting', async () => {
    const { stub: rnStub } = createRnStub();
    const postSuccessHarness = createHookHarness();
    const printHarness = createHookHarness();

    let currentRole = 'salesman';
    let currentPerms = ['billing']; // lacks 'sales'
    const printApiCalls = [];
    const printDialogCalls = [];
    const pdfFileCalls = [];
    const shareCalls = [];
    let simulate403 = false;

    const authMock = {
      useAuth: () => ({
        user: { id: 'u1', role: currentRole, permissions: currentPerms },
        recordActivity: () => {},
      }),
    };

    const helpersLoader = loadTranspiledModule('src/utils/billingHelpers.js');
    const successLoader = loadTranspiledModule('src/components/billing/PostSuccessModal.jsx', {
      mocks: {
        react: postSuccessHarness.reactStub,
        'react-native': rnStub,
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
        '../../hooks/useAuth': authMock,
      },
    });
    const virtualFs = new Map();
    const deletedPaths = [];
    class MockFsFile {
      constructor(...parts) {
        const uri = parts.map((p) => String(p)).join('/').replace(/\/+/g, '/').replace('file:/', 'file:///');
        this.uri = uri.startsWith('file:///') ? uri : parts.join('');
      }
      get exists() {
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
        return virtualFs.get(this.uri) || new Uint8Array(0);
      }
      delete() {
        deletedPaths.push(this.uri);
        virtualFs.delete(this.uri);
      }
    }

    const printLoader = loadTranspiledModule('src/components/billing/ReceiptPrintModal.jsx', {
      mocks: {
        react: printHarness.reactStub,
        'react-native': rnStub,
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
        'expo-print': {
          async printAsync(opts) {
            printDialogCalls.push(opts);
          },
          async printToFileAsync(opts) {
            pdfFileCalls.push(opts);
            const rawUri = 'file:///tmp/Print/invoice-inv-99.pdf';
            virtualFs.set(rawUri, new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52]));
            return { uri: rawUri, numberOfPages: 1 };
          },
        },
        'expo-file-system': {
          File: MockFsFile,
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
        '../../hooks/useAuth': authMock,
        '../../api/billingApi': {
          billingApi: {
            async getInvoicePrintData(invId) {
              printApiCalls.push(invId);
              if (simulate403) {
                const err = new Error('Forbidden');
                err.status = 403;
                throw err;
              }
              return {
                success: true,
                data: {
                  store: { name: 'RetailA2Z Main', gstin: '27ABCDE1234F1Z5', address: 'MG Road' },
                  receiptSettings: {
                    billLayout: '80mm',
                    signatoryName: 'Suresh',
                    terms: 'Goods once sold will not be taken back.',
                  },
                  authorisedSignature: 'data:image/png;base64,AAA',
                  invoice: {
                    id: invId,
                    invoiceNumber: 'INV-2026-88',
                    billType: 'cash',
                    customer: { name: 'Walk-in' },
                    lines: [{ itemName: 'CPVC Tee', quantity: 2, unitType: 'UNIT', rate: 45, amount: 90 }],
                    totals: { subtotal: 76.27, taxBreakup: [{ ratePercent: 18, tax: 13.73 }], total: 90 },
                    payment: { mode: 'CASH', paidAmount: 100, changeReturned: 10 },
                  },
                },
              };
            },
          },
        },
      },
    });

    try {
      const { buildInvoicePrintHtml } = helpersLoader.exports;
      const PostSuccessModal = successLoader.exports.default;
      const ReceiptPrintModal = printLoader.exports.default;

      // 1. HTML formatter keeps 80mm / A4 layout settings & respects backend-stripped Salesman payload
      const a4SalesmanHtml = buildInvoicePrintHtml({
        store: { name: 'Main Store' },
        receiptSettings: { billLayout: 'A4', signatoryName: 'Suresh', terms: 'No returns.' },
        authorisedSignature: 'data:image/png;base64,SIG1',
        invoice: {
          invoiceNumber: 'INV-55',
          lines: [{ itemName: 'Pipe', quantity: 3, unitType: 'UNIT' }],
          totals: { total: 300 },
          payment: { mode: 'CASH', paidAmount: 300 },
        },
      });
      assert.ok(a4SalesmanHtml.includes('size: A4'));
      assert.ok(a4SalesmanHtml.includes('Suresh'));
      assert.ok(a4SalesmanHtml.includes('data:image/png;base64,SIG1'));
      assert.ok(!a4SalesmanHtml.includes('>Rate<'));
      assert.ok(!a4SalesmanHtml.includes('Subtotal'));

      // 2. Salesman WITHOUT 'sales' permission sees restricted PostSuccessModal & ReceiptPrintModal
      postSuccessHarness.mount(PostSuccessModal, {
        visible: true,
        invoice: {
          id: 'inv-88',
          invoiceNumber: 'INV-2026-88',
          settlementStatus: 'settled',
          totals: { total: 90 },
          payment: { mode: 'CASH', paidAmount: 100, changeReturned: 10, balanceAmount: 0 },
        },
        onPrint: () => {},
        onNewBill: () => {},
        onViewDrafts: () => {},
      });
      assert.ok(!textOf(postSuccessHarness.current()).includes('View / Print Receipt'));
      assert.ok(textOf(postSuccessHarness.current()).includes('Sales module permission'));

      printHarness.mount(ReceiptPrintModal, {
        visible: true,
        invoiceId: 'inv-88',
        onClose: () => {},
      });
      await new Promise((r) => setTimeout(r, 10));
      assert.equal(printApiCalls.length, 0, 'Must not call print API when sales permission is absent');
      assert.ok(textOf(printHarness.current()).includes('Receipt access restricted'));

      // 3. Admin WITH 'sales' permission prints (80mm) & shares PDF cleanly without creating any sale
      currentRole = 'admin';
      currentPerms = ['billing', 'sales'];
      postSuccessHarness.rerender({
        visible: true,
        invoice: {
          id: 'inv-88',
          invoiceNumber: 'INV-2026-88',
          settlementStatus: 'settled',
          totals: { total: 90 },
          payment: { mode: 'CASH', paidAmount: 100, changeReturned: 10, balanceAmount: 0 },
        },
        onPrint: () => {},
        onNewBill: () => {},
        onViewDrafts: () => {},
      });
      assert.ok(textOf(postSuccessHarness.current()).includes('View / Print Receipt'));

      printHarness.rerender({
        visible: true,
        invoiceId: 'inv-88',
        onClose: () => {},
      });
      await new Promise((r) => setTimeout(r, 20));
      assert.deepEqual(printApiCalls, ['inv-88']);
      const modalText = textOf(printHarness.current());
      assert.ok(modalText.includes('INV-2026-88'));
      assert.ok(modalText.includes('Suresh'));
      assert.ok(modalText.includes('Goods once sold will not be taken back.'));
      assert.ok(modalText.includes('Bluetooth'));

      await findNodes(
        printHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n).includes('Print (80mm)')
      )[0].props.onPress();
      assert.equal(printDialogCalls.length, 1);
      assert.equal(printDialogCalls[0].width, 226);

      await findNodes(
        printHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n).includes('Share PDF')
      )[0].props.onPress();
      assert.equal(pdfFileCalls.length, 1);
      assert.equal(shareCalls.length, 1);
      assert.equal(shareCalls[0].uri, 'file:///cache/Invoice-INV-2026-88.pdf');
      assert.equal(shareCalls[0].opts.mimeType, 'application/pdf');
      assert.ok(virtualFs.has('file:///cache/Invoice-INV-2026-88.pdf'), 'Must not delete staged PDF prematurely');

      // 4. Backend 403 error handled cleanly without crashing
      simulate403 = true;
      printHarness.rerender({
        visible: true,
        invoiceId: 'inv-forbidden',
        onClose: () => {},
      });
      await new Promise((r) => setTimeout(r, 20));
      assert.ok(textOf(printHarness.current()).includes('You do not have Sales permission'));

      const printSource = fs.readFileSync(
        path.join(APP_ROOT, 'src', 'components', 'billing', 'ReceiptPrintModal.jsx'),
        'utf8'
      );
      assert.ok(!printSource.includes('postDraftBill'));
    } finally {
      printHarness.unmount();
      postSuccessHarness.unmount();
      printLoader.cleanup();
      successLoader.cleanup();
      helpersLoader.cleanup();
    }
  });
});
