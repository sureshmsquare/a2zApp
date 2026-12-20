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
    AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
    BackHandler: { addEventListener: () => ({ remove() {} }) },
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

describe('a2zApp Image Upload Optimization & EntryPanel UX', () => {
  it('uploads small images <= 5 MB unchanged and optimizes oversized landscape, portrait, and low-res PNG images without upscaling', async () => {
    const virtualFs = new Map();
    const manipulateCalls = [];
    const deletedUris = [];
    let attemptCounter = 0;
    let shouldDecodeFail = false;

    const createManipulatorHarness = () => ({
      SaveFormat: { JPEG: 'jpeg', PNG: 'png', WEBP: 'webp' },
      ImageManipulator: {
        manipulate(uri, options) {
          return {
            async renderAsync() {
              if (shouldDecodeFail) {
                throw new Error('Corrupted image data');
              }
              return {
                async saveAsync(saveOptions) {
                  attemptCounter += 1;
                  manipulateCalls.push({ uri, options, saveOptions, attemptCounter });

                  const meta = virtualFs.get(uri) || { width: 4032, height: 3024, stepSizes: [1800000] };
                  const idx = manipulateCalls.filter((c) => c.uri === uri).length - 1;
                  const outSize =
                    meta.stepSizes[Math.min(idx, meta.stepSizes.length - 1)] ?? 1800000;

                  const edgeLimit = options?.maxWidth || options?.maxHeight || Math.max(meta.width, meta.height);
                  const scale = Math.min(1, edgeLimit / Math.max(meta.width, meta.height));
                  const outWidth = Math.max(1, Math.round(meta.width * scale));
                  const outHeight = Math.max(1, Math.round(meta.height * scale));
                  const outUri = `file:///cache/optimized-${attemptCounter}.jpg`;
                  virtualFs.set(outUri, { size: outSize, width: outWidth, height: outHeight });

                  return { uri: outUri, width: outWidth, height: outHeight };
                },
                release() {},
              };
            },
            release() {},
          };
        },
      },
    });

    class MockFile {
      constructor(uri) {
        this.uri = uri;
      }
      get exists() {
        return virtualFs.has(this.uri);
      }
      get size() {
        return virtualFs.get(this.uri)?.size || 0;
      }
      info() {
        return { size: this.size };
      }
      delete() {
        deletedUris.push(this.uri);
        virtualFs.delete(this.uri);
      }
    }

    const loader = loadTranspiledModule('src/utils/imageUploadOptimizer.js', {
      mocks: {
        'expo-image-manipulator': createManipulatorHarness(),
        'expo-file-system': { File: MockFile },
      },
    });

    try {
      const { prepareBillingImageAsset } = loader.exports;

      // 1. Small JPG <= 5 MB passes through completely unchanged
      virtualFs.set('file:///photos/small.jpg', { size: 1450000, width: 1600, height: 1200 });
      const smallResult = await prepareBillingImageAsset({
        uri: 'file:///photos/small.jpg',
        fileName: 'small.jpg',
        mimeType: 'image/jpeg',
        fileSize: 1450000,
        width: 1600,
        height: 1200,
      });
      assert.equal(smallResult.ok, true);
      assert.equal(smallResult.wasOptimized, false);
      assert.equal(smallResult.file.uri, 'file:///photos/small.jpg');
      assert.equal(smallResult.file.name, 'small.jpg');
      assert.equal(manipulateCalls.length, 0);

      // 2. Oversized Landscape 4032x3024 (8.4 MB) starts at 3000px @ 0.90, preserves 4:3 ratio, outputs <= 4.5 MB JPEG
      virtualFs.set('file:///photos/landscape-8mb.jpg', {
        size: 8400000,
        width: 4032,
        height: 3024,
        stepSizes: [2150000],
      });
      const landRes = await prepareBillingImageAsset({
        uri: 'file:///photos/landscape-8mb.jpg',
        fileName: 'IMG_001.PNG',
        mimeType: 'image/png',
        fileSize: 8400000,
        width: 4032,
        height: 3024,
      });
      assert.equal(landRes.ok, true);
      assert.equal(landRes.wasOptimized, true);
      assert.equal(landRes.file.name, 'IMG_001.jpg');
      assert.equal(landRes.file.type, 'image/jpeg');
      assert.equal(landRes.width, 3000);
      assert.equal(landRes.height, 2250);
      assert.equal(landRes.finalSizeBytes, 2150000);
      assert.deepEqual(manipulateCalls[0].options, { maxWidth: 3000, maxHeight: 3000 });
      assert.equal(manipulateCalls[0].saveOptions.compress, 0.9);
      assert.ok(virtualFs.has('file:///photos/landscape-8mb.jpg'), 'Original photo must never be deleted');

      // 3. Oversized Portrait 3024x4032 (7.9 MB) preserves portrait ratio (2250x3000) & progressive bounded retries from ORIGINAL image
      manipulateCalls.length = 0;
      deletedUris.length = 0;
      virtualFs.set('file:///photos/portrait-9mb.jpg', {
        size: 9200000,
        width: 3024,
        height: 4032,
        stepSizes: [5100000, 4800000, 3400000], // Step 1 (0.90) & 2 (0.82) > 4.5 MB -> Step 3 (2600px @ 0.80) fits!
      });
      const portRes = await prepareBillingImageAsset({
        uri: 'file:///photos/portrait-9mb.jpg',
        fileName: 'handwritten bill.jpeg',
        mimeType: 'image/jpeg',
        fileSize: 9200000,
        width: 3024,
        height: 4032,
      });
      assert.equal(portRes.ok, true);
      assert.equal(portRes.attemptsUsed, 3);
      assert.equal(portRes.finalSizeBytes, 3400000);
      assert.equal(portRes.width, 1950);
      assert.equal(portRes.height, 2600);
      assert.equal(portRes.file.name, 'handwritten-bill.jpg');
      // All 3 attempts MUST read from original source URI (never chained)
      assert.deepEqual(
        manipulateCalls.map((c) => c.uri),
        ['file:///photos/portrait-9mb.jpg', 'file:///photos/portrait-9mb.jpg', 'file:///photos/portrait-9mb.jpg']
      );
      // Intermediate failed temp files 1 & 2 cleaned up; original preserved intact
      assert.equal(deletedUris.length, 2);
      assert.ok(!deletedUris.includes('file:///photos/portrait-9mb.jpg'));
      assert.ok(virtualFs.has(portRes.tempUriToCleanup));

      // 4. Lower-res oversized PNG (1800x2400, 6.2 MB) NEVER upscales beyond 2400px
      manipulateCalls.length = 0;
      virtualFs.set('file:///photos/scan-6mb.png', {
        size: 6200000,
        width: 1800,
        height: 2400,
        stepSizes: [1900000],
      });
      const noUpscaleRes = await prepareBillingImageAsset({
        uri: 'file:///photos/scan-6mb.png',
        fileName: 'scan.png',
        mimeType: 'image/png',
        fileSize: 6200000,
        width: 1800,
        height: 2400,
      });
      assert.equal(noUpscaleRes.ok, true);
      assert.equal(manipulateCalls[0].options, undefined, 'Must not pass maxBounds or upscale when longEdge <= 3000px');
      assert.equal(noUpscaleRes.width, 1800);
      assert.equal(noUpscaleRes.height, 2400);

      // 5. Exhausted retries (> 4.5 MB on all 7 bounded steps) cleans all temp files and fails gracefully
      manipulateCalls.length = 0;
      deletedUris.length = 0;
      virtualFs.set('file:///photos/noisy-15mb.png', {
        size: 15000000,
        width: 6000,
        height: 4000,
        stepSizes: [5500000, 5200000, 5000000, 4900000, 4850000, 4800000, 4750000],
      });
      const exhausted = await prepareBillingImageAsset({
        uri: 'file:///photos/noisy-15mb.png',
        fileName: 'noisy.png',
        mimeType: 'image/png',
        fileSize: 15000000,
        width: 6000,
        height: 4000,
      });
      assert.equal(exhausted.ok, false);
      assert.equal(manipulateCalls.length, 7);
      assert.equal(deletedUris.length, 7);
      assert.ok(exhausted.error.includes('4.5 MB'));
      assert.ok(virtualFs.has('file:///photos/noisy-15mb.png'));

      // 6. Native compression exception returns clean error & keeps original intact
      shouldDecodeFail = true;
      const errRes = await prepareBillingImageAsset({
        uri: 'file:///photos/noisy-15mb.png',
        fileName: 'corrupt.jpg',
        mimeType: 'image/jpeg',
        fileSize: 15000000,
      });
      assert.equal(errRes.ok, false);
      assert.ok(errRes.error.includes('Corrupted image data'));
    } finally {
      loader.cleanup();
    }
  });

  it('shows Optimizing image... UX in EntryPanel, disables Extract Items during optimization, enforces 5 MB on PDF/DOCX, offers retake/reselect on failure & cleans temp files', async () => {
    const rnStub = createRnStub();
    const entryHarness = createHookHarness();
    const deletedFiles = [];
    const uploadedFiles = [];
    const tempFiles = new Map();

    let galleryAsset = null;
    let cameraAsset = null;
    let docAsset = null;
    let resolveCompress;
    let failCompression = false;
    let tempSeq = 0;

    class MockFile {
      constructor(uri) {
        this.uri = uri;
      }
      get exists() {
        return tempFiles.has(this.uri);
      }
      get size() {
        return tempFiles.get(this.uri) || 0;
      }
      info() {
        return { size: this.size };
      }
      delete() {
        deletedFiles.push(this.uri);
        tempFiles.delete(this.uri);
      }
    }

    const entryLoader = loadTranspiledModule('src/components/billing/EntryPanel.jsx', {
      mocks: {
        react: entryHarness.reactStub,
        'react-native': rnStub,
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
        'expo-image-picker': {
          requestCameraPermissionsAsync: async () => ({ granted: true }),
          requestMediaLibraryPermissionsAsync: async () => ({ granted: true }),
          launchCameraAsync: async () => ({
            canceled: !cameraAsset,
            assets: cameraAsset ? [cameraAsset] : [],
          }),
          launchImageLibraryAsync: async () => ({
            canceled: !galleryAsset,
            assets: galleryAsset ? [galleryAsset] : [],
          }),
        },
        'expo-document-picker': {
          getDocumentAsync: async () => ({
            canceled: !docAsset,
            assets: docAsset ? [docAsset] : [],
          }),
        },
        'expo-image-manipulator': {
          SaveFormat: { JPEG: 'jpeg', PNG: 'png', WEBP: 'webp' },
          ImageManipulator: {
            manipulate() {
              return {
                async renderAsync() {
                  if (failCompression) {
                    throw new Error('Out of memory optimizing photo');
                  }
                  return {
                    saveAsync() {
                      tempSeq += 1;
                      const outUri = `file:///cache/entry-opt-${tempSeq}.jpg`;
                      tempFiles.set(outUri, 1900000);
                      return new Promise((resolve) => {
                        resolveCompress = () => resolve({ uri: outUri, width: 2250, height: 3000 });
                      });
                    },
                    release() {},
                  };
                },
                release() {},
              };
            },
          },
        },
        'expo-file-system': { File: MockFile },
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
      entryHarness.mount(EntryPanel, {
        onParseLines: async () => ({ success: true }),
        onExtractFromFile: async (file) => {
          uploadedFiles.push(file);
          return { success: true, results: [] };
        },
        onAddItem: async () => ({ success: true }),
        onOpenBarcodeScanner: () => {},
      });

      // Open Upload tab
      findNodes(
        entryHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n).includes('Upload')
      )[0].props.onPress();

      // 1. Oversized Gallery image triggers Optimizing image... WITHOUT showing 5 MB rejection
      galleryAsset = {
        uri: 'file:///dcim/photo-85mb.jpg',
        fileName: 'photo_handwritten.jpg',
        mimeType: 'image/jpeg',
        fileSize: 8912896, // 8.50 MB
        width: 3024,
        height: 4032,
      };
      tempFiles.set('file:///dcim/photo-85mb.jpg', 8912896);

      const pickPromise = findNodes(
        entryHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n).includes('Gallery')
      )[0].props.onPress();
      await new Promise((r) => setTimeout(r, 15));

      const optimizingView = textOf(entryHarness.current());
      assert.ok(optimizingView.includes('Optimizing image...'));
      assert.ok(!optimizingView.includes('5 MB upload limit'));

      const extractDisabledBtn = findNodes(
        entryHarness.current(),
        (n) =>
          n.type === 'Pressable' &&
          n.props.accessibilityLabel === 'Extract items from file'
      )[0];
      assert.equal(extractDisabledBtn.props.disabled, true);

      resolveCompress();
      await pickPromise;

      const readyView = textOf(entryHarness.current());
      assert.ok(readyView.includes('Optimized'));
      assert.ok(readyView.includes('Original: 8.50 MB'));
      assert.ok(readyView.includes('Optimized: 1.81 MB'));

      const extractEnabledBtn = findNodes(
        entryHarness.current(),
        (n) =>
          n.type === 'Pressable' &&
          n.props.accessibilityLabel === 'Extract items from file'
      )[0];
      assert.equal(extractEnabledBtn.props.disabled, false);
      await extractEnabledBtn.props.onPress();

      // Uploaded payload uses optimized URI with JPEG filename & MIME, then deletes temp file
      assert.equal(uploadedFiles.length, 1);
      assert.equal(uploadedFiles[0].uri, 'file:///cache/entry-opt-1.jpg');
      assert.equal(uploadedFiles[0].name, 'photo_handwritten.jpg');
      assert.equal(uploadedFiles[0].type, 'image/jpeg');
      assert.ok(deletedFiles.includes('file:///cache/entry-opt-1.jpg'));
      assert.ok(!deletedFiles.includes('file:///dcim/photo-85mb.jpg'), 'Original gallery file must stay untouched');

      // 2. Oversized PDF (> 5 MB) still rejects strictly with 5 MB validation
      docAsset = {
        uri: 'file:///docs/huge-catalog.pdf',
        name: 'huge-catalog.pdf',
        mimeType: 'application/pdf',
        size: 7200000,
      };
      await findNodes(
        entryHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n).includes('PDF / Doc')
      )[0].props.onPress();
      assert.ok(textOf(entryHarness.current()).includes('5 MB upload limit'));

      // 3. Camera compression failure offers Retake photo & Reselect image options cleanly
      failCompression = true;
      cameraAsset = {
        uri: 'file:///dcim/cam-huge.jpg',
        fileName: 'cam.jpg',
        mimeType: 'image/jpeg',
        fileSize: 9500000,
        width: 4000,
        height: 3000,
      };
      await findNodes(
        entryHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n).includes('Camera')
      )[0].props.onPress();
      const failureText = textOf(entryHarness.current());
      assert.ok(failureText.includes('Out of memory optimizing photo'));
      assert.ok(failureText.includes('Retake photo'));
      assert.ok(failureText.includes('Reselect image'));

      // 4. Unmounting with an optimized temp file deletes temp file safely
      failCompression = false;
      const p2 = findNodes(
        entryHarness.current(),
        (n) => n.type === 'Pressable' && textOf(n).includes('Gallery')
      )[0].props.onPress();
      await new Promise((r) => setTimeout(r, 15));
      resolveCompress();
      await p2;

      entryHarness.unmount();
      assert.ok(deletedFiles.includes('file:///cache/entry-opt-2.jpg'));
      assert.ok(!deletedFiles.includes('file:///dcim/photo-85mb.jpg'));
    } finally {
      entryHarness.unmount();
      entryLoader.cleanup();
    }
  });
});

