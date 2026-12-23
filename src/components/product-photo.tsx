import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { CategoryIcon } from '@/components/category-icon';
import { Button, ErrorText, Muted } from '@/components/ui';
import { Colors } from '@/constants/theme';
import {
  dropPhotoLink,
  findPhoto,
  knownPhoto,
  pickPhoto,
  removeProductPhoto,
  setProductPhoto,
  type PickedPhoto,
  type ShownPhoto,
} from '@/lib/photos';

const FULL_FROM = 140; // boxes this big show the full photo, smaller ones its small copy

/** Finds the photo's link: at once when this device already knows it, otherwise as soon as the answer is here. */
function usePhoto(path: string | null, small: boolean): { photo: ShownPhoto | null; onError: () => void } {
  const [found, setFound] = useState<{ path: string; photo: ShownPhoto | null } | null>(null);
  const [failed, setFailed] = useState<string | null>(null); // the path whose link did not work, to ask only once more
  const photo = !path ? null : found?.path === path ? found.photo : knownPhoto(path, small);
  const missing = path !== null && !photo;
  useEffect(() => {
    if (!path || !missing) return;
    let cancelled = false;
    findPhoto(path, small).then((next) => {
      if (!cancelled) setFound({ path, photo: next });
    }, () => {});
    return () => {
      cancelled = true;
    };
  }, [path, small, missing]);

  function onError() {
    if (!path || !photo || failed === path) return;
    setFailed(path);
    dropPhotoLink(photo.cacheKey);
    findPhoto(path, small).then((next) => setFound({ path, photo: next }), () => {});
  }
  return { photo, onError };
}

/**
 * Shows a product photo from the private bucket. Until it is there, and when there is none, it shows the category's
 * tinted icon (pass `categoryName`, or null for a plain box), or a photo placeholder when `categoryName` is left out.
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
  const { photo, onError } = usePhoto(path, size < FULL_FROM);
  const box = { width: size, height: size, borderRadius: size > 100 ? 12 : 8 };
  return (
    <View style={box}>
      {categoryName !== undefined ? (
        <CategoryIcon name={categoryName} size={size} />
      ) : (
        <View style={[styles.placeholder, box]}>
          <Ionicons name="image-outline" size={size / 2.4} color={Colors.gold} />
        </View>
      )}
      {photo ? (
        // The link changes every week but the photo does not, so the phone remembers it by its file name.
        <Image
          source={photo}
          style={[StyleSheet.absoluteFill, box]}
          contentFit="cover"
          cachePolicy="memory-disk"
          recyclingKey={photo.cacheKey}
          onError={onError}
        />
      ) : null}
    </View>
  );
}

const AFTER_PAGE_MS = 700; // the photos on screen go first

/**
 * Loads the next page's photos ahead of time, out of sight, so turning the page shows them at once.
 * `sources` are ready links; `paths` are this store's own photos. Give it a `key` per page.
 */
export function PhotosAhead({ sources = [], paths = [] }: { sources?: string[]; paths?: (string | null)[] }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), AFTER_PAGE_MS);
    return () => clearTimeout(timer);
  }, []);
  if (!ready) return null;
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.ahead}>
      {sources.map((uri) => (
        <Image key={uri} source={{ uri }} style={styles.dot} cachePolicy="memory-disk" priority="low" />
      ))}
      {paths.map((path) => (path ? <PhotoAhead key={path} path={path} /> : null))}
    </View>
  );
}

function PhotoAhead({ path }: { path: string }) {
  const { photo } = usePhoto(path, true);
  return photo ? <Image source={photo} style={styles.dot} cachePolicy="memory-disk" priority="low" /> : null;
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
  ahead: { position: 'absolute', width: 1, height: 1, opacity: 0, overflow: 'hidden' },
  dot: { position: 'absolute', width: 1, height: 1 },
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
