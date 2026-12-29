import {
  Settings2,
  Power,
  Palette,
  PanelLeft,
  Bell,
  LibraryBig,
  Layers3,
  Download,
  Cpu,
  UserRound,
  Info,
} from '../../icons'
import { languages } from '../../locales'
import type { Pref } from '../../types'
import { sorts } from '../../utils/library'
type Options = string[] | Record<string, string> | { min: number; max: number }
export type Row = [Pref, string, Options?]
export const categories = [
  'General',
  'Startup',
  'Appearance',
  'Navigation',
  'Notifications',
  'Library',
  'Platforms',
  'Downloads',
  'System',
  'Account',
  'About',
]
export const categoryIcons = [
  Settings2,
  Power,
  Palette,
  PanelLeft,
  Bell,
  LibraryBig,
  Layers3,
  Download,
  Cpu,
  UserRound,
  Info,
]
export const rows: Record<string, Row[]> = {
  General: [
    ['language', 'Language', languages],
    [
      'region',
      'Region',
      {
        '': 'Automatic',
        'en-US': 'United States',
        'en-GB': 'United Kingdom',
        'fr-FR': 'France',
        'de-DE': 'Germany',
        'es-ES': 'Spain',
        'pt-BR': 'Brazil',
        'ja-JP': 'Japan',
        'ko-KR': 'Korea',
        'zh-CN': 'China',
      },
    ],
    ['dateStyle', 'Date format', { short: 'Short', medium: 'Medium', long: 'Long' }],
    ['clock', 'Time format', { auto: 'Automatic', '12': '12 hour', '24': '24 hour' }],
    ['confirmExit', 'Confirm before exiting'],
    ['confirmRemove', 'Confirm before removing games'],
    ['updates', 'Automatically check for updates'],
  ],
  Startup: [
    ['startMinimized', 'Start minimized'],
    ['startTray', 'Start in system tray'],
    ['startPage', 'Startup page', ['Home', 'Library', 'Favorites', 'Last visited page']],
    ['restore', 'Restore previous page'],
    ['refresh', 'Refresh library on startup'],
  ],
  Appearance: [
    ['density', 'Interface density', ['Comfortable', 'Compact']],
    ['cardSize', 'Card size', { min: 138, max: 275 }],
    ['width', 'Sidebar width', { min: 185, max: 280 }],
    ['collapsed', 'Collapse sidebar'],
    ['animations', 'Interface animations'],
    ['reduced', 'Reduced motion'],
    ['backgrounds', 'Background artwork'],
    ['brightness', 'Artwork brightness', { min: 30, max: 100 }],
    ['font', 'Font size', { min: 12, max: 17 }],
  ],
  Navigation: [
    ['view', 'Library view', ['Grid', 'List', 'Compact']],
    ['sort', 'Sort by', sorts],
    ['showIcons', 'Show platform icons'],
    ['showNames', 'Show platform names in lists'],
    ['showTitles', 'Show game titles'],
    ['showPlaytime', 'Show playtime'],
    ['showHidden', 'Show hidden games'],
    ['remember', 'Remember library filters'],
    ['history', 'Navigation history'],
  ],
  Notifications: [
    ['notifications', 'Enable notifications'],
    ['silence', 'Silence while playing'],
    ['gameNotifications', 'Game detection notifications'],
    ['downloadNotifications', 'Download notifications'],
    ['updateNotifications', 'Update notifications'],
    ['platformNotifications', 'Platform notifications'],
    ['sound', 'Notification sounds'],
    ['desktop', 'Desktop notifications'],
  ],
  Library: [['onlineDetails', 'Automatically fetch Steam game details']],
  Downloads: [
    ['bandwidth', 'Artwork speed limit in MiB/s (0 = unlimited)', { min: 0, max: 100 }],
    ['concurrent', 'Concurrent artwork downloads', { min: 1, max: 4 }],
    ['pausePlaying', 'Pause artwork downloads while playing'],
    ['downloadNotifications', 'Download notifications'],
  ],
  System: [
    ['minimize', 'Minimize when a game starts'],
    ['closeTray', 'Close to system tray'],
    ['logs', 'Diagnostic logging'],
  ],
}
export const extra: Record<string, string[]> = {
  Appearance: ['Theme', 'Accent color'],
  Startup: ['Run on Windows startup'],
  Library: [
    'Refresh library',
    'Game directories',
    'Hidden games',
    'Duplicates',
    'Export library',
    'Import library',
    'Clear artwork cache',
    'Clear metadata cache',
  ],
  System: ['Open data folder', 'Open logs folder', 'Clear cache', 'Reset settings'],
  Account: ['Profile picture', 'Display name'],
  About: ['Check for updates', 'Changelog', 'Privacy', 'Credits'],
}
export const settingsIndex = categories.flatMap((category) =>
  [category, ...(rows[category] || []).map((r) => r[1]), ...(extra[category] || [])].map((label) => ({
    label,
    category,
  })),
)
