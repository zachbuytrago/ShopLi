import { Ionicons } from '@expo/vector-icons';
import { View } from 'react-native';

import { categoryLook } from '@/lib/category-look';

/** A small tinted square with the category's icon. Stands in for a product photo that isn't there. */
export function CategoryIcon({ name, size = 40 }: { name: string | null | undefined; size?: number }) {
  const look = categoryLook(name);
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
      <Ionicons name={look.icon} size={Math.round(size * 0.56)} color={look.ink} />
    </View>
  );
}
