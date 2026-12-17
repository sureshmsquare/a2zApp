import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../hooks/useAuth';
import { COLORS } from '../utils/theme';

export default function ModulePlaceholderScreen({ tab, onBackToDashboard }) {
  const { selectedStore, recordActivity } = useAuth();

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <View style={styles.iconBadge}>
          <Ionicons name={tab.activeIcon || tab.icon} size={28} color={COLORS.primary} />
        </View>

        <Text style={styles.title}>{tab.title || tab.label}</Text>
        <Text style={styles.description}>{tab.description}</Text>

        <View style={styles.storeTag}>
          <Ionicons name="storefront-outline" size={14} color={COLORS.teal} />
          <Text style={styles.storeTagText}>
            Active Branch: {selectedStore?.name || 'RetailA2Z Store'}
          </Text>
        </View>

        {Array.isArray(tab.highlights) && tab.highlights.length > 0 ? (
          <View style={styles.listCard}>
            <Text style={styles.listHeader}>KEY CAPABILITIES</Text>
            {tab.highlights.map((item) => (
              <View key={item} style={styles.listRow}>
                <Ionicons name="checkmark-circle-outline" size={16} color={COLORS.primary} />
                <Text style={styles.listText}>{item}</Text>
              </View>
            ))}
          </View>
        ) : null}

        <Pressable
          onPress={() => {
            recordActivity();
            onBackToDashboard?.();
          }}
          style={({ pressed }) => [
            styles.button,
            pressed && styles.buttonPressed,
          ]}
        >
          <Ionicons name="home-outline" size={17} color="#ffffff" />
          <Text style={styles.buttonText}>Back to Dashboard</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 22,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    gap: 12,
  },
  iconBadge: {
    width: 60,
    height: 60,
    borderRadius: 18,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 21,
    fontWeight: '700',
    color: COLORS.ink,
  },
  description: {
    fontSize: 13.5,
    color: COLORS.muted,
    textAlign: 'center',
    lineHeight: 20,
  },
  storeTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.tealSoft,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  storeTagText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.teal,
  },
  listCard: {
    width: '100%',
    backgroundColor: COLORS.background,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 8,
    marginTop: 4,
  },
  listHeader: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.7,
    color: COLORS.subtle,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  listText: {
    flex: 1,
    fontSize: 13,
    color: COLORS.text,
  },
  button: {
    width: '100%',
    height: 46,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 6,
  },
  buttonPressed: {
    opacity: 0.85,
  },
  buttonText: {
    color: '#ffffff',
    fontSize: 14.5,
    fontWeight: '600',
  },
});

