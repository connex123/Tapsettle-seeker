import { useSafeAreaInsets } from 'react-native-safe-area-context'

/** Floating tab bar geometry (kept in sync with ui/tabbar.tsx). */
export const TAB_BAR_HEIGHT = 70
export const TAB_BAR_GAP = 4

/** Distance from the screen bottom to the tab bar's bottom edge. */
export function tabBarBottom(insetBottom: number) {
  return Math.max(insetBottom, 12) + TAB_BAR_GAP
}

/**
 * Distance from the screen bottom to the top of the floating tab bar. Includes the
 * system navigation inset, which is ~48pt on 3-button navigation and ~16–24pt on
 * gesture navigation, so content and footers never sit underneath the bar.
 */
export function useTabBarTop() {
  const insets = useSafeAreaInsets()
  return tabBarBottom(insets.bottom) + TAB_BAR_HEIGHT
}
