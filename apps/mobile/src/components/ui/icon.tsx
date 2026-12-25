import { SymbolView } from 'expo-symbols';
import type { ComponentProps } from 'react';
import type { ColorValue } from 'react-native';

import { colors } from '@/lib/theme';

type SymbolName = ComponentProps<typeof SymbolView>['name'];

/** SF Symbols on iOS, Material Symbols on Android/web — one cross-platform name map. */
const ICONS = {
  home: { ios: 'house.fill', android: 'home', web: 'home' },
  grid: { ios: 'square.grid.2x2.fill', android: 'grid_view', web: 'grid_view' },
  search: { ios: 'magnifyingglass', android: 'search', web: 'search' },
  cart: { ios: 'cart.fill', android: 'shopping_cart', web: 'shopping_cart' },
  person: { ios: 'person.crop.circle.fill', android: 'account_circle', web: 'account_circle' },
  heart: { ios: 'heart', android: 'favorite', web: 'favorite' },
  heartFill: { ios: 'heart.fill', android: 'favorite', web: 'favorite' },
  star: { ios: 'star.fill', android: 'star', web: 'star' },
  chevronRight: { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' },
  chevronDown: { ios: 'chevron.down', android: 'expand_more', web: 'expand_more' },
  back: { ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' },
  close: { ios: 'xmark', android: 'close', web: 'close' },
  plus: { ios: 'plus', android: 'add', web: 'add' },
  minus: { ios: 'minus', android: 'remove', web: 'remove' },
  trash: { ios: 'trash', android: 'delete', web: 'delete' },
  tag: { ios: 'tag.fill', android: 'sell', web: 'sell' },
  truck: { ios: 'shippingbox.fill', android: 'local_shipping', web: 'local_shipping' },
  location: { ios: 'mappin.and.ellipse', android: 'location_on', web: 'location_on' },
  bell: { ios: 'bell.fill', android: 'notifications', web: 'notifications' },
  box: { ios: 'shippingbox', android: 'inventory_2', web: 'inventory_2' },
  returns: { ios: 'arrow.uturn.left', android: 'assignment_return', web: 'assignment_return' },
  chat: { ios: 'bubble.left.and.bubble.right.fill', android: 'chat', web: 'chat' },
  sparkles: { ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' },
  shield: { ios: 'lock.shield', android: 'security', web: 'security' },
  logout: { ios: 'rectangle.portrait.and.arrow.right', android: 'logout', web: 'logout' },
  filter: { ios: 'line.3.horizontal.decrease', android: 'filter_list', web: 'filter_list' },
  sort: { ios: 'arrow.up.arrow.down', android: 'sort', web: 'sort' },
  check: { ios: 'checkmark', android: 'check', web: 'check' },
  checkCircle: { ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' },
  alert: { ios: 'exclamationmark.triangle.fill', android: 'warning', web: 'warning' },
  offline: { ios: 'wifi.slash', android: 'wifi_off', web: 'wifi_off' },
  edit: { ios: 'pencil', android: 'edit', web: 'edit' },
  send: { ios: 'paperplane.fill', android: 'send', web: 'send' },
  help: { ios: 'questionmark.circle.fill', android: 'help', web: 'help' },
  info: { ios: 'info.circle', android: 'info', web: 'info' },
  clock: { ios: 'clock', android: 'schedule', web: 'schedule' },
  bolt: { ios: 'bolt.fill', android: 'bolt', web: 'bolt' },
  lock: { ios: 'lock.fill', android: 'lock', web: 'lock' },
  mail: { ios: 'envelope.fill', android: 'mail', web: 'mail' },
  phone: { ios: 'phone.fill', android: 'call', web: 'call' },
  eye: { ios: 'eye', android: 'visibility', web: 'visibility' },
  eyeOff: { ios: 'eye.slash', android: 'visibility_off', web: 'visibility_off' },
  refresh: { ios: 'arrow.clockwise', android: 'refresh', web: 'refresh' },
  expand: { ios: 'arrow.up.left.and.arrow.down.right', android: 'open_in_full', web: 'open_in_full' },
  cash: { ios: 'banknote', android: 'payments', web: 'payments' },
  card: { ios: 'creditcard.fill', android: 'credit_card', web: 'credit_card' },
  receipt: { ios: 'doc.text', android: 'receipt_long', web: 'receipt_long' },
  review: { ios: 'square.and.pencil', android: 'rate_review', web: 'rate_review' },
  cancel: { ios: 'xmark.circle', android: 'cancel', web: 'cancel' },
  verified: { ios: 'checkmark.seal.fill', android: 'verified', web: 'verified' },
  store: { ios: 'storefront', android: 'storefront', web: 'storefront' },
  gift: { ios: 'gift.fill', android: 'redeem', web: 'redeem' },
} as const satisfies Record<string, SymbolName>;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 22, color = colors.text }: { name: IconName; size?: number; color?: ColorValue }) {
  return (
    <SymbolView
      name={ICONS[name] as SymbolName}
      size={size}
      tintColor={color}
      resizeMode="scaleAspectFit"
      style={{ width: size, height: size }}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}
