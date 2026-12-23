import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Image, Platform } from 'react-native';

import { loadList, saveList } from '@/lib/catalog-cache';
import { kvGet, kvRemove, kvSet } from '@/lib/kv';
import { supabase } from '@/lib/supabase';

const BUCKET = 'product-images';
const SIZE = 600; // 600 × 600 JPEG, about 40 to 80 KB: enough for a phone screen, light on data
const SMALL = 320; // the copy shown in lists and on the Sell tiles, about 10 KB
const KEEP_S = '31536000'; // a photo file never changes (a new photo gets a new name), so keep it for a year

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

/** Crops to a centred square, shrinks it to `size` × `size`, saves as JPEG, and returns it as bytes. */
async function shrink(photo: PickedPhoto, size: number): Promise<Uint8Array> {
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
  context.resize({ width: size, height: size });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.7, base64: true });
  if (!saved.base64) throw new Error('Could not prepare the photo.');
  const binary = atob(saved.base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** The small copy sits beside the full photo: "a.jpg" has "a-small.jpg". */
const smallPath = (path: string) => path.replace(/\.jpg$/, '-small.jpg');

const upload = (path: string, bytes: Uint8Array) =>
  supabase.storage.from(BUCKET).upload(path, bytes, { contentType: 'image/jpeg', cacheControl: KEEP_S, upsert: false });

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
  const [bytes, small] = await Promise.all([shrink(photo, SIZE), shrink(photo, SMALL)]);
  const path = `${storeId}/${productId}-${Date.now()}.jpg`;
  // The small copy first, so nobody sees the product before it is there. Without it the full photo is shown.
  await upload(smallPath(path), small);
  const { error: uploadError } = await upload(path, bytes);
  if (uploadError) throw uploadError;
  const { error: updateError } = await supabase.from('products').update({ image_path: path }).eq('id', productId);
  if (updateError) {
    await supabase.storage.from(BUCKET).remove([path, smallPath(path)]);
    throw updateError;
  }
  if (previousPath) await supabase.storage.from(BUCKET).remove([previousPath, smallPath(previousPath)]);
  return path;
}

/** Downloads a picture from the internet (such as an Open Food Facts photo) and saves it as the product's photo. */
export async function setProductPhotoFromUrl(storeId: string, productId: string, url: string): Promise<string> {
  if (!/^https:\/\//.test(url)) throw new Error('Only secure picture links are used.');
  return setProductPhoto(storeId, productId, await download(url), null);
}

async function download(url: string): Promise<PickedPhoto> {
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
  return { uri, width, height };
}

export async function removeProductPhoto(productId: string, path: string): Promise<void> {
  const { error } = await supabase.from('products').update({ image_path: null }).eq('id', productId);
  if (error) throw error;
  await supabase.storage.from(BUCKET).remove([path, smallPath(path)]);
}

// Showing photos ------------------------------------------------------------------------------------
// The bucket is private, so every photo needs a signed link. Links are asked for in groups, last a week and are
// remembered on this device, so a list opens without asking again and the phone or browser reuses its saved photos.

const LINK_S = 7 * 24 * 60 * 60;
const LINK_MARGIN_MS = 60 * 60 * 1000; // stop using a link an hour before it ends
const GROUP_MS = 15; // rows drawn at the same moment ask together
const GROUP = 100; // links in one request
const LINKS = 'photo-links';

type Link = { path: string; url: string; expires: number };
/** A picture ready to show: its link, and the file name the phone remembers it by. */
export type ShownPhoto = { uri: string; cacheKey: string };

const links = new Map<string, Link>();
const noSmall = new Set<string>(); // photos from before small copies existed
let restoring: Promise<void> | null = null;
let saving: ReturnType<typeof setTimeout> | null = null;
let generation = 0; // goes up on log out, so an answer that comes late is not remembered

/** Reads the remembered links once. */
function restoreLinks(): Promise<void> {
  restoring ??= (async () => {
    try {
      const saved =
        Platform.OS === 'web' ? (JSON.parse((await kvGet(LINKS)) ?? '[]') as Link[]) : await loadList<Link>(LINKS, 'all');
      for (const link of saved) if (link.expires > Date.now() && !links.has(link.path)) links.set(link.path, link);
    } catch {
      // unreadable: they are simply asked for again
    }
  })();
  return restoring;
}

function rememberLinks() {
  if (saving) clearTimeout(saving);
  saving = setTimeout(() => {
    const now = Date.now();
    const list = [...links.values()].filter((link) => link.expires > now);
    if (Platform.OS === 'web') kvSet(LINKS, JSON.stringify(list));
    else saveList(LINKS, 'all', list);
  }, 500);
}

/** Log out: the next person on this device gets no links from this store. */
export async function forgetPhotoLinks(): Promise<void> {
  generation += 1;
  if (saving) clearTimeout(saving);
  links.clear();
  noSmall.clear();
  if (Platform.OS === 'web') await kvRemove(LINKS);
}

const usable = (path: string): ShownPhoto | null => {
  const link = links.get(path);
  return link && link.expires - LINK_MARGIN_MS > Date.now() ? { uri: link.url, cacheKey: path } : null;
};

/** The photo, if its link is already known. Lists use it to draw a photo right away. */
export function knownPhoto(path: string, small: boolean): ShownPhoto | null {
  if (!small || noSmall.has(path)) return usable(path);
  return usable(smallPath(path));
}

let asked = new Set<string>();
let asking: Promise<void> | null = null;

/** Asks for the links of every photo wanted in this moment with one request. */
function askForLinks(paths: string[]): Promise<void> {
  for (const path of paths) asked.add(path);
  asking ??= new Promise<void>((resolve) => setTimeout(resolve, GROUP_MS)).then(async () => {
    const wanted = [...asked];
    const startedIn = generation;
    asked = new Set();
    asking = null;
    const groups = Array.from({ length: Math.ceil(wanted.length / GROUP) }, (_, i) => wanted.slice(i * GROUP, (i + 1) * GROUP));
    const expires = Date.now() + LINK_S * 1000;
    const answers = await Promise.all(groups.map((group) => supabase.storage.from(BUCKET).createSignedUrls(group, LINK_S)));
    if (generation !== startedIn) return;
    for (const { data } of answers) {
      for (const { path, signedUrl } of data ?? []) if (path && signedUrl) links.set(path, { path, url: signedUrl, expires });
    }
    rememberLinks();
  });
  return asking;
}

/** Finds the photo to show: the small copy for lists, or the full one where there is no small copy yet. */
export async function findPhoto(path: string, small: boolean): Promise<ShownPhoto | null> {
  await restoreLinks();
  const known = knownPhoto(path, small);
  if (known) return known;
  await askForLinks(small && !noSmall.has(path) ? [smallPath(path), path] : [path]);
  if (small && !usable(smallPath(path)) && usable(path)) {
    noSmall.add(path);
    makeSmallLater(path);
  }
  return knownPhoto(path, small);
}

/** A link that no longer works (the photo was replaced, or the link ended early): ask for a new one next time. */
export function dropPhotoLink(cacheKey: string): void {
  links.delete(cacheKey);
}

const toMake: string[] = [];
let making = false;

/**
 * Makes the missing small copy of an older photo in the background, one at a time, so each photo is only slow once.
 * Cashiers may not save files, so their first refusal stops it until the app is opened again.
 */
async function makeSmallLater(path: string) {
  toMake.push(path);
  if (making) return;
  making = true;
  await new Promise((resolve) => setTimeout(resolve, 3000)); // let the photos on screen load first
  const startedIn = generation;
  for (let next = toMake.shift(); next && generation === startedIn; next = toMake.shift()) {
    const full = usable(next);
    if (!full) continue;
    try {
      const { error } = await upload(smallPath(next), await shrink(await download(full.uri), SMALL));
      // "already exists" means another phone was faster
      if (error && !/exist/i.test(error.message)) return;
      noSmall.delete(next);
    } catch {
      // the full photo stays in use
    }
  }
  toMake.length = 0;
  making = false;
}
