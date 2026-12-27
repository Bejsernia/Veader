import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { navigationHeight } from './layout';

// The tab content and its grids must agree on the width left by the rail.
export function useTabLayout() {
  const { width, height, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const rail = width > height && width >= 600;
  const railWidth = rail ? Math.round(64 + 16 * Math.max(0, fontScale - 1)) : 0;
  return {
    rail,
    railWidth,
    width: width - insets.left - insets.right - railWidth,
    height,
    fontScale,
    bottomSpace: rail ? insets.bottom : navigationHeight(fontScale) + insets.bottom,
  };
}
