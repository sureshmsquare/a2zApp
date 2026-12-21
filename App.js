import React, { useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import ActivityTracker from './src/components/ActivityTracker';
import AppShell from './src/components/AppShell';
import BiometricLockScreen from './src/components/BiometricLockScreen';
import { AuthProvider } from './src/context/AuthContext';
import { useAuth } from './src/hooks/useAuth';
import BillingScreen from './src/screens/BillingScreen';
import BillStickyBar from './src/components/billing/BillStickyBar';
import DashboardScreen from './src/screens/DashboardScreen';
import LoginScreen from './src/screens/LoginScreen';
import ModulePlaceholderScreen from './src/screens/ModulePlaceholderScreen';
import ProfileScreen from './src/screens/ProfileScreen';
import ReportsScreen from './src/screens/ReportsScreen';
import SalesScreen from './src/screens/SalesScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import { SaveStickyBar } from './src/components/settings/SettingsUi';
import StoreSelectScreen from './src/screens/StoreSelectScreen';
import {
  findScreenForUser,
  getVisibleTabsForUser,
  getVisibleWorkspaceModulesForUser,
} from './src/utils/navigationTabs';
import { COLORS } from './src/utils/theme';

function AuthenticatedWorkspace() {
  const { user } = useAuth();
  const [activeScreen, setActiveScreen] = useState('dashboard');
  const [billingIntent, setBillingIntent] = useState(null);
  const [billingStickyBar, setBillingStickyBar] = useState(null);
  const [salesIntent, setSalesIntent] = useState(null);
  const [salesRefreshNonce, setSalesRefreshNonce] = useState(0);
  const [salesRefreshConfig, setSalesRefreshConfig] = useState(null);
  const [reportsRefreshConfig, setReportsRefreshConfig] = useState(null);
  const [settingsRefreshConfig, setSettingsRefreshConfig] = useState(null);
  const [settingsStickyBar, setSettingsStickyBar] = useState(null);
  const billingIntentSeqRef = useRef(0);
  const salesIntentSeqRef = useRef(0);
  const shellScrollRef = useRef(null);
  const leaveGuardRef = useRef(null);

  const visibleTabs = getVisibleTabsForUser(user);
  const visibleWorkspaceModules = getVisibleWorkspaceModulesForUser(user);
  const matchedModule = findScreenForUser(user, activeScreen);
  const resolvedScreen =
    activeScreen === 'profile' ? 'profile' : matchedModule?.key || visibleTabs[0].key;

  const commitNavigation = (tabKey, navOptions = {}) => {
    if (tabKey === 'billing') {
      setBillingIntent({
        mode: navOptions?.openNewDraft ? 'new-draft' : 'list',
        nonce: ++billingIntentSeqRef.current,
      });
    } else {
      setBillingIntent(null);
      setBillingStickyBar(null);
    }

    if (tabKey === 'sales' && navOptions?.openInvoiceId) {
      setSalesIntent({
        openInvoiceId: navOptions.openInvoiceId,
        initialInvoice: navOptions.initialInvoice || null,
        nonce: ++salesIntentSeqRef.current,
      });
    } else if (tabKey === 'sales') {
      setSalesIntent(null);
    }

    if (tabKey !== 'sales') {
      setSalesRefreshConfig(null);
    }

    if (tabKey !== 'reports') {
      setReportsRefreshConfig(null);
    }

    if (tabKey !== 'settings') {
      setSettingsRefreshConfig(null);
      setSettingsStickyBar(null);
      leaveGuardRef.current = null;
    }

    setActiveScreen(tabKey);
  };

  const navigateToScreen = (tabKey, navOptions = {}) => {
    if (
      resolvedScreen === 'settings' &&
      tabKey !== 'settings' &&
      typeof leaveGuardRef.current === 'function'
    ) {
      leaveGuardRef.current(() => commitNavigation(tabKey, navOptions));
      return;
    }
    commitNavigation(tabKey, navOptions);
  };

  let body = null;
  if (resolvedScreen === 'profile') {
    body = <ProfileScreen onBack={() => navigateToScreen('dashboard')} />;
  } else if (resolvedScreen === 'dashboard') {
    body = (
      <DashboardScreen
        workspaceModules={visibleWorkspaceModules}
        onNavigateTab={navigateToScreen}
      />
    );
  } else if (resolvedScreen === 'sales') {
    body = (
      <SalesScreen
        entryIntent={salesIntent}
        externalRefreshNonce={salesRefreshNonce}
        onNewBill={() => navigateToScreen('billing', { openNewDraft: true })}
        onBackToDashboard={() => navigateToScreen('dashboard')}
        onRefreshConfigChange={setSalesRefreshConfig}
      />
    );
  } else if (resolvedScreen === 'billing') {
    body = (
      <BillingScreen
        entryIntent={billingIntent}
        onBackToDashboard={() => navigateToScreen('dashboard')}
        onInvoicePosted={() => setSalesRefreshNonce((n) => n + 1)}
        onViewInvoice={(inv) =>
          navigateToScreen('sales', {
            openInvoiceId: inv?.id || inv?._id,
            initialInvoice: inv,
          })
        }
        onStickyBarChange={setBillingStickyBar}
        onScrollToY={(y) => {
          shellScrollRef.current?.scrollTo?.({ y: Math.max(0, Number(y) || 0), animated: true });
        }}
        onScrollToEnd={() => {
          shellScrollRef.current?.scrollToEnd?.({ animated: true });
        }}
      />
    );
  } else if (resolvedScreen === 'reports') {
    body = (
      <ReportsScreen
        onBackToDashboard={() => navigateToScreen('dashboard')}
        onRefreshConfigChange={setReportsRefreshConfig}
      />
    );
  } else if (resolvedScreen === 'settings') {
    body = (
      <SettingsScreen
        onBackToDashboard={() => navigateToScreen('dashboard')}
        onStickyBarChange={setSettingsStickyBar}
        onRefreshConfigChange={setSettingsRefreshConfig}
        onRegisterLeaveGuard={(fn) => {
          leaveGuardRef.current = fn;
        }}
      />
    );
  } else {
    body = (
      <ModulePlaceholderScreen
        tab={matchedModule || visibleTabs[0]}
        onBackToDashboard={() => navigateToScreen('dashboard')}
      />
    );
  }

  const activeRefreshConfig =
    resolvedScreen === 'sales'
      ? salesRefreshConfig
      : resolvedScreen === 'reports'
        ? reportsRefreshConfig
        : resolvedScreen === 'settings'
          ? settingsRefreshConfig
          : null;

  return (
    <AppShell
      tabs={visibleTabs}
      activeScreen={resolvedScreen}
      onSelectTab={(tabKey) => navigateToScreen(tabKey)}
      onOpenProfile={() => navigateToScreen('profile')}
      onBeforeSwitchStore={(proceed) => {
        if (resolvedScreen === 'settings' && typeof leaveGuardRef.current === 'function') {
          leaveGuardRef.current(proceed);
        } else {
          proceed();
        }
      }}
      scrollRef={shellScrollRef}
      refreshConfig={activeRefreshConfig}
      stickyFooter={
        resolvedScreen === 'billing' && billingStickyBar ? (
          <BillStickyBar {...billingStickyBar} />
        ) : resolvedScreen === 'settings' && settingsStickyBar ? (
          <SaveStickyBar {...settingsStickyBar} />
        ) : null
      }
    >
      {body}
    </AppShell>
  );
}

function RootNavigator() {
  const {
    loading,
    isAuthenticated,
    isBiometricLocked,
    selectedStore,
    stores,
    recordActivity,
  } = useAuth();

  let screen = null;
  if (loading) {
    screen = (
      <View style={styles.loadingScreen}>
        <ActivityIndicator size="large" color={COLORS.primary} />
        <Text style={styles.loadingText}>Securing your RetailA2Z session...</Text>
      </View>
    );
  } else if (!isAuthenticated) {
    screen = <LoginScreen />;
  } else if (isBiometricLocked) {
    screen = <BiometricLockScreen />;
  } else if (!selectedStore || stores.length === 0) {
    screen = <StoreSelectScreen />;
  } else {
    screen = <AuthenticatedWorkspace />;
  }

  return (
    <ActivityTracker onActivity={recordActivity}>
      <StatusBar style="dark" />
      {screen}
    </ActivityTracker>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <RootNavigator />
      </AuthProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loadingScreen: {
    flex: 1,
    backgroundColor: COLORS.mintBg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    padding: 24,
  },
  loadingText: {
    fontSize: 14,
    color: COLORS.muted,
    fontWeight: '500',
  },
});
