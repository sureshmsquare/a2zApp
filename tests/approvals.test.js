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

describe('approvalsApi contracts', () => {
  it('calls exact backend approval endpoints and rejects empty IDs', async () => {
    const calls = [];
    const { exports: apiMod, cleanup } = loadTranspiledModule('src/api/approvalsApi.js', {
      mocks: {
        './apiClient': {
          apiRequest: async (url, opts) => {
            calls.push({ url, opts });
            return { success: true };
          },
        },
      },
    });
    const api = apiMod.approvalsApi;
    try {
    const signal = new AbortController().signal;

    await api.getPendingCounts({ signal });
    await api.listDiscounts({ page: 2, limit: 15, status: 'pending' }, { signal });
    await api.getDiscountById('disc/1', { signal });
    await api.decideDiscount('disc-1', { decision: 'approved', approvedAmountPaise: 5000 });
    await api.listCreditOverrides({ page: 1, limit: 10, status: 'all' });
    await api.getCreditOverrideById('cred-9');
    await api.decideCreditOverride('cred-9', { decision: 'rejected', decisionReason: 'Too risky' });

    assert.equal(calls.length, 7);
    assert.deepEqual(calls[0], { url: '/approvals/pending-counts', opts: { signal, method: 'GET' } });
    assert.deepEqual(calls[1], {
      url: '/approvals/discounts',
      opts: { signal, method: 'GET', params: { page: 2, limit: 15, status: 'pending' } },
    });
    assert.equal(calls[2].url, '/approvals/discounts/disc%2F1');
    assert.equal(calls[3].url, '/approvals/discounts/disc-1/decide');
    assert.equal(calls[3].opts.method, 'POST');
    assert.equal(calls[4].url, '/approvals/credit-overrides');
    assert.equal(calls[5].url, '/approvals/credit-overrides/cred-9');
    assert.equal(calls[6].url, '/approvals/credit-overrides/cred-9/decide');

    await assert.rejects(() => api.getDiscountById('  '), /required/);
    await assert.rejects(() => api.decideCreditOverride(''), /required/);
    } finally {
      cleanup();
    }
  });
});

describe('approvalsModel currency, permissions, normalization and validations', () => {
  it('formats paise safely in Indian currency grouping and rejects floats/null', () => {
    const { exports: m, cleanup } = loadTranspiledModule('src/utils/approvalsModel.js');
    try {
      assert.equal(m.money(0), '₹0.00');
      assert.equal(m.money(123456), '₹1,234.56');
      assert.equal(m.money(12345678), '₹1,23,456.78');
      assert.equal(m.money(-2500), '−₹25.00');
      assert.equal(m.money(12.5), '—');
      assert.equal(m.money(null), '—');
      assert.equal(m.money(undefined), '—');

      assert.equal(m.parseRupeesToPaise('150.5'), 15050);
      assert.equal(m.parseRupeesToPaise('0'), 0);
      assert.equal(m.parseRupeesToPaise('150.555'), null);
      assert.equal(m.parseRupeesToPaise('-10'), null);
      assert.equal(m.computePercentFromPaise(5000, 20000), 25);
      assert.equal(m.computePaiseFromPercent(12.5, 20000), 2500);
    } finally {
      cleanup();
    }
  });

  it('enforces admin-only role access regardless of salesman permission strings', () => {
    const { exports: m, cleanup } = loadTranspiledModule('src/utils/approvalsModel.js');
    try {
      assert.equal(m.canAccessApprovals({ role: 'admin' }), true);
      assert.deepEqual(m.getAllowedApprovalTypes({ role: 'admin' }), ['discount', 'credit']);

      assert.equal(
        m.canAccessApprovals({ role: 'salesman', permissions: ['billing', 'approvals'] }),
        false
      );
      assert.deepEqual(m.getAllowedApprovalTypes({ role: 'collections' }), []);
    } finally {
      cleanup();
    }
  });

  it('normalizes Discount & Credit DTOs cleanly without conflating over-limit, credit limit, and bill value', () => {
    const { exports: m, cleanup } = loadTranspiledModule('src/utils/approvalsModel.js');
    try {
      const disc = m.normalizeDiscountRow(
        {
          id: 'd1',
          status: 'pending',
          requestedAt: '2026-12-21T08:00:00Z',
          reason: 'Regular bulk buyer',
          requestedAmountPaise: 50000,
          requestedPercent: 10,
          eligibleValuePaise: 500000,
          billTotalAtRequestPaise: 550000,
          draft: {
            id: 'dr1',
            draftNumber: 'DFT-101',
            billType: 'cash',
            totalPaise: 550000,
            customer: 'Ramesh Traders',
            customerMobile: '9876543210',
            version: 4,
            lines: [
              {
                lineId: 'l1',
                productCode: 'CPVC-20',
                itemName: 'CPVC Pipe 20mm',
                quantity: 5,
                unitLabel: 'PCS',
                rateSnapshotPaise: 100000,
                amountPaise: 500000,
                taxRatePercent: 18,
              },
            ],
          },
        },
        'store-1',
        { fallbackStaff: 'Amit Sales', canDecide: true }
      );

      assert.equal(disc.id, 'd1');
      assert.equal(disc.staff, 'Amit Sales');
      assert.equal(disc.requestedPaise, 50000);
      assert.equal(disc.eligibleValuePaise, 500000);
      assert.equal(disc.billPaise, 550000);
      assert.equal(disc.rateText, '10%');
      assert.equal(disc.lines.length, 1);
      assert.equal(m.allowed(disc, 'approve'), true);
      assert.equal(m.allowed(disc, 'reject'), true);

      const credit = m.normalizeCreditRow(
        {
          id: 'c1',
          status: 'expired',
          requestedAt: '2026-12-21T08:15:00Z',
          ruleTriggered: 'credit_limit_exceeded',
          reason: 'Urgent site delivery',
          requestedBy: { id: 'u2', name: 'Vikas', role: 'salesman' },
          customer: {
            id: 'cu1',
            code: 'CUST-07',
            name: 'Patel Infra',
            mobile: '9988776655',
            creditDays: 30,
          },
          invoiceContext: {
            currentOutstandingPaise: 4000000,
            creditLimitPaise: 5000000,
            overduePaise: 500000,
            oldestOverdueDays: 12,
            proposedSalePaise: 2000000,
            projectedExposurePaise: 6000000,
          },
          draftSummary: {
            id: 'dr2',
            draftNumber: 'DFT-109',
            billType: 'credit',
            totalPaise: 2000000,
            version: 2,
          },
        },
        'store-1'
      );

      assert.equal(credit.status, 'expired');
      assert.equal(credit.requestedPaise, 6000000); // Projected exposure
      assert.equal(credit.billPaise, 2000000); // Proposed bill
      assert.equal(credit.invoiceContext.creditLimitPaise, 5000000);
      assert.equal(credit.invoiceContext.overLimitPaise, 1000000);
      assert.equal(credit.invoiceContext.exposurePercent, 120);
      assert.equal(credit.ruleLabel, 'Credit Limit');
      assert.equal(m.allowed(credit, 'approve'), false); // non-pending
      assert.equal(m.allowed(credit, 'reject'), false);
    } finally {
      cleanup();
    }
  });

  it('validates Discount Approve amounts/percents and 3..500 char Rejection reasons', () => {
    const { exports: m, cleanup } = loadTranspiledModule('src/utils/approvalsModel.js');
    try {
      const pendingDisc = m.normalizeDiscountRow(
        {
          id: 'd2',
          status: 'pending',
          requestedAmountPaise: 5000,
          requestedPercent: 5,
          eligibleValuePaise: 100000,
          draft: { draftNumber: 'DFT-12', totalPaise: 118000, version: 1 },
        },
        's1'
      );

      assert.match(
        m.validateDiscountApproval(pendingDisc, { approvedAmountPaise: 0 }),
        /greater than ₹0\.00/
      );
      assert.match(
        m.validateDiscountApproval(pendingDisc, { approvedAmountPaise: 120000 }),
        /cannot exceed eligible bill value/
      );
      assert.match(
        m.validateDiscountApproval(pendingDisc, { approvedAmountPaise: 5000, approvedPercent: 105 }),
        /0\.01% and 100%/
      );
      assert.equal(
        m.validateDiscountApproval(pendingDisc, { approvedAmountPaise: 8000, approvedPercent: 8 }),
        ''
      );

      const amtCmd = m.command(pendingDisc, 'approve', {
        approvedAmountPaise: 7500,
        approvedPercent: 7.5,
        discountEditMode: 'amount',
        note: 'Approved by admin',
      });
      assert.deepEqual(amtCmd, {
        storeId: 's1',
        id: 'd2',
        type: 'discount',
        action: 'approve',
        decision: 'approved',
        version: 1,
        decisionReason: 'Approved by admin',
        approvedAmountPaise: 7500,
      });

      const pctCmd = m.command(pendingDisc, 'approve', {
        approvedAmountPaise: 7500,
        approvedPercent: 7.5,
        discountEditMode: 'percent',
      });
      assert.equal(pctCmd.approvedPercent, 7.5);
      assert.equal(pctCmd.approvedAmountPaise, undefined);

      assert.match(m.noteError(pendingDisc, 'reject', ''), /Enter a reason/);
      assert.match(m.noteError(pendingDisc, 'reject', 'no'), /at least 3 characters/);
      assert.match(m.noteError(pendingDisc, 'reject', 'x'.repeat(501)), /up to 500 characters/);
      assert.equal(m.noteError(pendingDisc, 'reject', 'Too high'), '');
    } finally {
      cleanup();
    }
  });
});

describe('approvalsService search, conflict detection & decision workflow', () => {
  it('scans full collection across pages during search instead of filtering a single server page', async () => {
    const page1Items = [
      {
        id: 'd1',
        status: 'pending',
        requestedAt: '2026-12-21T08:00:00Z',
        requestedAmountPaise: 1000,
        eligibleValuePaise: 10000,
        draftSummary: { draftNumber: 'DFT-001', customer: 'Alpha Co', version: 1, totalPaise: 10000 },
      },
    ];
    const page2Items = [
      {
        id: 'd2',
        status: 'pending',
        requestedAt: '2026-12-21T09:00:00Z',
        requestedAmountPaise: 2000,
        eligibleValuePaise: 20000,
        draftSummary: {
          draftNumber: 'DFT-099',
          customer: 'Zeta Target',
          customerMobile: '9999900000',
          version: 1,
          totalPaise: 20000,
          owner: 'Suresh',
        },
      },
    ];

    const listCalls = [];
    const mockApi = {
      listDiscounts: async (params) => {
        listCalls.push(params);
        if (params.page === 1) {
          return {
            success: true,
            data: page1Items,
            pagination: { page: 1, limit: params.limit, total: 2, totalPages: 2, hasNext: true },
          };
        }
        return {
          success: true,
          data: page2Items,
          pagination: { page: 2, limit: params.limit, total: 2, totalPages: 2, hasNext: false },
        };
      },
    };

    const { exports: modelMod, cleanup: c1 } = loadTranspiledModule('src/utils/approvalsModel.js');
    const { exports: svcMod, cleanup: c2 } = loadTranspiledModule('src/utils/approvalsService.js', {
      mocks: {
        '../api/approvalsApi': { approvalsApi: mockApi },
      },
    });
    try {
      const svc = svcMod.createApprovalsService({ api: mockApi });
      const res = await svc.list({
        storeId: 's1',
        type: 'discount',
        status: 'pending',
        search: '9999900000',
        page: 1,
        size: 10,
      });
      modelMod.checkPage(res, { storeId: 's1', type: 'discount', status: 'pending', size: 10 });
      assert.equal(listCalls.length, 2);
      assert.equal(res.total, 1);
      assert.equal(res.rows[0].id, 'd2');
      assert.equal(res.rows[0].staff, 'Suresh');
    } finally {
      c1();
      c2();
    }
  });

  it('detects stale detail changes before decide, avoids retries on 409/network errors, and confirms via follow-up detail', async () => {
    const { exports: m, cleanup: c1 } = loadTranspiledModule('src/utils/approvalsModel.js');
    const { exports: svcMod, cleanup: c2 } = loadTranspiledModule('src/utils/approvalsService.js', {
      mocks: {
        '../api/approvalsApi': { approvalsApi: {} },
      },
    });
    try {
      const baseDto = {
        id: 'cr1',
        status: 'pending',
        requestedAt: '2026-12-21T07:00:00Z',
        ruleTriggered: 'overdue_present',
        reason: 'Customer paying tomorrow',
        requestedBy: { id: 'u1', name: 'Neha' },
        customer: { id: 'c1', code: 'C01', name: 'Shree Builders', mobile: '9123456780' },
        invoiceContext: {
          currentOutstandingPaise: 100000,
          creditLimitPaise: 200000,
          overduePaise: 25000,
          oldestOverdueDays: 6,
          proposedSalePaise: 50000,
          projectedExposurePaise: 150000,
        },
        draft: { id: 'df1', draftNumber: 'DFT-50', billType: 'credit', totalPaise: 50000, version: 3, lines: [] },
      };

      const initialRow = m.normalizeCreditRow(baseDto, 's1');

      // Case 1: Detail version drifted before decide
      let decideCalls = 0;
      const staleResult = await m.submitDecision({
        service: {
          detail: async () => m.normalizeCreditRow({ ...baseDto, draft: { ...baseDto.draft, version: 4 } }, 's1'),
          decide: async () => {
            decideCalls += 1;
            return null;
          },
        },
        row: initialRow,
        action: 'approve',
      });
      assert.equal(decideCalls, 0);
      assert.equal(staleResult.changed.version, 4);

      // Case 2: Successful single decide verified via post-decide detail fetch
      let postCalls = 0;
      let detailCalls = 0;
      const svc = svcMod.createApprovalsService({
        api: {
          getCreditOverrideById: async () => {
            detailCalls += 1;
            return {
              data:
                postCalls === 0
                  ? baseDto
                  : {
                      ...baseDto,
                      status: 'approved',
                      decidedAt: '2026-12-21T07:05:00Z',
                      decidedBy: { id: 'admin1', name: 'Suresh', role: 'admin' },
                      decisionReason: 'Approved on promise',
                    },
            };
          },
          decideCreditOverride: async () => {
            postCalls += 1;
            return { success: true, request: { _id: 'cr1', status: 'approved' } };
          },
        },
      });

      const ok = await m.submitDecision({
        service: svc,
        row: initialRow,
        action: 'approve',
        note: 'Approved on promise',
      });
      assert.equal(postCalls, 1);
      assert.equal(detailCalls, 2); // pre-flight detail + post-decide verification detail
      assert.equal(ok.result.status, 'approved');
      assert.equal(ok.result.decision.staff, 'Suresh');

      // Case 3: HTTP 409 conflict is classified cleanly and NOT retried
      let conflictPosts = 0;
      const svc409 = svcMod.createApprovalsService({
        api: {
          getCreditOverrideById: async () => ({ data: baseDto }),
          decideCreditOverride: async () => {
            conflictPosts += 1;
            const e = new Error('Conflict');
            e.response = {
              status: 409,
              data: { code: 'DRAFT_CHANGED', message: 'Draft modified while reviewing' },
            };
            throw e;
          },
        },
      });
      await assert.rejects(
        () => m.submitDecision({ service: svc409, row: initialRow, action: 'approve' }),
        (err) => err.status === 409 && err.code === 'DRAFT_CHANGED'
      );
      assert.equal(conflictPosts, 1);
    } finally {
      c1();
      c2();
    }
  });
});

describe('Approvals assets, UI modules and App integration transpile checks', () => {
  it('bundles local artwork assets and transpiles App + Approvals + Dashboard modules cleanly', () => {
    assert.equal(fs.existsSync(path.join(APP_ROOT, 'assets/approvals-discount.png')), true);
    assert.equal(fs.existsSync(path.join(APP_ROOT, 'assets/approvals-credit.png')), true);

    const { exports: appMod, load, cleanup } = loadTranspiledModule('App.js', {
      mocks: createFullMocks(),
    });
    try {
      assert.equal(typeof appMod.default, 'function');
      assert.equal(typeof load('src/screens/ApprovalsScreen.jsx').default, 'function');
      assert.equal(typeof load('src/components/approvals/ApprovalsUi.jsx').ApprovalsStickyBar, 'function');
      assert.equal(typeof load('src/components/approvals/ApprovalsQueueControls.jsx').Controls, 'function');
      assert.equal(typeof load('src/components/approvals/ApprovalReviewView.jsx').ApprovalReviewView, 'function');
      assert.equal(typeof load('src/screens/DashboardScreen.jsx').default, 'function');

      const appSrc = fs.readFileSync(path.join(APP_ROOT, 'App.js'), 'utf8');
      assert.match(appSrc, /resolvedScreen === 'approvals'/);
      assert.match(appSrc, /<ApprovalsStickyBar/);
    } finally {
      cleanup();
    }
  });
});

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
      if (String(node.type) === 'Symbol(react.fragment)' || sym && node.type === React.Fragment) {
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
          if (s?.kind === 'effect' && typeof s.cleanup === 'function') {
            s.cleanup();
          }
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
      if (depth > 50) {
        throw new Error('Maximum update depth exceeded');
      }
      dirty = false;
      commitOnce();
    } while (dirty);
    return depth;
  }

  async function settle(rounds = 6) {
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
      rootElement = null;
      dirty = true;
      flushSync();
    },
    getTree: () => rootTree,
    getInstances: () => instances,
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

describe('useLeaveGuard and real-mount App -> Approvals render loop regression', () => {
  it('keeps registerLeaveGuard stable across renders and only clears matching registration', () => {
    const { exports: hookMod, cleanup } = loadTranspiledModule('src/hooks/useLeaveGuard.js');
    try {
      const mounter = createReactTreeMounter();
      const seenRegistrars = [];
      let latestApi = null;

      function Host({ tick }) {
        const api = hookMod.useLeaveGuard();
        latestApi = api;
        seenRegistrars.push(api.registerLeaveGuard);
        return { type: 'Host', props: { tick } };
      }

      const React = require('react');
      mounter.mount(React.createElement(Host, { tick: 1 }));
      mounter.update(React.createElement(Host, { tick: 2 }));
      assert.equal(seenRegistrars.length, 2);
      assert.equal(seenRegistrars[0], seenRegistrars[1]);

      const calls = [];
      const guardA = (go) => {
        calls.push('A');
        go();
      };
      const guardB = (go) => {
        calls.push('B');
        go();
      };

      const unsubA = latestApi.registerLeaveGuard(guardA);
      const unsubB = latestApi.registerLeaveGuard(guardB);
      // Stale cleanup of guardA must NOT erase newer guardB
      unsubA();
      latestApi.requestLeave(() => calls.push('go'));
      assert.deepEqual(calls, ['B', 'go']);

      unsubB();
      calls.length = 0;
      latestApi.requestLeave(() => calls.push('direct'));
      assert.deepEqual(calls, ['direct']);
      mounter.unmount();
    } finally {
      cleanup();
    }
  });

  it('opens Approvals from Dashboard without Maximum update depth exceeded, settles without extra fetches, exercises filters/tabs/details and Settings guard', async () => {
    const React = require('react');
    const apiLog = [];

    const discountItem = {
      id: 'disc-101',
      status: 'pending',
      requestedAt: '2026-12-21T08:00:00Z',
      reason: 'Festival order discount',
      requestedAmountPaise: 50000,
      requestedPercent: 10,
      eligibleValuePaise: 500000,
      billTotalAtRequestPaise: 550000,
      draftSummary: {
        id: 'd101',
        draftNumber: 'DFT-101',
        billType: 'cash',
        totalPaise: 550000,
        lineCount: 1,
        owner: 'Amit Sales',
        customer: 'Sharma Hardware',
        customerMobile: '9876543210',
        version: 2,
      },
      draft: {
        id: 'd101',
        draftNumber: 'DFT-101',
        billType: 'cash',
        totalPaise: 550000,
        customer: 'Sharma Hardware',
        customerMobile: '9876543210',
        version: 2,
        lines: [
          {
            lineId: 'l1',
            productCode: 'P-1',
            itemName: 'CPVC Pipe 25mm',
            quantity: 5,
            unitLabel: 'PCS',
            rateSnapshotPaise: 100000,
            amountPaise: 500000,
            taxRatePercent: 18,
          },
        ],
      },
    };

    const creditItem = {
      id: 'cred-202',
      status: 'pending',
      requestedAt: '2026-12-21T08:15:00Z',
      ruleTriggered: 'credit_limit_exceeded',
      reason: 'Trusted regular contractor',
      requestedBy: { id: 'u2', name: 'Neha', role: 'salesman' },
      customer: {
        id: 'cust-1',
        code: 'C-01',
        name: 'Metro Builders',
        mobile: '9988776655',
        creditDays: 30,
      },
      invoiceContext: {
        currentOutstandingPaise: 400000,
        creditLimitPaise: 500000,
        overduePaise: 0,
        oldestOverdueDays: 0,
        proposedSalePaise: 200000,
        projectedExposurePaise: 600000,
      },
      draftSummary: {
        id: 'd202',
        draftNumber: 'DFT-202',
        billType: 'credit',
        totalPaise: 200000,
        version: 3,
      },
      draft: {
        id: 'd202',
        draftNumber: 'DFT-202',
        billType: 'credit',
        totalPaise: 200000,
        version: 3,
        lines: [],
      },
    };

    const mockApiClient = {
      apiRequest: async (url, opts = {}) => {
        apiLog.push({ url, method: opts.method || 'GET', params: opts.params || null });
        if (url === '/approvals/pending-counts') {
          return {
            success: true,
            pendingCount: 2,
            pendingTotal: 2,
            pendingDiscounts: 1,
            pendingCreditOverrides: 1,
          };
        }
        if (url === '/approvals/discounts') {
          const st = opts.params?.status || 'pending';
          const rows = st === 'pending' || st === 'all' ? [discountItem] : [];
          return {
            success: true,
            data: rows,
            pagination: { page: 1, limit: opts.params?.limit || 15, total: rows.length, totalPages: 1 },
          };
        }
        if (url === '/approvals/discounts/disc-101') {
          return { success: true, data: discountItem };
        }
        if (url === '/approvals/credit-overrides') {
          const st = opts.params?.status || 'pending';
          const rows = st === 'pending' || st === 'all' ? [creditItem] : [];
          return {
            success: true,
            data: rows,
            pagination: { page: 1, limit: opts.params?.limit || 15, total: rows.length, totalPages: 1 },
          };
        }
        if (url === '/approvals/credit-overrides/cred-202') {
          return { success: true, data: creditItem };
        }
        if (url === '/settings/company') {
          return {
            success: true,
            data: {
              id: 'store-1',
              name: 'RetailA2Z Main Store',
              shopName: 'RetailA2Z Main Store',
              legalName: 'RetailA2Z Pvt Ltd',
              addressLine1: '12 MG Road',
              city: 'Pune',
              state: 'Maharashtra',
              pincode: '411001',
              phone: '9876543210',
              email: 'store@retaila2z.test',
              currency: 'INR',
              lowStockAlert: 5,
              allowNegativeStock: false,
              taxSettings: { defaultTaxRate: 18, isTaxInclusive: true },
              paymentModes: { cash: true, upi: true, card: true, credit: true },
              notifications: { creditAlerts: true, overdueAlerts: true },
            },
          };
        }
        if (url === '/settings/receipt') {
          return {
            success: true,
            data: {
              receiptSettings: { billLayout: '80mm', signatoryName: 'Suresh', terms: '' },
              authorisedSignature: null,
            },
          };
        }
        if (url === '/settings/staff') {
          return { success: true, data: [] };
        }
        throw new Error(`Unexpected API call in test: ${opts.method || 'GET'} ${url}`);
      },
    };

    const noop = () => {};
    const authValue = {
      loading: false,
      isAuthenticated: true,
      isBiometricLocked: false,
      user: { id: 'admin-1', name: 'Suresh Admin', role: 'admin', permissions: [] },
      role: 'admin',
      stores: [{ id: 'store-1', name: 'RetailA2Z Main Store', timezone: 'Asia/Kolkata' }],
      selectedStore: { id: 'store-1', name: 'RetailA2Z Main Store', timezone: 'Asia/Kolkata' },
      selectStore: async () => {},
      syncSelectedStoreDetails: noop,
      recordActivity: noop,
    };

    const { exports: appMod, cleanup } = loadTranspiledModule('App.js', {
      mocks: {
        ...createFullMocks({
          'react-native-safe-area-context': {
            SafeAreaProvider: ({ children }) => children,
            useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
          },
          './src/components/ActivityTracker': function ActivityTrackerMock({ children }) {
            return children;
          },
        }),
        [path.resolve(APP_ROOT, 'src/hooks/useAuth.js')]: {
          useAuth: () => authValue,
        },
        [path.resolve(APP_ROOT, 'src/context/AuthContext.jsx')]: {
          AuthProvider: ({ children }) => children,
        },
        [path.resolve(APP_ROOT, 'src/api/apiClient.js')]: mockApiClient,
      },
    });

    const mounter = createReactTreeMounter();
    const AppComponent = appMod.default;
    const findPressables = (label) =>
      findNodes(
        mounter.getTree(),
        (n) =>
          (n.type === 'Pressable' || typeof n.props?.onPress === 'function') &&
          (n.props?.accessibilityLabel === label || extractText(n).includes(label))
      );

    try {
      // Wrapper component allowing parent rerenders without changing App props
      function TestHost({ parentTick }) {
        return React.createElement(AppComponent, { key: 'app', 'data-tick': parentTick });
      }

      // 1. Mount App -> starts on Dashboard
      mounter.mount(React.createElement(TestHost, { parentTick: 0 }));
      await mounter.settle();

      assert.equal(apiLog.filter((c) => c.url === '/approvals/pending-counts').length, 1);

      // 2. Navigate Home -> Workspace -> Approvals
      const approvalsRow = findPressables('Approvals').find((n) =>
        extractText(n).includes('Review pending')
      );
      assert.ok(approvalsRow, 'Dashboard should display Workspace Approvals row');
      apiLog.length = 0;
      approvalsRow.props.onPress();

      const depthAfterOpen = mounter.flushSync();
      assert.ok(depthAfterOpen <= 10, `Opening Approvals should settle quickly (got depth ${depthAfterOpen})`);
      await mounter.settle();

      const afterOpenDiscounts = apiLog.filter((c) => c.url === '/approvals/discounts');
      assert.equal(afterOpenDiscounts.length, 1, 'Should fetch Bill Discounts exactly once on open');
      assert.ok(extractText(mounter.getTree()).includes('Sharma Hardware'));

      // 3. Rerender parent without changing inputs/filters -> NO extra fetch or depth explosion
      const countBeforeRerender = apiLog.length;
      const rerenderDepth = mounter.update(React.createElement(TestHost, { parentTick: 1 }));
      await mounter.settle();
      assert.ok(rerenderDepth <= 3, `Unchanged parent rerender depth should be <=3 (got ${rerenderDepth})`);
      assert.equal(apiLog.length, countBeforeRerender, 'Parent rerender must not refetch Approvals API');

      // 4. Exercise Status filter pills (Approved -> Rejected -> All -> Pending)
      apiLog.length = 0;
      findPressables('Approved')[0].props.onPress();
      mounter.flushSync();
      await mounter.settle();
      assert.equal(apiLog.find((c) => c.url === '/approvals/discounts')?.params?.status, 'approved');

      apiLog.length = 0;
      findPressables('All requests')[0].props.onPress();
      mounter.flushSync();
      await mounter.settle();
      assert.equal(apiLog.find((c) => c.url === '/approvals/discounts')?.params?.status, 'all');

      apiLog.length = 0;
      findPressables('Pending')[0].props.onPress();
      mounter.flushSync();
      await mounter.settle();
      assert.equal(apiLog.find((c) => c.url === '/approvals/discounts')?.params?.status, 'pending');

      // 5. Switch to Credit Overrides tab and back to Bill Discounts
      apiLog.length = 0;
      findPressables('Credit Overrides')[0].props.onPress();
      mounter.flushSync();
      await mounter.settle();
      assert.equal(apiLog.filter((c) => c.url === '/approvals/credit-overrides').length, 1);
      assert.ok(extractText(mounter.getTree()).includes('Metro Builders'));

      apiLog.length = 0;
      findPressables('Bill Discounts')[0].props.onPress();
      mounter.flushSync();
      await mounter.settle();
      assert.equal(apiLog.filter((c) => c.url === '/approvals/discounts').length, 1);

      // 6. Open Details -> stage Approve -> Cancel -> Go back to queue cleanly
      apiLog.length = 0;
      findPressables('View DFT-101 for Sharma Hardware')[0].props.onPress();
      mounter.flushSync();
      await mounter.settle();
      assert.equal(apiLog.filter((c) => c.url === '/approvals/discounts/disc-101').length, 1);
      assert.ok(extractText(mounter.getTree()).includes('CPVC Pipe 25mm'));

      findPressables('Approve').find((n) => n.props?.accessibilityLabel === 'Approve').props.onPress();
      mounter.flushSync();
      assert.ok(extractText(mounter.getTree()).includes('Confirm approval'));

      findPressables('Cancel').find((n) => n.props?.accessibilityLabel === 'Cancel').props.onPress();
      mounter.flushSync();
      assert.ok(extractText(mounter.getTree()).includes('Request details'));

      findPressables('Go back').find((n) => n.props?.accessibilityLabel === 'Go back').props.onPress();
      mounter.flushSync();
      await mounter.settle();
      assert.equal(apiLog.filter((c) => c.method === 'POST').length, 0, 'Must never POST real approvals');
      assert.ok(extractText(mounter.getTree()).includes('Bill Discounts'));

      // 7. Navigate to Settings -> make dirty Company edit -> verify shared useLeaveGuard blocks leaving -> Discard -> reopen Approvals cleanly
      const settingsTab = findNodes(
        mounter.getTree(),
        (n) => n.props?.accessibilityRole === 'tab' && extractText(n).includes('Settings')
      )[0];
      assert.ok(settingsTab, 'Settings bottom tab should be present');
      settingsTab.props.onPress();
      mounter.flushSync();
      await mounter.settle();

      const companyRow = findPressables('Company profile')[0];
      assert.ok(companyRow, 'Settings hub should render Company profile');
      companyRow.props.onPress();
      mounter.flushSync();

      const shopInput = findNodes(
        mounter.getTree(),
        (n) => n.type === 'TextInput' && n.props?.value === 'RetailA2Z Main Store'
      )[0];
      assert.ok(shopInput, 'Company Shop Name input should render');
      shopInput.props.onChangeText('RetailA2Z Updated Store');
      mounter.flushSync();

      // Attempt leaving Settings for Home via bottom tab -> leave guard must block & open Discard prompt
      const homeTab = findNodes(
        mounter.getTree(),
        (n) => n.props?.accessibilityRole === 'tab' && extractText(n).includes('Home')
      )[0];
      homeTab.props.onPress();
      mounter.flushSync();
      assert.ok(
        extractText(mounter.getTree()).includes('Discard unsaved changes?'),
        'Shared leave guard should display unsaved changes prompt in Settings'
      );

      // Confirm Discard -> returns to Home -> reopen Approvals cleanly
      const discardConfirm = findPressables('Discard').find((n) => extractText(n).trim() === 'Discard');
      discardConfirm.props.onPress();
      mounter.flushSync();
      await mounter.settle();
      assert.ok(extractText(mounter.getTree()).includes('Workspace'));

      apiLog.length = 0;
      const approvalsReopen = findPressables('Approvals').find((n) =>
        extractText(n).includes('Review pending')
      );
      approvalsReopen.props.onPress();
      const reopenDepth = mounter.flushSync();
      await mounter.settle();
      assert.ok(reopenDepth <= 10, `Reopening Approvals should settle cleanly (got depth ${reopenDepth})`);
      assert.equal(apiLog.filter((c) => c.url === '/approvals/discounts').length, 1);

      mounter.unmount();
    } finally {
      cleanup();
    }
  });
});
