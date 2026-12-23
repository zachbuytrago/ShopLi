import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { BarcodeScanner } from '@/components/barcode-scanner';
import { KeyboardScroll, KeyboardView } from '@/components/keyboard';
import { LinkBarcode } from '@/components/link-barcode';
import { ProductCard } from '@/components/product-card';
import { Button, Card, Field, Heading, Muted } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { barcodeVariants } from '@/lib/barcode';
import { useCatalog } from '@/lib/catalog';
import { guessCategory, storeCategory } from '@/lib/auto-category';
import { lookUpProduct, type ProductInfo } from '@/lib/library';
import type { ProductRow } from '@/lib/types';

type Result =
  | { kind: 'found'; code: string; product: ProductRow }
  | { kind: 'unknown'; code: string; online: ProductInfo | null | 'loading' };

// One scanner: point it at a barcode to see the price. Unknown barcodes offer Quick Add.
export default function ScanScreen() {
  const router = useRouter();
  const { active, userId } = useAuth();
  const catalog = useCatalog();
  const [result, setResult] = useState<Result | null>(null);
  const [typed, setTyped] = useState('');

  if (!active || !userId) return null;
  const canManage = active.role !== 'cashier';

  async function handleCode(raw: string) {
    const code = raw.trim();
    if (!code) return;
    // Searches read the local copy, so this answers at once, even without a connection.
    for (const variant of barcodeVariants(code)) {
      const product = catalog.byBarcode(variant);
      if (product) {
        setResult({ kind: 'found', code, product });
        return;
      }
    }
    if (!canManage) {
      setResult({ kind: 'unknown', code, online: null });
      return;
    }
    setResult({ kind: 'unknown', code, online: 'loading' });
    const online = await lookUpProduct(code);
    setResult((current) =>
      current && current.kind === 'unknown' && current.code === code ? { ...current, online } : current,
    );
  }

  function categoryFor(info: ProductInfo): string {
    const mine = catalog.categories.map((c) => c.name);
    return info.category ? storeCategory(info.category, mine) : (guessCategory(info.name, mine, info.categories) ?? '');
  }

  function scanNext() {
    setResult(null);
    setTyped('');
  }

  // After a "found" result, keep showing the live copy so a price edit or flag shows straight away.
  const shownProduct = result?.kind === 'found' ? (catalog.byId(result.product.id) ?? result.product) : null;

  return (
    <KeyboardView style={styles.page}>
      <KeyboardScroll contentContainerStyle={styles.content}>
        <BarcodeScanner onScan={handleCode} paused={result !== null} />

        {result === null ? (
          <Card>
            <Muted>Point the camera at a barcode, or type it (a USB barcode scanner works too).</Muted>
            <Field
              label="Barcode"
              value={typed}
              onChangeText={setTyped}
              keyboardType="number-pad"
              returnKeyType="search"
              onSubmitEditing={() => handleCode(typed)}
              placeholder="4800016123456"
            />
            <Button title="Look up" onPress={() => handleCode(typed)} variant="secondary" disabled={!typed.trim()} />
          </Card>
        ) : null}

        {shownProduct ? (
          <>
            <ProductCard
              product={shownProduct}
              categoryName={catalog.categoryName(shownProduct.category_id)}
              updatedByName={catalog.memberName(shownProduct.updated_by)}
              currency={active.store.currency}
              canManage={canManage}
              myUserId={userId}
              onChange={catalog.applyLocal}
              onEdit={(product) => router.navigate({ pathname: '/product-form', params: { id: product.id } })}
            />
            <Button title="Scan next" onPress={scanNext} />
          </>
        ) : null}

        {result?.kind === 'unknown' ? (
          <>
            <Card>
              <Heading>Not in your catalog</Heading>
              <Text style={styles.code}>{result.code}</Text>
              {canManage ? (
                result.online === 'loading' ? (
                  <Muted>Looking it up…</Muted>
                ) : result.online ? (
                  <View style={styles.foundRow}>
                    {result.online.imageUrl ? (
                      <Image source={{ uri: result.online.imageUrl }} style={styles.foundImage} contentFit="cover" />
                    ) : null}
                    <Text style={[styles.found, styles.flex]}>{result.online.source === 'library' ? 'In the product library' : 'Found online'}: {result.online.name}</Text>
                  </View>
                ) : (
                  <Muted>Not found online either. You can still add it by hand.</Muted>
                )
              ) : (
                <Muted>Ask the owner or a co-manager to add this item.</Muted>
              )}
            </Card>
            {canManage ? (
              <Button
                title="Quick Add"
                onPress={() =>
                  router.navigate({
                    pathname: '/product-form',
                    params: {
                      barcode: result.code,
                      ...(result.online && result.online !== 'loading'
                        ? {
                            name: result.online.name,
                            ...(result.online.imageUrl ? { photo: result.online.imageUrl } : {}),
                            category: categoryFor(result.online),
                          }
                        : {}),
                    },
                  })
                }
                disabled={result.online === 'loading'}
              />
            ) : null}
            {canManage ? (
              <LinkBarcode
                key={result.code}
                barcode={result.code}
                likely={result.online && result.online !== 'loading' ? result.online.name : ''}
                onLinked={(product) => setResult({ kind: 'found', code: result.code, product })}
              />
            ) : null}
            <Button title="Scan next" variant="secondary" onPress={scanNext} />
          </>
        ) : null}
        <View style={styles.spacer} />
      </KeyboardScroll>
    </KeyboardView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Colors.cream },
  content: { padding: 16, gap: 12 },
  code: { fontSize: 20, fontWeight: '700', color: Colors.espresso, letterSpacing: 1 },
  found: { fontSize: 15, color: Colors.mocha },
  flex: { flex: 1 },
  foundRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  foundImage: { width: 64, height: 64, borderRadius: 8, backgroundColor: Colors.cream },
  spacer: { height: 8 },
});
