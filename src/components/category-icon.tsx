import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { CATEGORY_ICONS } from '@/lib/category-icons';
import { categoryLook } from '@/lib/category-look';

/** A small tinted square with the category's icon. Stands in for a product photo that isn't there. */
export function CategoryIcon({ name, size = 40 }: { name: string | null | undefined; size?: number }) {
  const look = categoryLook(name);
  const glyph = Math.round(size * 0.6);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.26),
        backgroundColor: look.tint,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Svg width={glyph} height={glyph} viewBox="0 0 24 24">
        <Path d={CATEGORY_ICONS[look.icon]} fill={look.ink} />
      </Svg>
    </View>
  );
}
