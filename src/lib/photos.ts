import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'react-native';

import { supabase } from '@/lib/supabase';

const BUCKET = 'product-images';
const SIZE = 600; // 600 × 600 JPEG, about 40 to 80 KB: enough for a phone screen, light on data
const URL_TTL_S = 60 * 60;
const urlCache = new Map<string, { url: string; expires: number }>();

export type PickedPhoto = { uri: string; width: number; height: number };

/** Opens the camera or the photo library. Returns null if cancelled or permission was refused. */
export async function pickPhoto(source: 'camera' | 'library'): Promise<PickedPhoto | 'denied' | null> {
  const permission =
    source === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) return 'denied';
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: 'images', allowsEditing: true, aspect: [1, 1], quality: 1 };
  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || !result.assets[0]) return null;
  const { uri, width, height } = result.assets[0];
  return { uri, width, height };
}

/** Crops to a centred square, shrinks to 600 × 600, saves as JPEG, and returns it as bytes. */
async function shrink(photo: PickedPhoto): Promise<Uint8Array> {
  const side = Math.min(photo.width, photo.height);
  const context = ImageManipulator.manipulate(photo.uri);
  if (photo.width !== photo.height && side > 0) {
    context.crop({
      originX: Math.floor((photo.width - side) / 2),
      originY: Math.floor((photo.height - side) / 2),
      width: side,
      height: side,
    });
  }
  context.resize({ width: SIZE, height: SIZE });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.7, base64: true });
  if (!saved.base64) throw new Error('Could not prepare the photo.');
  const binary = atob(saved.base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/**
 * Uploads a product photo and points the product at it. A new file name each time, so phones never
 * show an old cached photo; the previous file is removed afterwards.
 */
export async function setProductPhoto(
  storeId: string,
  productId: string,
  photo: PickedPhoto,
  previousPath: string | null,
): Promise<string> {
  const bytes = await shrink(photo);
  const path = `${storeId}/${productId}-${Date.now()}.jpg`;
  const { error: uploadError } = await supabase.storage
    .from(BUCKET)
    .upload(path, bytes, { contentType: 'image/jpeg', upsert: false });
  if (uploadError) throw uploadError;
  const { error: updateError } = await supabase.from('products').update({ image_path: path }).eq('id', productId);
  if (updateError) {
    await supabase.storage.from(BUCKET).remove([path]);
    throw updateError;
  }
  if (previousPath) await supabase.storage.from(BUCKET).remove([previousPath]);
  return path;
}

/** Downloads a picture from the internet (such as an Open Food Facts photo) and saves it as the product's photo. */
export async function setProductPhotoFromUrl(storeId: string, productId: string, url: string): Promise<string> {
  if (!/^https:\/\//.test(url)) throw new Error('Only secure picture links are used.');
  const response = await fetch(url);
  if (!response.ok) throw new Error('Could not download the picture.');
  const blob = await response.blob();
  const uri = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the picture.'));
    reader.readAsDataURL(blob);
  });
  const { width, height } = await new Promise<{ width: number; height: number }>((resolve, reject) =>
    Image.getSize(url, (w, h) => resolve({ width: w, height: h }), reject),
  );
  return setProductPhoto(storeId, productId, { uri, width, height }, null);
}

export async function removeProductPhoto(productId: string, path: string): Promise<void> {
  const { error } = await supabase.from('products').update({ image_path: null }).eq('id', productId);
  if (error) throw error;
  await supabase.storage.from(BUCKET).remove([path]);
}

/** A short-lived link to a photo in the private bucket (cached for most of its life). */
export async function photoUrl(path: string): Promise<string | null> {
  const cached = urlCache.get(path);
  if (cached && cached.expires > Date.now()) return cached.url;
  const { data } = await supabase.storage.from(BUCKET).createSignedUrl(path, URL_TTL_S);
  if (!data?.signedUrl) return null;
  urlCache.set(path, { url: data.signedUrl, expires: Date.now() + (URL_TTL_S - 300) * 1000 });
  return data.signedUrl;
}
