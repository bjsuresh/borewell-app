export interface NavLink {
  label: string;
  url: string;
  icon: string;
  hint?: string;
}

export interface NavGroup {
  title: string;
  links: NavLink[];
}

/** Single source for the sidebar, the mobile "More" hub and the bottom bar. */
export const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Overview',
    links: [{ label: 'Dashboard', url: '/dashboard', icon: 'grid-outline', hint: 'Today at a glance' }],
  },
  {
    title: 'Jobs',
    links: [
      { label: 'Jobs', url: '/jobs', icon: 'construct-outline', hint: 'Inquiry to paid, one card per job' },
      { label: 'Schedule', url: '/schedule', icon: 'calendar-outline', hint: 'Crew calendar, reassign' },
      { label: 'Site map', url: '/sites', icon: 'map-outline', hint: 'Every job site pinned' },
      { label: 'Drilling log', url: '/drilling', icon: 'layers-outline', hint: 'Depth, formation, casing, yield' },
      { label: 'AMC', url: '/amc', icon: 'shield-checkmark-outline', hint: 'Contracts, visits, renewals' },
    ],
  },
  {
    title: 'Rigs & bills',
    links: [
      { label: 'Bills', url: '/bills', icon: 'receipt-outline', hint: 'Bore points, step rates, slips' },
      { label: 'Fuel', url: '/fuel', icon: 'water-outline', hint: 'Company & agent diesel' },
      { label: 'Vehicles', url: '/vehicles', icon: 'bus-outline', hint: 'Rigs, compressors, support' },
    ],
  },
  {
    title: 'Money',
    links: [
      { label: 'GST billing', url: '/billing', icon: 'document-text-outline', hint: 'Quotations & tax invoices' },
      { label: 'Accounts', url: '/accounts', icon: 'wallet-outline', hint: 'Cash book, expenses, transfers' },
      { label: 'People', url: '/people', icon: 'people-outline', hint: 'Customers, agents, vendors' },
    ],
  },
  {
    title: 'Stock',
    links: [
      { label: 'Inventory', url: '/inventory', icon: 'cube-outline', hint: 'Bits, hammers, pipes, oil' },
      { label: 'Orders', url: '/orders', icon: 'cart-outline', hint: 'Purchase & sales orders' },
    ],
  },
  {
    title: 'Team',
    links: [{ label: 'Payroll', url: '/payroll', icon: 'id-card-outline', hint: 'Attendance, salary, advances' }],
  },
  {
    title: 'Insights',
    links: [
      { label: 'Reports', url: '/reports', icon: 'bar-chart-outline', hint: 'Jobs, GST, bills, fuel, vehicles' },
      { label: 'Settings', url: '/settings', icon: 'settings-outline', hint: 'Company, step rates, backup' },
    ],
  },
];
