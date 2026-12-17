import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../hooks/useAuth';
import { COLORS } from '../utils/theme';

function getInitials(name) {
  const cleaned = String(name || '').trim();
  if (!cleaned) return 'U';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function AppShell({
  tabs,
  activeScreen,
  onSelectTab,
  onOpenProfile,
  children,
}) {
  const insets = useSafeAreaInsets();
  const { user, stores, selectedStore, selectStore, recordActivity } = useAuth();

  const [storeModalOpen, setStoreModalOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const canSwitchStores = stores.length > 1;
  const isProfileActive = activeScreen === 'profile';

  const handleSelectStoreFromHeader = async (store) => {
    setStoreModalOpen(false);
    if (store && store.id !== selectedStore?.id) {
      await selectStore(store);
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
            <Text style={styles.brandTitle}>RetailA2Z</Text>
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
              <Ionicons name="storefront-outline" size={12} color={COLORS.teal} />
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

      {/* Scrollable Middle Body Only */}
      <ScrollView
        style={styles.scrollBody}
        contentContainerStyle={styles.scrollContent}
        onScrollBeginDrag={recordActivity}
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>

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
                numberOfLines={1}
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
    backgroundColor: COLORS.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  brandGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    marginRight: 12,
  },
  headerProfileButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.surface,
    padding: 2,
    borderWidth: 1.5,
    borderColor: COLORS.borderStrong,
  },
  headerProfileButtonActive: {
    borderColor: COLORS.primary,
  },
  brandTextWrap: {
    flex: 1,
    gap: 2,
  },
  brandTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.ink,
    lineHeight: 18,
  },
  storeSelectorPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: COLORS.tealSoft,
    maxWidth: '100%',
  },
  storeSelectorText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: COLORS.teal,
    flexShrink: 1,
  },
  bellButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  bellBadge: {
    position: 'absolute',
    top: 9,
    right: 10,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: COLORS.primary,
  },
  scrollBody: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 24,
    gap: 14,
  },
  avatarCircle: {
    flex: 1,
    borderRadius: 22,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarCircleActive: {
    backgroundColor: COLORS.primary,
  },
  avatarInitials: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  avatarInitialsActive: {
    color: '#ffffff',
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingTop: 8,
    paddingHorizontal: 6,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingVertical: 2,
  },
  tabIconWrap: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
  },
  tabIconWrapActive: {
    backgroundColor: COLORS.primarySoft,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: '500',
    color: COLORS.muted,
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

