import React, { useState } from 'react';
import { Keyboard, TextInput, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { c, IconButton, s, T, Tap } from './ApprovalsUi';
import { filters, pageCount, types } from '../../utils/approvalsModel';

export function Controls({
  allowedTypes,
  q,
  change,
  search,
  setSearch,
  pendingCounts = { pendingDiscounts: 0, pendingCreditOverrides: 0 },
}) {
  const { width, fontScale } = useWindowDimensions();
  const narrow = width < 365 || fontScale > 1.1;
  const stack = width < 315 || fontScale > 1.34;

  const badgeByType = {
    discount: pendingCounts?.pendingDiscounts || 0,
    credit: pendingCounts?.pendingCreditOverrides || 0,
  };
  const currentPendingCount = badgeByType[q.type] || 0;

  return (
    <>
      {allowedTypes.length > 1 ? (
        <View
          style={[
            s.row,
            {
              padding: 4,
              borderRadius: 17,
              gap: 4,
              borderWidth: 1,
              borderColor: c.line,
              backgroundColor: '#fff',
              flexDirection: stack ? 'column' : 'row',
              alignItems: 'stretch',
            },
          ]}
        >
          {allowedTypes.map((type) => {
            const active = type === q.type;
            const iconName = type === 'discount' ? 'pricetag-outline' : 'card-outline';
            const count = badgeByType[type] || 0;
            return (
              <Tap
                key={type}
                selected={active}
                label={types[type]}
                onPress={() => {
                  if (!active) change({ type });
                }}
                style={[
                  s.row,
                  !stack && s.flex,
                  {
                    paddingHorizontal: 6,
                    paddingVertical: 7,
                    borderRadius: 13,
                    minHeight: 44,
                    gap: 5,
                    justifyContent: 'center',
                    backgroundColor: active ? '#FFECD8' : '#fff',
                  },
                ]}
              >
                {!narrow && <Ionicons name={iconName} size={17} color={active ? c.rust : c.muted} />}
                <T
                  weight={active ? 700 : 600}
                  color={active ? c.rust : c.muted}
                  size={narrow ? 12.5 : 13.5}
                  style={{ textAlign: 'center' }}
                  numberOfLines={1}
                >
                  {types[type]}
                </T>
                {count > 0 && (
                  <View
                    style={{
                      minWidth: 20,
                      height: 20,
                      paddingHorizontal: 6,
                      borderRadius: 10,
                      backgroundColor: active ? c.orange : '#EFECE7',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <T size={11} weight={800} color={active ? '#fff' : c.ink}>
                      {count > 99 ? '99+' : count}
                    </T>
                  </View>
                )}
              </Tap>
            );
          })}
        </View>
      ) : (
        <T size={18} weight={700}>
          {types[q.type]}
        </T>
      )}

      <View
        style={[
          s.row,
          {
            gap: 9,
            borderRadius: 14,
            backgroundColor: 'white',
            borderColor: '#E3E2E0',
            borderWidth: 1,
            paddingLeft: 13,
          },
        ]}
      >
        <Ionicons name="search" color="#778396" size={18} />
        <TextInput
          style={[
            s.flex,
            { minHeight: 44, paddingRight: 6, fontSize: 14, color: c.ink, paddingVertical: 8 },
          ]}
          accessibilityLabel="Search requests"
          placeholder="Search draft #, customer or mobile"
          placeholderTextColor="#788290"
          autoCorrect={false}
          autoCapitalize="none"
          value={search}
          onChangeText={setSearch}
          returnKeyType="search"
          onSubmitEditing={() => Keyboard.dismiss()}
        />
        {!!search && (
          <Tap
            label="Clear search"
            onPress={() => setSearch('')}
            style={{ width: 42, height: 42, alignItems: 'center', justifyContent: 'center' }}
          >
            <Ionicons name="close" size={17} color={c.muted} />
          </Tap>
        )}
      </View>

      <View style={[s.row, { gap: 6, flexWrap: 'wrap', marginVertical: -2 }]}>
        {Object.entries(filters).map(([key, label]) => {
          const active = key === q.status;
          const displayText =
            key === 'all'
              ? 'All'
              : key === 'pending' && currentPendingCount > 0
                ? `${label} (${currentPendingCount})`
                : label;

          return (
            <Tap
              label={label}
              selected={active}
              key={key}
              onPress={() => {
                if (!active) change({ status: key });
              }}
              style={{ minHeight: 40, justifyContent: 'center', flexGrow: 1 }}
            >
              <View
                style={{
                  paddingVertical: 7,
                  paddingHorizontal: narrow ? 6 : 10,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: 19,
                  borderWidth: 1,
                  borderColor: active ? c.orange : '#E4E1DB',
                  backgroundColor: active ? c.orange : 'white',
                }}
              >
                <T
                  size={narrow ? 12 : 12.5}
                  weight={active ? 700 : 600}
                  color={active ? 'white' : '#505B6C'}
                  numberOfLines={1}
                >
                  {displayText}
                </T>
              </View>
            </Tap>
          );
        })}
      </View>
    </>
  );
}

export function Pagination({ q, total, change, sizes = [10, 15, 25, 50] }) {
  const [open, setOpen] = useState(false);
  const pages = pageCount(total, q.size);

  return (
    <View style={{ gap: 6 }}>
      <View style={[s.row, { gap: 9, flexWrap: 'wrap', justifyContent: 'space-between' }]}>
        <Tap
          label="Rows per page"
          disabled={sizes.length < 2}
          onPress={() => setOpen((v) => !v)}
          style={[s.row, { minHeight: 42, gap: 5, paddingHorizontal: 4 }]}
        >
          <T size={13} color={c.muted}>
            Rows
          </T>
          <T size={13} weight={700}>
            {q.size}
          </T>
          {sizes.length > 1 && <Ionicons name="chevron-down" size={15} color={c.muted} />}
        </Tap>

        <View style={[s.row, { gap: 10 }]}>
          <IconButton
            label="Previous page"
            iconName="chevron-back"
            disabled={q.page <= 1}
            click={() => change({ page: q.page - 1 })}
          />
          <T size={13} weight={600}>
            {q.page} / {pages}
          </T>
          <IconButton
            label="Next page"
            iconName="chevron-forward"
            disabled={q.page >= pages}
            click={() => change({ page: q.page + 1 })}
          />
        </View>
      </View>

      {open && (
        <View style={[s.row, s.card, { padding: 4, flexWrap: 'wrap' }]}>
          {sizes.map((size) => (
            <Tap
              key={size}
              label={size + ' rows'}
              selected={q.size === size}
              onPress={() => {
                setOpen(false);
                change({ size });
              }}
              style={{
                flexGrow: 1,
                minWidth: 48,
                minHeight: 42,
                borderRadius: 14,
                justifyContent: 'center',
                alignItems: 'center',
                backgroundColor: q.size === size ? c.pale : '#fff',
              }}
            >
              <T weight={700} color={q.size === size ? c.rust : c.ink}>
                {size}
              </T>
            </Tap>
          ))}
        </View>
      )}
    </View>
  );
}

