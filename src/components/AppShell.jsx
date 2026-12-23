import React, { useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../hooks/useAuth';
import { COLORS } from '../utils/theme';

const HEADER_BRAND_LOGO = require('../../assets/branding/retaila2z-logo-clean.png');
const NOOP_REFRESH = () => {};

function getInitials(name) {
  const stripped = String(name || '').replace(/\([^)]*\)/g, ' ').trim();
  const words = stripped.match(/[A-Za-z]+/g) || String(name || '').match(/[A-Za-z]+/g) || [];
  if (words.length === 0) return 'U';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
}

export default function AppShell({
  tabs,
  activeScreen,
  onSelectTab,
  onOpenProfile,
  onBeforeSwitchStore = null,
  scrollRef = null,
  onScroll = null,
  refreshConfig = null,
  stickyFooter = null,
  children,
}) {
  const insets = useSafeAreaInsets();
  const { user, stores, selectedStore, selectStore, recordActivity } = useAuth();

  const [storeModalOpen, setStoreModalOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const canSwitchStores = stores.length > 1;
  const isProfileActive = activeScreen === 'profile';
  const hasRefreshControl = Boolean(
    refreshConfig && typeof refreshConfig.onRefresh === 'function'
  );
  // Keep RefreshControl stably mounted on Android so toggling pull-to-refresh
  // (e.g. switching from Reports Overview to Tax) never swaps ScrollView's root
  // wrapper (AndroidSwipeRefreshLayout <-> NativeScrollView) and remounts children.
  const refreshControlElement =
    Platform.OS === 'android' ? (
      <RefreshControl
        enabled={hasRefreshControl}
        refreshing={hasRefreshControl && Boolean(refreshConfig.refreshing)}
        onRefresh={hasRefreshControl ? refreshConfig.onRefresh : NOOP_REFRESH}
        colors={[COLORS.primary]}
        tintColor={COLORS.primary}
      />
    ) : hasRefreshControl ? (
      <RefreshControl
        refreshing={Boolean(refreshConfig.refreshing)}
        onRefresh={refreshConfig.onRefresh}
        colors={[COLORS.primary]}
        tintColor={COLORS.primary}
      />
    ) : undefined;

  const handleSelectStoreFromHeader = async (store) => {
    setStoreModalOpen(false);
    if (store && store.id !== selectedStore?.id) {
      const proceed = async () => {
        await selectStore(store);
      };
      if (typeof onBeforeSwitchStore === 'function') {
        onBeforeSwitchStore(proceed);
        return;
      }
      await proceed();
    } else {
      recordActivity();
    }
  };

  return (
    <View style={styles.root}>
      {/* Fixed Top Header */}
      <View
        style={[
          styles.header,
          { paddingTop: Math.max(insets.top, 8) + 8 },
        ]}
      >
        <View style={styles.brandGroup}>
          <Pressable
            onPress={() => {
              recordActivity();
              onOpenProfile();
            }}
            accessibilityLabel="Open profile"
            style={({ pressed }) => [
              styles.headerProfileButton,
              isProfileActive && styles.headerProfileButtonActive,
              pressed && styles.pillPressed,
            ]}
          >
            <View
              style={[
                styles.avatarCircle,
                isProfileActive && styles.avatarCircleActive,
              ]}
            >
              <Text
                style={[
                  styles.avatarInitials,
                  isProfileActive && styles.avatarInitialsActive,
                ]}
              >
                {getInitials(user?.name)}
              </Text>
            </View>
          </Pressable>
          <View style={styles.brandTextWrap}>
            <Image
              source={HEADER_BRAND_LOGO}
              resizeMode="contain"
              accessibilityLabel="RetailA2Z"
              accessibilityIgnoresInvertColors
              style={styles.brandLogo}
            />
            <Pressable
              onPress={() => {
                recordActivity();
                if (canSwitchStores) {
                  setStoreModalOpen(true);
                }
              }}
              disabled={!canSwitchStores}
              style={({ pressed }) => [
                styles.storeSelectorPill,
                canSwitchStores && pressed && styles.pillPressed,
              ]}
            >
              <Ionicons name="storefront-outline" size={13} color={COLORS.primaryDark} />
              <Text style={styles.storeSelectorText} numberOfLines={1}>
                {selectedStore?.name || 'Select Store'}
              </Text>
              {canSwitchStores ? (
                <Ionicons name="chevron-down" size={12} color={COLORS.muted} />
              ) : null}
            </Pressable>
          </View>
        </View>

        {/* Notification Bell Placeholder */}
        <Pressable
          onPress={() => {
            recordActivity();
            setNotificationsOpen(true);
          }}
          accessibilityLabel="Notifications"
          hitSlop={8}
          style={({ pressed }) => [
            styles.bellButton,
            pressed && styles.pillPressed,
          ]}
        >
          <Ionicons name="notifications-outline" size={20} color={COLORS.text} />
          <View style={styles.bellBadge} />
        </Pressable>
      </View>

      {/* Scrollable Middle Body + Optional Sticky Footer Above Bottom Bar */}
      <KeyboardAvoidingView
        style={styles.scrollBody}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          ref={scrollRef}
          style={styles.scrollBody}
          contentContainerStyle={styles.scrollContent}
          onScrollBeginDrag={recordActivity}
          onScroll={onScroll}
          scrollEventThrottle={onScroll ? 32 : undefined}
          refreshControl={refreshControlElement}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
        {stickyFooter}
      </KeyboardAvoidingView>

      {/* Fixed Bottom Tab Bar */}
      <View
        style={[
          styles.bottomBar,
          { paddingBottom: Math.max(insets.bottom, 8) },
        ]}
      >
        {tabs.map((tab) => {
          const isActive = activeScreen === tab.key;
          return (
            <Pressable
              key={tab.key}
              onPress={() => {
                recordActivity();
                onSelectTab(tab.key);
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
              style={styles.tabItem}
            >
              <View
                style={[
                  styles.tabIconWrap,
                  isActive && styles.tabIconWrapActive,
                ]}
              >
                <Ionicons
                  name={isActive ? tab.activeIcon : tab.icon}
                  size={20}
                  color={isActive ? COLORS.primary : COLORS.muted}
                />
              </View>
              <Text
                numberOfLines={2}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
                style={[
                  styles.tabLabel,
                  isActive && styles.tabLabelActive,
                ]}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Active Store Selector Modal */}
      <Modal
        visible={storeModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setStoreModalOpen(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setStoreModalOpen(false)}
        >
          <Pressable style={styles.modalCard} onPress={() => {}}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Switch Active Store</Text>
              <Pressable onPress={() => setStoreModalOpen(false)} hitSlop={8}>
                <Ionicons name="close" size={20} color={COLORS.muted} />
              </Pressable>
            </View>
            <View style={styles.modalList}>
              {stores.map((store) => {
                const isSelected = store.id === selectedStore?.id;
                return (
                  <Pressable
                    key={store.id}
                    onPress={() => handleSelectStoreFromHeader(store)}
                    style={[
                      styles.storeOption,
                      isSelected && styles.storeOptionSelected,
                    ]}
                  >
                    <Ionicons
                      name="storefront-outline"
                      size={18}
                      color={isSelected ? COLORS.primary : COLORS.muted}
                    />
                    <Text style={styles.storeOptionName} numberOfLines={1}>
                      {store.name}
                    </Text>
                    {isSelected ? (
                      <Ionicons name="checkmark-circle" size={18} color={COLORS.primary} />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Notifications Placeholder Modal */}
      <Modal
        visible={notificationsOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setNotificationsOpen(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setNotificationsOpen(false)}
        >
          <Pressable style={styles.modalCard} onPress={() => {}}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Notifications</Text>
              <Pressable onPress={() => setNotificationsOpen(false)} hitSlop={8}>
                <Ionicons name="close" size={20} color={COLORS.muted} />
              </Pressable>
            </View>
            <View style={styles.emptyNotice}>
              <View style={styles.emptyNoticeIcon}>
                <Ionicons name="notifications-off-outline" size={22} color={COLORS.teal} />
              </View>
              <Text style={styles.emptyNoticeTitle}>You&apos;re all caught up</Text>
              <Text style={styles.emptyNoticeText}>
                Low-stock warnings, overdue invoice reminders, and credit alerts will appear here.
              </Text>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#fdf6ed',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 10,
    backgroundColor: '#fdf6ed',
  },
  brandGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    marginRight: 12,
  },
  headerProfileButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#fde3cc',
  },
  headerProfileButtonActive: {
    borderWidth: 2,
    borderColor: COLORS.primary,
  },
  brandTextWrap: {
    flex: 1,
    gap: 4,
  },
  brandLogo: {
    width: 118,
    height: 35,
    alignSelf: 'flex-start',
  },
  storeSelectorPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#fae8d6',
    maxWidth: '100%',
  },
  storeSelectorText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.ink,
    flexShrink: 1,
  },
  bellButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: '#f2e5d7',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    shadowColor: '#0f172a',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  bellBadge: {
    position: 'absolute',
    top: 10,
    right: 11,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.primary,
  },
  scrollBody: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 24,
    gap: 14,
  },
  avatarCircle: {
    flex: 1,
    borderRadius: 22,
    backgroundColor: '#fde3cc',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarCircleActive: {
    backgroundColor: COLORS.primary,
  },
  avatarInitials: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  avatarInitialsActive: {
    color: '#ffffff',
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'stretch',
    justifyContent: 'space-between',
    paddingTop: 8,
    paddingHorizontal: 4,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  tabItem: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 3,
    paddingHorizontal: 2,
    paddingVertical: 2,
  },
  tabIconWrap: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabIconWrapActive: {
    backgroundColor: COLORS.primarySoft,
  },
  tabLabel: {
    fontSize: 10.5,
    lineHeight: 13,
    fontWeight: '500',
    color: COLORS.muted,
    textAlign: 'center',
  },
  tabLabelActive: {
    color: COLORS.primary,
    fontWeight: '700',
  },
  pillPressed: {
    opacity: 0.78,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 14,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: COLORS.ink,
  },
  modalList: {
    gap: 8,
  },
  storeOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  storeOptionSelected: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primaryTint,
  },
  storeOptionName: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: '600',
    color: COLORS.ink,
  },
  emptyNotice: {
    alignItems: 'center',
    paddingVertical: 14,
    gap: 8,
  },
  emptyNoticeIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: COLORS.tealSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyNoticeTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.ink,
  },
  emptyNoticeText: {
    fontSize: 13,
    color: COLORS.muted,
    textAlign: 'center',
    lineHeight: 19,
  },
});

