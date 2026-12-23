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

describe('a2zApp Security, Environment & Auth API Contract', () => {
  it('enforces HTTPS production URL in release and permits localhost/LAN URLs in dev', () => {
    const loader = loadTranspiledModule('src/utils/env.js', {
      env: { EXPO_PUBLIC_API_BASE_URL: 'https://api.retaila2z.com/api' },
      mocks: {
        'expo-constants': { default: { expoConfig: { extra: {} } }, expoConfig: { extra: {} } },
      },
      isDev: false,
    });

    try {
      const { resolveApiBaseUrl, PRODUCTION_API_BASE_URL } = loader.exports;
      assert.equal(PRODUCTION_API_BASE_URL, 'https://api.retaila2z.com/api');
      assert.equal(resolveApiBaseUrl('https://api.retaila2z.com/api/'), 'https://api.retaila2z.com/api');

      // In release (__DEV__ = false), plain HTTP URLs fall back to HTTPS production URL
      assert.equal(resolveApiBaseUrl('http://192.168.1.25:5000/api'), PRODUCTION_API_BASE_URL);
      assert.equal(resolveApiBaseUrl('http://localhost:5000/api'), PRODUCTION_API_BASE_URL);

      // In dev (__DEV__ = true), localhost / emulator / LAN HTTP URLs are permitted
      global.__DEV__ = true;
      assert.equal(resolveApiBaseUrl('http://localhost:5000/api'), 'http://localhost:5000/api');
      assert.equal(resolveApiBaseUrl('http://10.0.2.2:5000/api'), 'http://10.0.2.2:5000/api');
      assert.equal(resolveApiBaseUrl('http://192.168.1.40:5000/api'), 'http://192.168.1.40:5000/api');
    } finally {
      loader.cleanup();
    }
  });

  it('stores JWT tokens strictly in SecureStore (never AsyncStorage) and clears all session data on cleanup', async () => {
    const { secureMap, asyncMap, secureStoreMock, asyncStorageMock } = createStorageMocks();
    const loader = loadTranspiledModule('src/utils/authStorage.js', {
      mocks: {
        'expo-secure-store': secureStoreMock,
        '@react-native-async-storage/async-storage': asyncStorageMock,
      },
      isDev: true,
    });

    try {
      const storage = loader.exports;
      const sampleJwt = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payload.sig';

      await storage.setAccessToken(sampleJwt);
      await storage.setActiveStoreId('store-branch-2');
      await storage.setLastActivityAt(1735000000000);
      await storage.setBiometricLockEnabled(true);

      // Verify token is ONLY in SecureStore + memory, never AsyncStorage
      assert.equal(secureMap.get(storage.TOKEN_KEY), sampleJwt);
      assert.equal(storage.getInMemoryAccessToken(), sampleJwt);
      for (const [, val] of asyncMap.entries()) {
        assert.notEqual(val, sampleJwt);
        assert.ok(!String(val).includes('eyJhbGciOi'), 'AsyncStorage must never contain JWT tokens');
      }

      // Simulate cold app restart (new module instance, empty memory, preserved SecureStore/AsyncStorage)
      const coldLoader = loadTranspiledModule('src/utils/authStorage.js', {
        mocks: {
          'expo-secure-store': secureStoreMock,
          '@react-native-async-storage/async-storage': asyncStorageMock,
        },
        isDev: true,
      });
      try {
        assert.equal(coldLoader.exports.getInMemoryAccessToken(), null);
        const restoredToken = await coldLoader.exports.getAccessToken();
        const restoredStore = await coldLoader.exports.getActiveStoreId();
        assert.equal(restoredToken, sampleJwt);
        assert.equal(restoredStore, 'store-branch-2');

        // Logout cleanup wipes SecureStore, memory, and AsyncStorage cached session keys
        await coldLoader.exports.clearAuthSession({ clearBiometricPref: true });
        assert.equal(coldLoader.exports.getInMemoryAccessToken(), null);
        assert.equal(secureMap.has(storage.TOKEN_KEY), false);
        assert.equal(asyncMap.has(storage.ACTIVE_STORE_ID_KEY), false);
        assert.equal(asyncMap.has(storage.LAST_ACTIVITY_AT_KEY), false);
        assert.equal(asyncMap.has(storage.BIOMETRIC_LOCK_ENABLED_KEY), false);
      } finally {
        coldLoader.cleanup();
      }
    } finally {
      loader.cleanup();
    }
  });

  it('apiClient + authApi attach Authorization Bearer & x-store-id headers and clear session on 401', async () => {
    const { secureMap, asyncMap, secureStoreMock, asyncStorageMock } = createStorageMocks();
    const observedHeaders = [];
    let logoutCalled = false;

    const server = http.createServer((req, res) => {
      observedHeaders.push({ url: req.url, method: req.method, headers: req.headers });
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        res.setHeader('Content-Type', 'application/json');

        if (req.method === 'POST' && req.url === '/api/auth/login') {
          const parsed = JSON.parse(body || '{}');
          if (parsed.password === 'wrong') {
            res.statusCode = 401;
            res.end(JSON.stringify({ success: false, message: 'Invalid ID or password' }));
            return;
          }
          res.statusCode = 200;
          res.end(
            JSON.stringify({
              success: true,
              token: 'jwt-mobile-test-token',
              user: {
                id: 'user-1',
                name: 'Suresh Salve',
                role: 'admin',
                permissions: ['billing', 'inventory'],
                stores: [
                  { id: 'store-1', name: 'Main Store' },
                  { id: 'store-2', name: 'Branch Store' },
                ],
              },
            })
          );
          return;
        }

        if (req.method === 'GET' && req.url === '/api/auth/me') {
          if (req.headers.authorization !== 'Bearer jwt-mobile-test-token') {
            res.statusCode = 401;
            res.end(JSON.stringify({ success: false, message: 'Invalid or expired session token.' }));
            return;
          }
          res.statusCode = 200;
          res.end(JSON.stringify({ success: true, user: { id: 'user-1', role: 'admin' } }));
          return;
        }

        if (req.method === 'GET' && req.url === '/api/protected-expired') {
          res.statusCode = 401;
          res.end(JSON.stringify({ success: false, message: 'Invalid or expired session token.' }));
          return;
        }

        if (req.method === 'POST' && req.url === '/api/auth/logout') {
          logoutCalled = true;
          res.statusCode = 200;
          res.end(JSON.stringify({ success: true, message: 'Logged out successfully.' }));
          return;
        }

        res.statusCode = 404;
        res.end(JSON.stringify({ success: false, message: 'Not found' }));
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
      const authApi = loader.load('src/api/authApi.js');
      const apiClient = loader.exports;

      let unauthorizedCount = 0;
      const unsub = apiClient.subscribeUnauthorized(() => {
        unauthorizedCount += 1;
      });

      // 1. Failed login returns clean 401 error message without emitting session logout
      await assert.rejects(
        () => authApi.loginRequest('admin@retaila2z.com', 'wrong'),
        (err) => err.message === 'Invalid ID or password' && err.status === 401
      );
      assert.equal(unauthorizedCount, 0);

      // 2. Valid login + active store selection attaches Bearer & x-store-id on protected requests
      const loginRes = await authApi.loginRequest('admin@retaila2z.com', 'Admin@123');
      assert.equal(loginRes.success, true);
      await storage.setAccessToken(loginRes.token);
      await storage.setActiveStoreId('store-2');

      const meRes = await authApi.meRequest();
      assert.equal(meRes.success, true);

      const meReq = observedHeaders.find((r) => r.url === '/api/auth/me');
      assert.equal(meReq.headers.authorization, 'Bearer jwt-mobile-test-token');
      assert.equal(meReq.headers['x-store-id'], 'store-2');

      // 3. Logout request reaches backend
      await authApi.logoutRequest();
      assert.equal(logoutCalled, true);

      // 4. Unexpected 401 on protected endpoint clears SecureStore + memory + emits logout event
      await assert.rejects(
        () => apiClient.apiRequest('/protected-expired'),
        (err) => err.status === 401
      );
      assert.equal(unauthorizedCount, 1);
      assert.equal(storage.getInMemoryAccessToken(), null);
      assert.equal(secureMap.has(storage.TOKEN_KEY), false);
      assert.equal(asyncMap.has(storage.ACTIVE_STORE_ID_KEY), false);

      unsub();
    } finally {
      loader.cleanup();
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('filters bottom tabs and Dashboard Workspace modules by role and permissions accurately', () => {
    const loader = loadTranspiledModule('src/utils/navigationTabs.js', { isDev: false });
    try {
      const {
        getVisibleTabsForUser,
        getVisibleWorkspaceModulesForUser,
        findScreenForUser,
      } = loader.exports;

      assert.deepEqual(
        getVisibleTabsForUser({ role: 'admin', permissions: [] }).map((t) => ({
          key: t.key,
          label: t.label,
          icon: t.icon,
          activeIcon: t.activeIcon,
        })),
        [
          { key: 'dashboard', label: 'Home', icon: 'home-outline', activeIcon: 'home' },
          { key: 'sales', label: 'Sales & Invoices', icon: 'receipt-outline', activeIcon: 'receipt' },
          { key: 'billing', label: 'Billing', icon: 'calculator-outline', activeIcon: 'calculator' },
          { key: 'reports', label: 'Reports', icon: 'bar-chart-outline', activeIcon: 'bar-chart' },
          { key: 'settings', label: 'Settings', icon: 'settings-outline', activeIcon: 'settings' },
        ]
      );
      assert.deepEqual(
        getVisibleWorkspaceModulesForUser({ role: 'admin', permissions: [] }).map((m) => m.key),
        ['billing', 'sales', 'approvals']
      );

      assert.deepEqual(
        getVisibleTabsForUser({ role: 'salesman', permissions: ['billing', 'sales', 'customers'] }).map((t) => t.key),
        ['dashboard', 'sales', 'billing']
      );
      assert.deepEqual(
        getVisibleWorkspaceModulesForUser({ role: 'salesman', permissions: ['billing', 'customers'] }).map((m) => m.key),
        ['billing']
      );

      assert.deepEqual(
        getVisibleTabsForUser({ role: 'salesman', permissions: ['inventory', 'settings'] }).map((t) => t.key),
        ['dashboard', 'settings']
      );
      assert.deepEqual(
        getVisibleTabsForUser({ role: 'collections', permissions: [] }).map((t) => t.key),
        ['dashboard', 'sales']
      );
      assert.deepEqual(
        getVisibleWorkspaceModulesForUser({ role: 'collections', permissions: [] }).map((m) => m.key),
        ['sales']
      );

      assert.equal(findScreenForUser({ role: 'admin', permissions: [] }, 'sales')?.title, 'Sales & Invoices');
      assert.equal(findScreenForUser({ role: 'admin', permissions: [] }, 'billing')?.title, 'Billing');
      assert.equal(findScreenForUser({ role: 'admin', permissions: [] }, 'reports')?.title, 'Reports');
      assert.equal(findScreenForUser({ role: 'admin', permissions: [] }, 'settings')?.title, 'Settings');
      assert.equal(findScreenForUser({ role: 'admin', permissions: [] }, 'approvals')?.title, 'Approvals');
      assert.equal(findScreenForUser({ role: 'admin', permissions: [] }, 'collections'), null);
      assert.equal(findScreenForUser({ role: 'admin', permissions: [] }, 'inventory'), null);
      assert.equal(findScreenForUser({ role: 'admin', permissions: [] }, 'purchases'), null);
      assert.equal(findScreenForUser({ role: 'salesman', permissions: ['billing'] }, 'reports'), null);
      assert.equal(findScreenForUser({ role: 'salesman', permissions: ['billing'] }, 'approvals'), null);
    } finally {
      loader.cleanup();
    }
  });

  it('transpiles AuthContext, AppShell, and all Expo screens cleanly without syntax or missing relative import errors', () => {
    const { secureStoreMock, asyncStorageMock } = createStorageMocks();
    const rnStub = {
      AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
      Keyboard: { addListener: () => ({ remove() {} }) },
      ActivityIndicator: () => null,
      Image: () => null,
      ImageBackground: ({ children }) => children,
      KeyboardAvoidingView: ({ children }) => children,
      Modal: ({ children }) => children,
      Platform: { OS: 'ios' },
      Pressable: ({ children }) => children,
      RefreshControl: () => null,
      ScrollView: ({ children }) => children,
      StyleSheet: {
        create: (s) => s,
        absoluteFillObject: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
      },
      Switch: () => null,
      Text: ({ children }) => children,
      TextInput: () => null,
      View: ({ children }) => children,
      useWindowDimensions: () => ({ width: 390, height: 844 }),
    };

    const loader = loadTranspiledModule('App.js', {
      env: { EXPO_PUBLIC_API_BASE_URL: 'https://api.retaila2z.com/api' },
      mocks: {
        'expo-constants': { default: { expoConfig: { extra: {} } }, expoConfig: { extra: {} } },
        'expo-secure-store': secureStoreMock,
        '@react-native-async-storage/async-storage': asyncStorageMock,
        'expo-local-authentication': {
          AuthenticationType: { FINGERPRINT: 1, FACIAL_RECOGNITION: 2 },
          hasHardwareAsync: async () => false,
          isEnrolledAsync: async () => false,
          supportedAuthenticationTypesAsync: async () => [],
          authenticateAsync: async () => ({ success: false }),
        },
        'expo-status-bar': { StatusBar: () => null },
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
          Paths: { cache: {} },
          File: class MockFile { constructor() { this.exists = false; this.size = 0; } create() {} async write() {} info() { return { size: 0 }; } delete() {} },
        },
        'expo-print': {
          printAsync: async () => {},
          printToFileAsync: async () => ({ uri: 'file:///mock.pdf' }),
        },
        'expo-sharing': {
          isAvailableAsync: async () => false,
          shareAsync: async () => {},
        },
        'react-native-svg': {
          __esModule: true,
          default: 'Svg',
          Circle: 'Circle',
          Defs: 'Defs',
          Line: 'Line',
          LinearGradient: 'LinearGradient',
          Path: 'Path',
          Rect: 'Rect',
          Stop: 'Stop',
        },
        'react-native': rnStub,
        'react-native-safe-area-context': {
          SafeAreaProvider: ({ children }) => children,
          SafeAreaView: ({ children }) => children,
          useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
        },
        '@expo/vector-icons': { Ionicons: () => null },
      },
      isDev: false,
    });

    try {
      assert.equal(typeof loader.exports.default, 'function');
      const authCtx = loader.load('src/context/AuthContext.jsx');
      assert.equal(authCtx.INACTIVITY_TIMEOUT_MS, 60 * 60 * 1000);
      assert.equal(typeof authCtx.AuthProvider, 'function');
      assert.equal(typeof authCtx.useAuth, 'function');
      assert.equal(typeof loader.load('src/components/AppShell.jsx').default, 'function');
      assert.equal(typeof loader.load('src/screens/LoginScreen.jsx').default, 'function');
      assert.equal(typeof loader.load('src/screens/StoreSelectScreen.jsx').default, 'function');
      assert.equal(typeof loader.load('src/screens/DashboardScreen.jsx').default, 'function');
      assert.equal(typeof loader.load('src/screens/ProfileScreen.jsx').default, 'function');
      assert.equal(typeof loader.load('src/screens/ModulePlaceholderScreen.jsx').default, 'function');
    } finally {
      loader.cleanup();
    }
  });

  it('keeps DashboardScreen hero banner height fixed (~180dp) with 45% contained shop illustration and clean initials', () => {
    const { secureStoreMock, asyncStorageMock } = createStorageMocks();
    const rnStub = {
      AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
      Keyboard: { addListener: () => ({ remove() {} }) },
      ActivityIndicator: () => null,
      Image: 'Image',
      ImageBackground: 'ImageBackground',
      KeyboardAvoidingView: 'KeyboardAvoidingView',
      Modal: ({ children }) => children,
      Platform: { OS: 'android' },
      Pressable: 'Pressable',
      RefreshControl: 'RefreshControl',
      ScrollView: 'ScrollView',
      StyleSheet: { create: (s) => s, absoluteFillObject: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 } },
      Switch: () => null,
      Text: 'Text',
      TextInput: 'TextInput',
      View: 'View',
      useWindowDimensions: () => ({ width: 360, height: 780 }),
    };

    const React = require('react');
    let currentName = 'Suresh (Admin)';
    const loader = loadTranspiledModule('src/components/AppShell.jsx', {
      mocks: {
        react: Object.assign({}, React, { useState: (init) => [init, () => {}] }),
        'expo-constants': { default: { expoConfig: { extra: {} } }, expoConfig: { extra: {} } },
        'expo-secure-store': secureStoreMock,
        '@react-native-async-storage/async-storage': asyncStorageMock,
        'expo-local-authentication': {},
        'expo-status-bar': { StatusBar: () => null },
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
          Paths: { cache: {} },
          File: class MockFile { constructor() { this.exists = false; this.size = 0; } create() {} async write() {} info() { return { size: 0 }; } delete() {} },
        },
        'expo-print': {
          printAsync: async () => {},
          printToFileAsync: async () => ({ uri: 'file:///mock.pdf' }),
        },
        'expo-sharing': {
          isAvailableAsync: async () => false,
          shareAsync: async () => {},
        },
        'react-native-svg': {
          __esModule: true,
          default: 'Svg',
          Circle: 'Circle',
          Defs: 'Defs',
          Line: 'Line',
          LinearGradient: 'LinearGradient',
          Path: 'Path',
          Rect: 'Rect',
          Stop: 'Stop',
        },
        'react-native': rnStub,
        'react-native-safe-area-context': {
          useSafeAreaInsets: () => ({ top: 24, bottom: 0, left: 0, right: 0 }),
        },
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
        '../hooks/useAuth': {
          useAuth: () => ({
            user: { name: currentName, role: 'admin' },
            role: 'admin',
            stores: [{ id: 's1', name: 'RetailA2Z Main Store' }],
            selectedStore: {
              id: 's1',
              name: 'RetailA2Z Main Store',
              lowStockAlert: 5,
              taxSettings: { defaultTaxRate: 18, isTaxInclusive: true },
              allowNegativeStock: false,
            },
            selectStore: async () => {},
            recordActivity: () => {},
          }),
        },
      },
      isDev: false,
    });

    try {
      const AppShell = loader.exports.default;
      const DashboardScreen = loader.load('src/screens/DashboardScreen.jsx').default;
      const { getVisibleTabsForUser, getVisibleWorkspaceModulesForUser } = loader.load('src/utils/navigationTabs.js');

      const dashTree = DashboardScreen({
        workspaceModules: getVisibleWorkspaceModulesForUser({ role: 'admin', permissions: [] }),
        onNavigateTab: () => {},
      });
      const shellTree = AppShell({
        tabs: getVisibleTabsForUser({ role: 'admin', permissions: [] }),
        activeScreen: 'dashboard',
        onSelectTab: () => {},
        onOpenProfile: () => {},
        children: dashTree,
      });

      const heroCards = [];
      const shopImages = [];
      const avatarTexts = [];
      const allTexts = [];
      const workspaceTitles = [];
      const metricsElements = [];
      let dividerCount = 0;
      let artworkContainerStyle = null;
      let scrollPaddingHorizontal = null;
      let bottomNavTabs = 0;

      function flattenText(ch) {
        if (typeof ch === 'string' || typeof ch === 'number') return String(ch);
        if (Array.isArray(ch)) return ch.map(flattenText).join('');
        return '';
      }

      function walk(node) {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) return node.forEach(walk);
        const st = Array.isArray(node.props?.style)
          ? Object.assign({}, ...node.props.style.filter(Boolean))
          : node.props?.style || {};
        if (node.type === 'Text') {
          allTexts.push(flattenText(node.props?.children));
          if (st.fontSize === 16 && st.fontWeight === '700') {
            workspaceTitles.push(flattenText(node.props?.children));
          }
        }
        if (st.height === 1 && st.backgroundColor === '#f3ebe2') {
          dividerCount += 1;
        }
        if (node.type === 'ScrollView' && node.props?.contentContainerStyle) {
          scrollPaddingHorizontal = node.props.contentContainerStyle.paddingHorizontal;
        }
        if (node.props?.accessibilityRole === 'tab') {
          bottomNavTabs += 1;
        }
        if (node.props?.accessibilityLabel === 'Open profile') {
          avatarTexts.push(flattenText(node.props?.children?.props?.children?.props?.children));
        }
        if (st.height === 180 && st.borderRadius === 20 && st.overflow === 'hidden') {
          heroCards.push(st);
        }
        if (st.width === '45%' && st.height === '100%') {
          artworkContainerStyle = st;
        }
        if (node.type === 'Image' && String(node.props?.source?.uri || '').includes('dashboard-shop-illustration.png')) {
          shopImages.push({ resizeMode: node.props.resizeMode, style: st });
        }
        if (node.type === 'Image' && String(node.props?.source?.uri || '').includes('retaila2z-logo-clean.png')) {
          headerLogos.push({ resizeMode: node.props.resizeMode, style: st });
        }
        if (typeof node.type === 'function' && node.type.name === 'DashboardMetrics') {
          metricsElements.push(node.props || {});
        }
        walk(node.props?.children);
      }
      const headerLogos = [];
      walk(shellTree);

      assert.equal(scrollPaddingHorizontal, 16);
      assert.equal(bottomNavTabs, 5);
      assert.deepEqual(workspaceTitles, ['Billing', 'Sales & Invoices', 'Approvals']);
      assert.equal(dividerCount, 2);
      assert.equal(heroCards.length, 1);
      assert.equal(heroCards[0].height, 180);
      assert.ok(artworkContainerStyle);
      assert.equal(artworkContainerStyle.width, '45%');
      assert.equal(shopImages.length, 1);
      assert.equal(shopImages[0].resizeMode, 'contain');
      assert.equal(shopImages[0].style.width, '100%');
      assert.equal(shopImages[0].style.height, '100%');
      assert.equal(headerLogos.length, 1);
      assert.equal(headerLogos[0].resizeMode, 'contain');
      assert.equal(headerLogos[0].style.width, 118);
      assert.equal(headerLogos[0].style.height, 35);
      assert.equal(headerLogos[0].style.alignSelf, 'flex-start');
      assert.ok(!allTexts.includes('RetailA2Z'));
      assert.ok(allTexts.includes('RetailA2Z Main Store'));
      assert.match(avatarTexts[0], /^[A-Z]{1,2}$/);
      assert.equal(avatarTexts[0], 'SU');
      assert.ok(allTexts.includes('Hello, Suresh'));
      assert.ok(allTexts.includes('Admin'));
      assert.ok(!allTexts.includes('Stock alert'));
      assert.ok(!allTexts.includes('Default GST'));
      assert.equal(metricsElements.length, 1);
      assert.equal(metricsElements[0].showCollections, true);
      assert.equal(metricsElements[0].showOutstanding, true);
      assert.equal(metricsElements[0].showOverdue, true);
    } finally {
      loader.cleanup();
    }
  });

  it('renders RetailA2Z logo above storefront without old tagline and centered Powered by MSquare Software footer on LoginScreen', () => {
    const React = require('react');
    const rnStub = {
      ActivityIndicator: 'ActivityIndicator',
      Image: 'Image',
      KeyboardAvoidingView: 'KeyboardAvoidingView',
      Platform: { OS: 'android' },
      Pressable: 'Pressable',
      ScrollView: 'ScrollView',
      StyleSheet: { create: (s) => s },
      Text: 'Text',
      TextInput: 'TextInput',
      View: 'View',
      useWindowDimensions: () => ({ width: 360, height: 780 }),
    };

    const loader = loadTranspiledModule('src/screens/LoginScreen.jsx', {
      mocks: {
        react: Object.assign({}, React, {
          useState: (init) => [init, () => {}],
          useRef: (init) => ({ current: init }),
        }),
        'react-native': rnStub,
        'react-native-safe-area-context': {
          useSafeAreaInsets: () => ({ top: 24, bottom: 16, left: 0, right: 0 }),
        },
        '@expo/vector-icons': { Ionicons: 'Ionicons' },
        '../hooks/useAuth': {
          useAuth: () => ({
            login: async () => {},
            sessionNotice: '',
            clearSessionNotice: () => {},
          }),
        },
      },
      isDev: false,
    });

    try {
      const LoginScreen = loader.exports.default;
      const tree = LoginScreen({});
      const images = [];
      const texts = [];
      let footerTextNode = null;
      let footerRowStyle = null;

      const flatten = (ch) => {
        if (typeof ch === 'string' || typeof ch === 'number') return String(ch);
        if (Array.isArray(ch)) return ch.map(flatten).join('');
        if (ch && typeof ch === 'object' && ch.type === 'Text') return flatten(ch.props?.children);
        return '';
      };

      function walk(node) {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) return node.forEach(walk);
        const st = Array.isArray(node.props?.style)
          ? Object.assign({}, ...node.props.style.filter(Boolean))
          : node.props?.style || {};
        if (node.type === 'Image') {
          images.push({ uri: String(node.props?.source?.uri || ''), resizeMode: node.props?.resizeMode, style: st });
        }
        if (node.type === 'Text') {
          const full = flatten(node.props?.children);
          texts.push(full);
          if (full.includes('Powered by') && full.includes('MSquare Software')) {
            footerTextNode = node;
          }
        }
        if (st.flexDirection === 'row' && st.justifyContent === 'center' && st.alignItems === 'center') {
          footerRowStyle = st;
        }
        walk(node.props?.children);
      }
      walk(tree);

      assert.ok(images.some((img) => img.uri.includes('retaila2z-logo-clean.png') && img.resizeMode === 'contain'));
      assert.ok(images.some((img) => img.uri.includes('login-storefront-bg.jpg') && img.resizeMode === 'cover'));
      assert.ok(images.some((img) => img.uri.includes('a2z-logo-poweredby-clean.png') && img.resizeMode === 'contain'));
      assert.ok(!texts.includes('Billing, inventory & collections'));
      assert.ok(!texts.includes('RetailA2Z'));
      assert.ok(texts.includes('Login'));
      assert.ok(footerTextNode);
      assert.equal(footerTextNode.props?.style?.fontWeight, '400');
      const boldChild = Array.isArray(footerTextNode.props?.children)
        ? footerTextNode.props.children.find((c) => c && typeof c === 'object' && c.type === 'Text')
        : null;
      assert.ok(boldChild);
      assert.equal(boldChild.props?.children, 'MSquare Software');
      assert.equal(boldChild.props?.style?.fontWeight, '700');
      assert.ok(footerRowStyle);
      assert.equal(footerRowStyle.justifyContent, 'center');
    } finally {
      loader.cleanup();
    }
  });
});

