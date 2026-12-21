export const ALL_MAIN_TABS = [
  {
    key: 'dashboard',
    label: 'Home',
    icon: 'home-outline',
    activeIcon: 'home',
    permission: null,
    title: 'Dashboard',
    description: 'Daily sales summary, store overview, and quick shortcuts.',
    highlights: ['Daily sales & billing overview', 'Store alerts & quick navigation'],
  },
  {
    key: 'sales',
    label: 'Sales & Invoices',
    icon: 'receipt-outline',
    activeIcon: 'receipt',
    permission: 'sales',
    title: 'Sales & Invoices',
    description: 'Browse store invoices, receipts, and payment status.',
    highlights: ['Invoice search & history', 'Receipt sharing & payment tracking'],
  },
  {
    key: 'billing',
    label: 'Billing',
    icon: 'calculator-outline',
    activeIcon: 'calculator',
    permission: 'billing',
    title: 'Billing',
    description: 'Create GST and non-GST invoices for walk-in and credit customers.',
    highlights: ['Quick item lookup & list billing', 'Cash, UPI, Card & Credit settlement'],
  },
  {
    key: 'reports',
    label: 'Reports',
    icon: 'bar-chart-outline',
    activeIcon: 'bar-chart',
    permission: 'reports',
    title: 'Reports',
    description: 'Monitor store sales performance, tax summaries, and stock health.',
    highlights: ['Daily & monthly sales breakdown', 'GST & credit summary views'],
  },
  /* Temporarily hidden from bottom navigation (screens & business logic preserved):
  {
    key: 'customers',
    label: 'Customers',
    icon: 'people-outline',
    activeIcon: 'people',
    permission: 'customers',
    title: 'Customer Master',
    description: 'Manage store customers, contact details, and credit profiles.',
    highlights: ['Customer search & profiles', 'Credit limits & ledger balances'],
  },
  {
    key: 'items',
    label: 'Items',
    icon: 'pricetags-outline',
    activeIcon: 'pricetags',
    permission: 'inventory',
    title: 'Item Master',
    description: 'Browse catalog SKUs, pricing, tax slabs, and unit configurations.',
    highlights: ['Product code & name search', 'Selling prices & GST rates'],
  },
  {
    key: 'suppliers',
    label: 'Suppliers',
    icon: 'business-outline',
    activeIcon: 'business',
    permission: 'inventory',
    title: 'Suppliers',
    description: 'View vendor directory, GST details, and purchase contacts.',
    highlights: ['Supplier directory & contacts', 'Linked purchase history'],
  },
  */
  {
    key: 'settings',
    label: 'Settings',
    icon: 'settings-outline',
    activeIcon: 'settings',
    permission: 'settings',
    title: 'Settings',
    description: 'Configure company details, tax preferences, billing rules, and staff access.',
    highlights: ['Company & receipt preferences', 'Tax, stock & payment controls'],
  },
];

export const ALL_WORKSPACE_MODULES = [
  {
    key: 'billing',
    tabKey: 'billing',
    title: 'Billing',
    subtitle: 'Create bills & instant customer invoices',
    icon: 'receipt-outline',
    activeIcon: 'receipt',
    tone: 'orange',
    permission: 'billing',
    description: 'Create GST and non-GST invoices for walk-in and credit customers.',
    highlights: ['Quick item lookup & list billing', 'Cash, UPI, Card & Credit settlement'],
  },
  {
    key: 'sales',
    tabKey: 'sales',
    title: 'Sales & Invoices',
    subtitle: 'Invoice history, receipts & payment status',
    icon: 'document-text-outline',
    activeIcon: 'document-text',
    tone: 'teal',
    permission: 'sales',
    description: 'Browse store invoices, receipts, and payment status.',
    highlights: ['Invoice search & history', 'Receipt sharing & payment tracking'],
  },
  /* Temporarily hidden from Dashboard Workspace (routes, icons & business logic preserved):
  {
    key: 'inventory',
    tabKey: 'inventory',
    title: 'Inventory',
    subtitle: 'Stock balances, pricing & low-stock alerts',
    icon: 'cube-outline',
    activeIcon: 'cube',
    tone: 'orange',
    permission: 'inventory',
    description: 'Check live item stock balances, pricing, and low-stock items.',
    highlights: ['SKU & product code lookup', 'Stock levels & alert thresholds'],
  },
  {
    key: 'reports',
    tabKey: 'reports',
    title: 'Reports',
    subtitle: 'Daily sales summaries & GST insights',
    icon: 'bar-chart-outline',
    activeIcon: 'bar-chart',
    tone: 'teal',
    permission: 'reports',
    description: 'Monitor store sales performance, tax summaries, and stock health.',
    highlights: ['Daily & monthly sales breakdown', 'GST & credit summary views'],
  },
  */
  // TODO: Re-enable Credit & Collections menu item in Dashboard Workspace once ready for rollout
  /* Temporarily hidden from Dashboard Workspace (routes, screens & business logic preserved):
  {
    key: 'collections',
    tabKey: 'collections',
    title: 'Credit & Collections',
    subtitle: 'Track customer dues & collect payments',
    icon: 'wallet-outline',
    activeIcon: 'wallet',
    tone: 'orange',
    permissionsAny: ['billing', 'customers'],
    description: 'Manage outstanding credit balances, payment logs, and overdue reminders.',
    highlights: ['Pending dues by customer', 'Payment collection recording'],
  },
  */
  {
    key: 'approvals',
    tabKey: 'approvals',
    title: 'Approvals',
    subtitle: 'Review pending draft & bill approvals',
    icon: 'checkmark-done-circle-outline',
    activeIcon: 'checkmark-done-circle',
    tone: 'teal',
    adminOnly: true,
    description: 'Approve or reject staff billing requests, discounts, and credit overrides.',
    highlights: ['Pending approval queue', 'Discount & credit review logs'],
  },
  /* Temporarily hidden from Dashboard Workspace:
  {
    key: 'purchases',
    tabKey: 'purchases',
    title: 'Purchases',
    subtitle: 'Stock inward entries & supplier bills',
    icon: 'cart-outline',
    activeIcon: 'cart',
    tone: 'orange',
    permission: 'inventory',
    description: 'Record supplier purchase bills and inward inventory batches.',
    highlights: ['Purchase entry tracking', 'Supplier invoice & batch stock updates'],
  },
  */
];

const ROLE_DEFAULT_TAB_KEYS = {
  // Temporarily swapped from ['dashboard', 'customers'] while Customers tab is hidden
  salesman: ['dashboard', 'sales', 'billing'],
  collections: ['dashboard', 'sales'],
};

const ROLE_DEFAULT_WORKSPACE_KEYS = {
  salesman: ['billing', 'sales', 'collections'],
  collections: ['sales', 'collections'],
};

export function getVisibleTabsForUser(user) {
  const role = user?.role || 'salesman';
  const permissions = Array.isArray(user?.permissions) ? user.permissions : [];

  if (role === 'admin') {
    return ALL_MAIN_TABS;
  }

  if (permissions.length > 0) {
    return ALL_MAIN_TABS.filter(
      (tab) => tab.permission === null || permissions.includes(tab.permission)
    );
  }

  const fallbackKeys = ROLE_DEFAULT_TAB_KEYS[role] || ['dashboard'];
  return ALL_MAIN_TABS.filter((tab) => fallbackKeys.includes(tab.key));
}

export function getVisibleWorkspaceModulesForUser(user) {
  const role = user?.role || 'salesman';
  const permissions = Array.isArray(user?.permissions) ? user.permissions : [];

  if (role === 'admin') {
    return ALL_WORKSPACE_MODULES;
  }

  if (permissions.length > 0) {
    return ALL_WORKSPACE_MODULES.filter((mod) => {
      if (mod.adminOnly) return false;
      if (Array.isArray(mod.permissionsAny)) {
        return mod.permissionsAny.some((p) => permissions.includes(p));
      }
      return mod.permission ? permissions.includes(mod.permission) : true;
    });
  }

  const fallbackKeys = ROLE_DEFAULT_WORKSPACE_KEYS[role] || [];
  return ALL_WORKSPACE_MODULES.filter((mod) => fallbackKeys.includes(mod.key));
}

export function findScreenForUser(user, key) {
  const tabs = getVisibleTabsForUser(user);
  const matchedTab = tabs.find((tab) => tab.key === key);
  if (matchedTab) {
    return matchedTab;
  }

  const workspaceModules = getVisibleWorkspaceModulesForUser(user);
  const matchedWorkspace = workspaceModules.find((mod) => mod.key === key);
  if (matchedWorkspace) {
    return matchedWorkspace;
  }

  return null;
}
