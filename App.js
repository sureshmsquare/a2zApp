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
  const billingIntentSeqRef = useRef(0);
  const shellScrollRef = useRef(null);

  const visibleTabs = getVisibleTabsForUser(user);
  const visibleWorkspaceModules = getVisibleWorkspaceModulesForUser(user);
  const matchedModule = findScreenForUser(user, activeScreen);
  const resolvedScreen =
    activeScreen === 'profile' ? 'profile' : matchedModule?.key || visibleTabs[0].key;

  const navigateToScreen = (tabKey, navOptions = {}) => {
    if (tabKey === 'billing') {
      setBillingIntent({
        mode: navOptions?.openNewDraft ? 'new-draft' : 'list',
        nonce: ++billingIntentSeqRef.current,
      });
    } else {
      setBillingIntent(null);
      setBillingStickyBar(null);
    }
    setActiveScreen(tabKey);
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
  } else if (resolvedScreen === 'billing') {
    body = (
      <BillingScreen
        entryIntent={billingIntent}
        onBackToDashboard={() => navigateToScreen('dashboard')}
        onStickyBarChange={setBillingStickyBar}
        onScrollToY={(y) => {
          shellScrollRef.current?.scrollTo?.({ y: Math.max(0, Number(y) || 0), animated: true });
        }}
        onScrollToEnd={() => {
          shellScrollRef.current?.scrollToEnd?.({ animated: true });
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

  return (
    <AppShell
      tabs={visibleTabs}
      activeScreen={resolvedScreen}
      onSelectTab={(tabKey) => navigateToScreen(tabKey)}
      onOpenProfile={() => navigateToScreen('profile')}
      scrollRef={shellScrollRef}
      stickyFooter={
        resolvedScreen === 'billing' && billingStickyBar ? (
          <BillStickyBar {...billingStickyBar} />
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
