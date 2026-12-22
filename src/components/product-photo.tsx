import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { CategoryIcon } from '@/components/category-icon';
import { Button, ErrorText, Muted } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { photoUrl, pickPhoto, removeProductPhoto, setProductPhoto, type PickedPhoto } from '@/lib/photos';

/**
 * Shows a product photo from the private bucket. With no photo it shows the category's tinted icon
 * (pass `categoryName`, or null for a plain box), or a photo placeholder when `categoryName` is left out.
 */
export function ProductThumb({
  path,
  size = 56,
  categoryName,
}: {
  path: string | null;
  size?: number;
  categoryName?: string | null;
}) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    if (path) {
      photoUrl(path).then((next) => {
        if (!cancelled) setUrl(next);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [path]);
  const box = { width: size, height: size, borderRadius: size > 100 ? 12 : 8 };
  if ((!path || !url) && categoryName !== undefined) return <CategoryIcon name={categoryName} size={size} />;
  if (!path || !url) {
    return (
      <View style={[styles.placeholder, box]}>
        <Ionicons name="image-outline" size={size / 2.4} color={Colors.gold} />
      </View>
    );
  }
  // The link changes every hour but the photo does not, so the phone remembers it by its file name.
  return <Image source={{ uri: url, cacheKey: path }} style={box} contentFit="cover" cachePolicy="memory-disk" recyclingKey={path} />;
}

type Props = {
  storeId: string;
  productId: string;
  path: string | null;
  onChanged: (path: string | null) => void;
};

/** Take or choose a photo, shrink it on the phone, upload it. */
export function ProductPhotoEditor({ storeId, productId, path, onChanged }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function choose(source: 'camera' | 'library') {
    setError(null);
    try {
      const picked = await pickPhoto(source);
      if (picked === 'denied') {
        return setError(
          source === 'camera'
            ? 'Camera access is off. Turn it on for ShopLi in your phone’s Settings.'
            : 'Photo access is off. Turn it on for ShopLi in your phone’s Settings.',
        );
      }
      if (!picked) return;
      setBusy(true);
      onChanged(await setProductPhoto(storeId, productId, picked, path));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The photo could not be saved. Check your connection.');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!path) return;
    setError(null);
    setBusy(true);
    try {
      await removeProductPhoto(productId, path);
      onChanged(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The photo could not be removed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.editor}>
      <ProductThumb path={path} size={140} />
      <View style={styles.buttons}>
        {Platform.OS !== 'web' ? (
          <Button title="Take photo" variant="secondary" onPress={() => choose('camera')} loading={busy} />
        ) : null}
        <Button title="Choose photo" variant="secondary" onPress={() => choose('library')} disabled={busy} />
        {path ? <Button title="Remove photo" variant="secondary" onPress={remove} disabled={busy} /> : null}
        <Muted>Photos are shrunk to about 60 KB before uploading.</Muted>
      </View>
      <ErrorText message={error} />
    </View>
  );
}

/** A photo chosen before the product exists: one you took or picked, or one found online. */
export type DraftPhoto = { kind: 'picked'; photo: PickedPhoto } | { kind: 'online'; url: string };

/** Photo picker for a product that is not saved yet. The photo is uploaded when the product is saved. */
export function DraftPhotoPicker({ value, onChange }: { value: DraftPhoto | null; onChange: (next: DraftPhoto | null) => void }) {
  const [error, setError] = useState<string | null>(null);

  async function choose(source: 'camera' | 'library') {
    setError(null);
    try {
      const picked = await pickPhoto(source);
      if (picked === 'denied') {
        return setError(
          source === 'camera'
            ? 'Camera access is off. Turn it on for ShopLi in your phone’s Settings.'
            : 'Photo access is off. Turn it on for ShopLi in your phone’s Settings.',
        );
      }
      if (picked) onChange({ kind: 'picked', photo: picked });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open the camera or photos.');
    }
  }

  const uri = value ? (value.kind === 'picked' ? value.photo.uri : value.url) : null;
  return (
    <View style={styles.editor}>
      {uri ? (
        <Image source={{ uri }} style={styles.preview} contentFit="cover" />
      ) : (
        <View style={[styles.placeholder, styles.preview]}>
          <Ionicons name="image-outline" size={58} color={Colors.gold} />
        </View>
      )}
      {value?.kind === 'online' ? <Muted>Photo from Open Food Facts. Take your own to replace it.</Muted> : null}
      <View style={styles.buttons}>
        {Platform.OS !== 'web' ? (
          <Button title={uri ? 'Retake photo' : 'Take photo'} variant="secondary" onPress={() => choose('camera')} />
        ) : null}
        <Button title="Choose photo" variant="secondary" onPress={() => choose('library')} />
        {uri ? <Button title="Remove photo" variant="secondary" onPress={() => onChange(null)} /> : null}
      </View>
      <ErrorText message={error} />
    </View>
  );
}

const styles = StyleSheet.create({
  preview: { width: 140, height: 140, borderRadius: 12 },
  placeholder: {
    backgroundColor: Colors.cream,
    borderWidth: 1,
    borderColor: Colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editor: { gap: 12, alignItems: 'flex-start' },
  buttons: { gap: 8, alignSelf: 'stretch' },
});
