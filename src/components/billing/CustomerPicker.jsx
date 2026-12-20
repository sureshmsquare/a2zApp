import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { customerApi } from '../../api/customerApi';
import { classifyBillingError } from '../../utils/billingHelpers';
import { COLORS } from '../../utils/theme';

const SEARCH_DEBOUNCE_MS = 250;

export default function CustomerPicker({
  onSelect,
  disabled = false,
  canSearchCustomers = true,
  placeholder = 'Search customer (name, mobile, code)...',
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [hasSearched, setHasSearched] = useState(false);

  const debounceRef = useRef(null);
  const abortControllerRef = useRef(null);
  const requestSeqRef = useRef(0);

  const cleanQuery = query.trim();

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      if (abortControllerRef.current) abortControllerRef.current.abort();
    };
  }, []);

  const handleQueryChange = (text) => {
    setQuery(text);
    setSearchError('');

    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }

    const trimmed = String(text || '').trim();
    if (!canSearchCustomers || disabled || trimmed.length < 2) {
      requestSeqRef.current += 1;
      setResults([]);
      setLoading(false);
      setHasSearched(false);
      return;
    }

    setLoading(true);
    const seq = ++requestSeqRef.current;

    debounceRef.current = setTimeout(async () => {
      const controller =
        typeof AbortController !== 'undefined' ? new AbortController() : null;
      abortControllerRef.current = controller;

      try {
        const res = await customerApi.getCustomers(
          { search: trimmed, limit: 8 },
          controller ? { signal: controller.signal } : {}
        );
        if (seq !== requestSeqRef.current) return;
        const list = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
        setResults(list);
        setHasSearched(true);
        setSearchError('');
      } catch (err) {
        if (seq !== requestSeqRef.current) return;
        const classified = classifyBillingError(err, 'Failed to search customers.');
        if (classified.isCanceled) return;
        setResults([]);
        setHasSearched(true);
        setSearchError(
          classified.isForbidden
            ? 'Missing Customers permission to search store customers.'
            : classified.message
        );
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
        }
      }
    }, SEARCH_DEBOUNCE_MS);
  };

  const handleSelectCustomer = (cust) => {
    if (!cust || disabled) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (abortControllerRef.current) abortControllerRef.current.abort();
    requestSeqRef.current += 1;
    setQuery('');
    setResults([]);
    setHasSearched(false);
    setSearchError('');
    setLoading(false);
    onSelect?.(cust);
  };

  if (!canSearchCustomers) {
    return (
      <View style={styles.permissionNotice}>
        <Ionicons name="lock-closed-outline" size={15} color={COLORS.muted} />
        <Text style={styles.permissionNoticeText}>
          Customer search requires Customers module permission.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.inputRow}>
        <Ionicons name="search-outline" size={17} color={COLORS.subtle} />
        <TextInput
          value={query}
          editable={!disabled}
          onChangeText={handleQueryChange}
          placeholder={placeholder}
          placeholderTextColor={COLORS.subtle}
          style={styles.input}
          autoCorrect={false}
          returnKeyType="search"
        />
        {loading ? (
          <ActivityIndicator size="small" color={COLORS.primary} />
        ) : query.length > 0 ? (
          <Pressable
            onPress={() => handleQueryChange('')}
            hitSlop={8}
            accessibilityLabel="Clear customer search"
          >
            <Ionicons name="close-circle" size={17} color={COLORS.subtle} />
          </Pressable>
        ) : null}
      </View>

      {cleanQuery.length === 1 ? (
        <Text style={styles.helperText}>Type at least 2 characters to search...</Text>
      ) : null}

      {searchError ? (
        <View style={styles.errorBox}>
          <Ionicons name="alert-circle-outline" size={15} color={COLORS.error} />
          <Text style={styles.errorText}>{searchError}</Text>
        </View>
      ) : null}

      {cleanQuery.length >= 2 && hasSearched && !loading && !searchError ? (
        results.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>
              No customers found matching &quot;{cleanQuery}&quot;.
            </Text>
          </View>
        ) : (
          <View style={styles.resultsCard}>
            {results.map((cust, idx) => {
              const custId = cust._id || cust.id;
              return (
                <Pressable
                  key={custId || idx}
                  onPress={() => handleSelectCustomer(cust)}
                  style={({ pressed }) => [
                    styles.resultRow,
                    idx > 0 && styles.resultDivider,
                    pressed && styles.resultPressed,
                  ]}
                >
                  <View style={styles.resultMeta}>
                    <View style={styles.nameLine}>
                      <Text style={styles.custName} numberOfLines={1}>
                        {cust.name}
                      </Text>
                      {cust.customer_code ? (
                        <View style={styles.codeBadge}>
                          <Text style={styles.codeBadgeText}>{cust.customer_code}</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.custSubtext} numberOfLines={1}>
                      {cust.mobile || 'No mobile'}
                      {cust.locality ? ` • ${cust.locality}` : ''}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.creditTag,
                      cust.credit_enabled ? styles.creditTagActive : styles.creditTagNone,
                    ]}
                  >
                    <Text
                      style={[
                        styles.creditTagText,
                        cust.credit_enabled
                          ? styles.creditTagTextActive
                          : styles.creditTagTextNone,
                      ]}
                    >
                      {cust.credit_enabled ? 'Credit active' : 'No credit'}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 8,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 10,
    height: 44,
  },
  input: {
    flex: 1,
    fontSize: 13.5,
    color: COLORS.ink,
    paddingVertical: 6,
  },
  helperText: {
    fontSize: 11.5,
    color: COLORS.subtle,
    paddingHorizontal: 2,
  },
  permissionNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.background,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  permissionNoticeText: {
    flex: 1,
    fontSize: 12,
    color: COLORS.muted,
    fontWeight: '500',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    borderRadius: 10,
    padding: 9,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    color: COLORS.error,
    fontWeight: '600',
  },
  emptyBox: {
    backgroundColor: COLORS.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 12.5,
    color: COLORS.muted,
  },
  resultsCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    overflow: 'hidden',
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  resultDivider: {
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
  },
  resultPressed: {
    backgroundColor: COLORS.primaryTint,
  },
  resultMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  nameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  custName: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.ink,
    flexShrink: 1,
  },
  codeBadge: {
    backgroundColor: '#f1f5f9',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 5,
  },
  codeBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: COLORS.muted,
  },
  custSubtext: {
    fontSize: 12,
    color: COLORS.muted,
  },
  creditTag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  creditTagActive: {
    backgroundColor: COLORS.tealSoft,
    borderColor: '#b7e4df',
  },
  creditTagNone: {
    backgroundColor: '#f1f5f9',
    borderColor: COLORS.border,
  },
  creditTagText: {
    fontSize: 11,
    fontWeight: '700',
  },
  creditTagTextActive: {
    color: COLORS.teal,
  },
  creditTagTextNone: {
    color: COLORS.muted,
  },
});

