/**
 * Replace only the old Stock alert / Default GST row below Today's sales.
 * Accept the current store's authorized dashboard summary, normalized by the host.
 * Amounts are integer paise, counts are integers. Bind these props to the same
 * dashboard fields and business day as the web client. Omit unauthorized metrics.
 * Leave the existing refresh, sales, workspace and navigation logic in the host.
 */
import React from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

const ink = '#161D2B';
const muted = '#646D7C';
const dash = '—';

const Wallet = ({ color, size }) => (
  <Ionicons name="wallet-outline" color={color} size={size} />
);
const Layers = ({ color, size }) => (
  <Ionicons name="layers-outline" color={color} size={size} />
);
const TriangleAlert = ({ color, size }) => (
  <Ionicons name="warning-outline" color={color} size={size} />
);

function money(paise) {
  if (!Number.isSafeInteger(paise)) return dash;
  const digits = String(Math.abs(paise)).padStart(3, '0');
  const whole = digits.slice(0, -2);
  const head = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return (paise < 0 ? '−' : '') + '₹' + (head ? head + ',' : '') + whole.slice(-3) + '.' + digits.slice(-2);
}

function countLabel(value, noun) {
  if (!Number.isSafeInteger(value) || value < 0) return dash;
  return value + ' ' + noun + (value === 1 ? '' : 's');
}

function Badge({ Icon, tint, background, size = 30 }) {
  return (
    <View style={[styles.badge, { backgroundColor: background, width: size, height: size }]}>
      <Icon color={tint} size={Math.round(size * 0.58)} />
    </View>
  );
}

function Figure({ value, color, compact }) {
  return (
    <Text
      style={[styles.amount, { color, fontSize: compact ? 19 : 22 }]}
      adjustsFontSizeToFit
      minimumFontScale={0.75}
    >
      {value}
    </Text>
  );
}

function BalanceCard({ title, amount, subtitle, Icon, tint, background, amountColor, stacked, narrow }) {
  return (
    <View
      accessible
      accessibilityLabel={[title, amount, subtitle].join(', ')}
      style={[styles.card, !stacked && styles.equal, narrow && styles.narrow]}
    >
      <View style={[styles.row, styles.balanceHeading]}>
        <Badge Icon={Icon} tint={tint} background={background} size={narrow ? 26 : 29} />
        <Text style={[styles.title, { fontSize: narrow ? 13 : 14 }]}>{title}</Text>
      </View>
      <Figure value={amount} color={amountColor} compact={amount.length > 10 || narrow} />
      <Text style={styles.caption}>{subtitle}</Text>
    </View>
  );
}

export default function DashboardMetrics({
  collectionsPaise,
  outstandingPaise,
  unpaidInvoiceCount,
  overduePaise,
  overdueCustomerCount,
  loading = false,
  error = false,
  showCollections = true,
  showOutstanding = true,
  showOverdue = true,
}) {
  const { width, fontScale } = useWindowDimensions();
  const narrow = width < 380;
  const unavailable = loading || error;
  const display = (value) => (loading ? '…' : error ? dash : money(value));
  const collections = display(collectionsPaise);
  const outstanding = display(outstandingPaise);
  const overdue = display(overduePaise);
  const longAmount = Math.max(showOutstanding ? outstanding.length : 0, showOverdue ? overdue.length : 0);
  const stacked = width < 320 || fontScale > 1.17 || longAmount * 13 * fontScale > (width - 104) / 2;
  const separateAmount = width < 350 || fontScale > 1.1 || collections.length * 14 > width - 290;
  if (!showCollections && !showOutstanding && !showOverdue) return null;

  return (
    <View style={styles.grid}>
      {showCollections && (
        <View
          style={[styles.card, !separateAmount && styles.row, styles.collections]}
          accessible
          accessibilityLabel={"Today's Collections, " + collections + ', across payment modes'}
        >
          <View style={[styles.row, styles.collectionLabel, !separateAmount && styles.equal]}>
            <Badge Icon={Wallet} tint="#07876D" background="#E1F7EF" size={39} />
            <View style={styles.equal}>
              <Text style={styles.title}>Today&apos;s Collections</Text>
              <Text style={styles.caption}>Across payment modes</Text>
            </View>
          </View>
          <Figure value={collections} color="#08765F" compact={collections.length > 12} />
        </View>
      )}
      {(showOutstanding || showOverdue) && (
        <View style={[styles.grid, !stacked && styles.columns]}>
          {showOutstanding && (
            <BalanceCard
              title="Total Outstanding"
              amount={outstanding}
              amountColor={ink}
              subtitle={unavailable ? dash : countLabel(unpaidInvoiceCount, 'unpaid invoice')}
              Icon={Layers}
              tint="#CB5F0C"
              background="#FFF0DE"
              stacked={stacked}
              narrow={narrow}
            />
          )}
          {showOverdue && (
            <BalanceCard
              title="Overdue Amount"
              amount={overdue}
              amountColor={
                !unavailable && Number.isSafeInteger(overduePaise) && overduePaise > 0 ? '#BC3532' : ink
              }
              subtitle={unavailable ? dash : countLabel(overdueCustomerCount, 'customer')}
              Icon={TriangleAlert}
              tint="#C63C35"
              background="#FFEBE8"
              stacked={stacked}
              narrow={narrow}
            />
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  columns: { flexDirection: 'row', alignItems: 'stretch' },
  equal: { flex: 1, minWidth: 0 },
  card: {
    padding: 14,
    borderRadius: 19,
    borderColor: '#EAE5DF',
    borderWidth: 1,
    backgroundColor: '#FFFFFF',
    gap: 4,
    elevation: 2,
    shadowColor: '#583416',
    shadowOpacity: 0.055,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
  },
  narrow: { paddingHorizontal: 11 },
  badge: { alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  collections: { gap: 10, paddingVertical: 16 },
  collectionLabel: { gap: 10 },
  balanceHeading: { flexGrow: 1, gap: 7, marginBottom: 4 },
  title: { color: ink, fontSize: 15, fontWeight: '700', flexShrink: 1, letterSpacing: -0.3 },
  amount: { color: ink, fontWeight: '800', fontVariant: ['tabular-nums'], letterSpacing: -0.65 },
  caption: { color: muted, fontSize: 13, marginTop: 2 },
});

