import { get } from '../stores/app'
import { t } from '../locales'
export const nav = ['Home', 'Library', 'Favorites', 'Collections', 'Discover', 'Downloads'] as const
export const profile = () => get().p.username.trim() || t('Guest')
export const artName = (s: string) => t('Artwork') + ' · ' + s
