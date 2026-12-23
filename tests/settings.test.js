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
    PanResponder: { create: () => ({ panHandlers: {} }) },
    useWindowDimensions: () => ({ width: 390, height: 844 }),
    View: C('View'),
    Text: C('Text'),
    TextInput: C('TextInput'),
    Pressable: C('Pressable'),
    ScrollView: C('ScrollView'),
    KeyboardAvoidingView: C('KeyboardAvoidingView'),
    RefreshControl: C('RefreshControl'),
    Modal: C('Modal'),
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
      SafeAreaProvider: C('SafeAreaProvider'),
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
    'expo-sharing': { isAvailableAsync: async () => false, shareAsync: async () => {} },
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
        constructor(uri) {
          this.uri = uri;
          this.exists = false;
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
      supportedAuthenticationTypesAsync: async () => [],
      authenticateAsync: async () => ({ success: false }),
    },
    '@react-native-async-storage/async-storage': {
      getItem: async () => null,
      setItem: async () => {},
      removeItem: async () => {},
      multiRemove: async () => {},
    },
    ...extraMocks,
  };
}

function createSettingsTestHarness(extraMocks = {}) {
  const fileMocks = createFullMocks(extraMocks);

  const modelMod = loadTranspiledModule('src/utils/settingsModel.js', { mocks: fileMocks });
  const pngMod = modelMod.load('src/utils/settingsPng.js');
  const apiMod = modelMod.load('src/api/settingsApi.js');
  const serviceMod = modelMod.load('src/utils/settingsService.js');

  return {
    model: modelMod.exports,
    png: pngMod,
    api: apiMod,
    service: serviceMod,
    cleanup: () => modelMod.cleanup(),
  };
}

function createSampleStoreDto(overrides = {}) {
  return {
    id: 'store_1',
    name: 'RetailA2Z Main Store',
    legalName: 'RetailA2Z Hardware Pvt Ltd',
    storeCode: 'R2Z01',
    gstin: '27AABCU9603R1ZM',
    address: {
      line1: '123 Main Market Road',
      line2: 'Near Clock Tower',
      pincode: '011001',
      city: 'New Delhi',
      state: 'Delhi',
    },
    phone: '9820112233',
    email: 'store@retaila2z.com',
    currency: 'INR',
    lowStockAlert: 5,
    allowNegativeStock: false,
    taxSettings: { defaultTaxRate: 18, isTaxInclusive: true },
    paymentModes: { cash: true, upi: true, card: true, credit: true },
    notifications: { creditAlerts: true, overdueAlerts: true },
    receiptSettings: { billLayout: '80mm', signatoryName: 'Suresh', terms: 'No returns.' },
    authorisedSignature: null,
    updatedAt: '2026-12-21T06:00:00.000Z',
    ...overrides,
  };
}

describe('Settings API Contracts', () => {
  it('calls exact RetailA2Z_BE endpoints and methods for all settings operations', async () => {
    const calls = [];
    const mockAxios = async (url, opts) => {
      calls.push({ url, ...opts });
      return { success: true, data: {} };
    };
    const fileMocks = {
      './apiClient': { apiRequest: mockAxios },
    };

    const apiHarness = loadTranspiledModule('src/api/settingsApi.js', { mocks: fileMocks });
    try {
      const { settingsApi } = apiHarness.exports;

      await settingsApi.getCompanySettings();
      await settingsApi.updateCompanySettings({ name: 'X' });
      await settingsApi.updatePreferences({ taxSettings: { defaultTaxRate: 0, isTaxInclusive: false } });
      await settingsApi.getReceiptSettings();
      await settingsApi.updateReceiptSettings({ authorisedSignature: null });
      await settingsApi.getStaff();
      await settingsApi.createStaff({ name: 'A', email: 'a@b.com', password: 'Password1', role: 'salesman', permissions: [] });
      await settingsApi.updateStaff('usr/1', { name: 'A2', role: 'admin', permissions: ['billing'] });
      await settingsApi.toggleStaffStatus('usr_2', false);

      assert.deepEqual(
        calls.map((c) => `${c.method} ${c.url}`),
        [
          'GET /settings/company',
          'PUT /settings/company',
          'PUT /settings/preferences',
          'GET /settings/receipt',
          'PUT /settings/receipt',
          'GET /settings/staff',
          'POST /settings/staff',
          'PUT /settings/staff/usr%2F1',
          'PATCH /settings/staff/usr_2/status',
        ]
      );
      assert.deepEqual(calls[8].data, { isActive: false });
      await assert.rejects(
        () => apiHarness.exports.settingsApi.updateStaff('', {}),
        /Staff ID is required/
      );
    } finally {
      apiHarness.cleanup();
    }
  });
});

describe('Settings Domain Model, Validation & Payloads', () => {
  it('maps explicit falsy and zero store values accurately and preserves leading-zero PIN', () => {
    const harness = createSettingsTestHarness();
    try {
      const dto = createSampleStoreDto({
        lowStockAlert: 0,
        allowNegativeStock: false,
        taxSettings: { defaultTaxRate: 0, isTaxInclusive: false },
        paymentModes: { cash: false, upi: false, card: false, credit: false },
        notifications: { creditAlerts: false, overdueAlerts: false },
      });

      const snapshot = harness.model.mapApiStoreToSettingsSnapshot(
        dto,
        [
          { id: 'u1', name: 'Suresh', email: 'admin@a2z.com', role: 'admin', isActive: true, permissions: ['billing', 'settings'] },
          { id: 'u2', name: 'Ravi', email: 'ravi@a2z.com', role: 'salesman', isActive: false, permissions: ['billing'] },
        ],
        { id: 'u1', role: 'admin' }
      );

      assert.equal(snapshot.company.pin, '011001');
      assert.equal(snapshot.tax.gstRate, 0);
      assert.equal(snapshot.tax.taxInclusive, false);
      assert.equal(snapshot.billing.lowStockAlert, 0);
      assert.equal(snapshot.billing.allowNegativeStock, false);
      assert.deepEqual(snapshot.billing.modes, { cash: false, upi: false, card: false, credit: false });
      assert.deepEqual(snapshot.notifications, { creditLimitAlerts: false, overdueAlerts: false });
      assert.equal(snapshot.staff[0].isSelf, true);
      assert.equal(snapshot.staff[1].isSelf, false);
      assert.equal(snapshot.staff[1].active, false);

      const summary = harness.model.summarizeSettings(snapshot);
      assert.equal(summary.tax, '0% GST · Exclusive');
      assert.equal(summary.notifications, 'All alerts turned off');
      assert.equal(summary.staff, '1 active · 2 members');
    } finally {
      harness.cleanup();
    }
  });

  it('validates company, tax (0-100), billing whole numbers, receipt lengths, and staff constraints', () => {
    const harness = createSettingsTestHarness();
    try {
      const { validateCompany, validateTax, validateBilling, validateReceiptStyle, validateStaffDraft, ROLE_OPTIONS } = harness.model;

      // Company validations
      const badComp = validateCompany({ shopName: '', address1: '', pin: '123', phone: '12345', email: 'bad', currency: 'INR' });
      assert.ok(badComp.shopName);
      assert.ok(badComp.address1);
      assert.ok(badComp.pin);
      assert.ok(badComp.phone);
      assert.ok(badComp.email);
      assert.deepEqual(
        validateCompany({ shopName: 'Shop', address1: 'Road 1', pin: '011001', phone: '+91 9820112233', email: 'a@b.com', currency: 'INR' }),
        {}
      );

      // Tax: explicit 0 allowed, >100 or empty rejected
      assert.deepEqual(validateTax({ gstRate: 0, taxInclusive: false }), {});
      assert.deepEqual(validateTax({ gstRate: '100', taxInclusive: true }), {});
      assert.ok(validateTax({ gstRate: '' }).gstRate);
      assert.ok(validateTax({ gstRate: -1 }).gstRate);
      assert.ok(validateTax({ gstRate: 101 }).gstRate);

      // Billing: whole number >=0 allowed, decimal/negative rejected
      assert.deepEqual(validateBilling({ lowStockAlert: 0 }), {});
      assert.ok(validateBilling({ lowStockAlert: 2.5 }).lowStockAlert);
      assert.ok(validateBilling({ lowStockAlert: -1 }).lowStockAlert);
      assert.ok(validateBilling({ lowStockAlert: '' }).lowStockAlert);

      // Receipt limits
      assert.ok(validateReceiptStyle({ signatory: 'x'.repeat(121) }).signatory);
      assert.ok(validateReceiptStyle({ terms: 'y'.repeat(2001) }).terms);
      assert.deepEqual(validateReceiptStyle({ layout: 'A4', signatory: 'Suresh', terms: 'OK' }), {});

      // Staff password min 8 chars on create, skipped on edit
      assert.ok(validateStaffDraft({ name: 'Raj', email: 'r@b.com', password: 'short', role: 'salesman' }, { isEdit: false }).password);
      assert.deepEqual(validateStaffDraft({ name: 'Raj', email: 'r@b.com', password: 'Password@1', role: 'salesman' }, { isEdit: false }), {});
      assert.deepEqual(validateStaffDraft({ name: 'Raj Updated', role: 'collections' }, { isEdit: true }), {});

      // All roles expose all 6 permissions (including admin)
      for (const role of ROLE_OPTIONS) {
        assert.equal(role.permissions.length, 6);
      }
    } finally {
      harness.cleanup();
    }
  });

  it('builds exact backend payloads and detects dirty section/person diffs accurately', () => {
    const harness = createSettingsTestHarness();
    try {
      const {
        buildCompanyPayload,
        buildTaxPreferencesPayload,
        buildBillingPreferencesPayload,
        buildNotificationsPreferencesPayload,
        buildReceiptStylePayload,
        buildUpdateStaffPayload,
        cloneSettingsSnapshot,
        isSectionDirty,
        mapApiStoreToSettingsSnapshot,
      } = harness.model;

      const saved = mapApiStoreToSettingsSnapshot(createSampleStoreDto());
      const draft = cloneSettingsSnapshot(saved);
      assert.equal(isSectionDirty('receipt', saved, draft), false);

      // Signature change alone does not mark Receipt Style dirty (since signature persists immediately)
      draft.receipt.signatureDataUrl = 'data:image/png;base64,iVBORw0KGgo=';
      assert.equal(isSectionDirty('receipt', saved, draft), false);

      draft.receipt.terms = 'Updated terms';
      assert.equal(isSectionDirty('receipt', saved, draft), true);

      assert.deepEqual(buildCompanyPayload({ ...draft.company, pin: '011001' }).address.pincode, '011001');
      assert.deepEqual(buildTaxPreferencesPayload({ gstRate: 0, taxInclusive: false }), {
        taxSettings: { defaultTaxRate: 0, isTaxInclusive: false },
      });
      assert.deepEqual(
        buildBillingPreferencesPayload({ lowStockAlert: '10', allowNegativeStock: true, modes: { cash: true, upi: false, card: false, credit: true } }),
        {
          lowStockAlert: 10,
          allowNegativeStock: true,
          paymentModes: { cash: true, upi: false, card: false, credit: true },
        }
      );
      assert.deepEqual(
        buildNotificationsPreferencesPayload({ creditLimitAlerts: false, overdueAlerts: true }),
        { notifications: { creditAlerts: false, overdueAlerts: true } }
      );
      assert.deepEqual(
        buildReceiptStylePayload({ layout: 'A4', signatory: 'Suresh', terms: 'New' }),
        { receiptSettings: { billLayout: 'A4', signatoryName: 'Suresh', terms: 'New' } }
      );
      // Update staff omits email & password per BE contract
      const updatePayload = buildUpdateStaffPayload({
        name: 'Updated Name',
        email: 'ignored@x.com',
        password: 'ignored',
        role: 'salesman',
        permissions: ['billing', 'inventory', 'billing'],
      });
      assert.deepEqual(updatePayload, {
        name: 'Updated Name',
        role: 'salesman',
        permissions: ['billing', 'inventory'],
      });
    } finally {
      harness.cleanup();
    }
  });
});

describe('Signature Rasterizer, Upload Validation & Immediate Persistence', () => {
  it('rasterizes drawn strokes to valid PNG bytes within 300KB limit and rejects invalid uploads', async () => {
    const harness = createSettingsTestHarness();
    try {
      const dataUrl = harness.png.rasterizeSignatureStrokesToPngDataUrl(
        [{ points: [{ x: 10, y: 20 }, { x: 120, y: 60 }, { x: 200, y: 40 }] }],
        300,
        140,
        { outputWidth: 240, outputHeight: 90 }
      );
      assert.match(dataUrl, /^data:image\/png;base64,/);
      const checked = harness.png.validateSignatureDataUrl(dataUrl);
      assert.equal(checked.valid, true);
      assert.ok(checked.sizeBytes > 100 && checked.sizeBytes < 300 * 1024);

      const decodedHeader = Buffer.from(dataUrl.split(',')[1], 'base64').subarray(0, 8);
      assert.deepEqual([...decodedHeader], [137, 80, 78, 71, 13, 10, 26, 10]);

      // Reject unsupported MIME
      const badType = await harness.png.prepareUploadedSignatureAsset({
        uri: 'file:///notes.pdf',
        mimeType: 'application/pdf',
        fileSize: 500,
      });
      assert.equal(badType.ok, false);
      assert.match(badType.error, /PNG or JPEG/i);

      // Reject > 300KB
      const oversized = await harness.png.prepareUploadedSignatureAsset({
        uri: 'file:///huge.png',
        mimeType: 'image/png',
        fileSize: 310 * 1024,
      });
      assert.equal(oversized.ok, false);
      assert.match(oversized.error, /300KB/i);

      // Accept valid PNG <= 300KB
      const okUpload = await harness.png.prepareUploadedSignatureAsset({
        uri: 'file:///sig.png',
        mimeType: 'image/png',
        fileSize: 120,
        base64: Buffer.from([137, 80, 78, 71]).toString('base64'),
      });
      assert.equal(okUpload.ok, true);
      assert.match(okUpload.dataUrl, /^data:image\/png;base64,/);
    } finally {
      harness.cleanup();
    }
  });

  it('persists signature immediately & handles refresh failure after staff create without re-POST', async () => {
    const harness = createSettingsTestHarness();
    try {
      const apiCalls = [];
      let staffGetCount = 0;

      const mockApi = {
        async getCompanySettings() {
          apiCalls.push('getCompany');
          return { success: true, data: createSampleStoreDto() };
        },
        async getStaff() {
          apiCalls.push('getStaff');
          staffGetCount += 1;
          if (staffGetCount === 3) {
            throw new Error('Temporary network hiccup on refresh');
          }
          return {
            success: true,
            data: [
              { id: 'admin_1', name: 'Suresh', email: 's@a2z.com', role: 'admin', isActive: true, permissions: ['billing', 'settings'] },
            ],
          };
        },
        async updateReceiptSettings(payload) {
          apiCalls.push(['updateReceipt', payload]);
          return {
            success: true,
            data: createSampleStoreDto({ authorisedSignature: payload.authorisedSignature }),
          };
        },
        async createStaff(payload) {
          apiCalls.push(['createStaff', payload]);
          return {
            success: true,
            data: { id: 'staff_new', ...payload, isActive: true },
          };
        },
        async toggleStaffStatus() {
          apiCalls.push('toggleStatus');
          return { success: true, data: {} };
        },
      };

      const service = harness.service.createSettingsService({ api: mockApi });

      // Stale store guard
      await assert.rejects(
        () => service.load({ currentUser: { id: 'admin_1' }, expectedStoreId: 'other_store' }),
        (err) => Boolean(err.isStaleStore)
      );

      // Load valid store
      const loaded = await service.load({ currentUser: { id: 'admin_1' }, expectedStoreId: 'store_1' });
      assert.equal(loaded.company.shopName, 'RetailA2Z Main Store');

      // Save signature then remove signature immediately
      const sigRes = await service.saveSignature('data:image/png;base64,iVBORw0KGgo=');
      assert.equal(sigRes.signatureDataUrl, 'data:image/png;base64,iVBORw0KGgo=');
      const rmRes = await service.saveSignature(null);
      assert.equal(rmRes.signatureDataUrl, null);

      // Staff create succeeds while refresh GET fails -> must return savedMember + refreshWarning
      const createRes = await service.saveStaffMember(
        { name: 'Kiran', email: 'kiran@a2z.com', password: 'Password@1', role: 'salesman', permissions: ['billing'] },
        { currentUser: { id: 'admin_1' } }
      );
      assert.equal(createRes.savedMember.id, 'staff_new');
      assert.match(createRes.refreshWarning, /Temporary network hiccup/i);

      // Self-deactivation blocked locally without calling backend
      await assert.rejects(
        () =>
          service.toggleStaffStatus(
            { id: 'admin_1', name: 'Suresh', active: true, isSelf: true },
            { currentUser: { id: 'admin_1' } }
          ),
        /cannot deactivate your own account/i
      );
      assert.ok(!apiCalls.includes('toggleStatus'));
    } finally {
      harness.cleanup();
    }
  });
});

describe('SettingsScreen & AuthContext App Integration Smoke Check', () => {
  it('loads App.js, SettingsScreen, and AuthContext cleanly with syncSelectedStoreDetails', () => {
    const mocks = createFullMocks();

    const appHarness = loadTranspiledModule('App.js', { mocks });
    try {
      assert.equal(typeof appHarness.exports.default, 'function');
      const settingsMod = appHarness.load('src/screens/SettingsScreen.jsx');
      assert.equal(typeof settingsMod.default, 'function');
      const authMod = appHarness.load('src/context/AuthContext.jsx');
      assert.equal(typeof authMod.AuthProvider, 'function');
      assert.equal(typeof authMod.useAuth, 'function');
    } finally {
      appHarness.cleanup();
    }
  });
});
