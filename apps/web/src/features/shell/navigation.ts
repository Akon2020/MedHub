import {
  CalendarClock,
  FileHeart,
  FlaskConical,
  Gauge,
  HandCoins,
  LayoutGrid,
  ListOrdered,
  Pill,
  Repeat,
  Settings,
  Stethoscope,
  Users,
  type LucideIcon,
} from 'lucide-react';

export type NavItem = {
  key: string;
  href: string;
  icon: LucideIcon;
  /** Roadmap week when the module is not built yet. */
  soon?: string;
  permission?: string;
};

export type NavGroup = { key: string | null; items: NavItem[] };

export const NAVIGATION: NavGroup[] = [
  { key: null, items: [{ key: 'dashboard', href: '/app', icon: LayoutGrid }] },
  {
    key: 'clinical',
    items: [
      { key: 'patients', href: '/app/patients', icon: Users, permission: 'patient:read' },
      { key: 'queues', href: '/app/files', icon: ListOrdered, permission: 'queue:read' },
      {
        key: 'appointments',
        href: '/app/rendez-vous',
        icon: CalendarClock,
        permission: 'appointment:read',
      },
      {
        key: 'programs',
        href: '/app/programmes',
        icon: Repeat,
        permission: 'clinical_record:read',
      },
      {
        key: 'consultations',
        href: '/app/consultation',
        icon: Stethoscope,
        permission: 'clinical_record:sign',
      },
    ],
  },
  {
    key: 'diagnostics',
    items: [
      { key: 'laboratory', href: '/app/bientot?m=laboratory', icon: FlaskConical, soon: 'S13' },
    ],
  },
  {
    key: 'operations',
    items: [{ key: 'pharmacy', href: '/app/bientot?m=pharmacy', icon: Pill, soon: 'S12' }],
  },
  {
    key: 'finance',
    items: [
      { key: 'billing', href: '/app/caisse', icon: HandCoins, permission: 'invoice:read' },
      {
        key: 'contracts',
        href: '/app/caisse/tiers',
        icon: FileHeart,
        permission: 'payer_invoice:read',
      },
    ],
  },
  {
    key: 'system',
    items: [
      {
        key: 'settings',
        href: '/app/parametres',
        icon: Settings,
        permission: 'configuration:read',
      },
      { key: 'diagnostic', href: '/app/diagnostic', icon: Gauge },
    ],
  },
];

export const SOON_WEEKS: Record<string, string> = Object.fromEntries(
  NAVIGATION.flatMap((g) => g.items)
    .filter((i) => i.soon)
    .map((i) => [i.key, i.soon as string]),
);
