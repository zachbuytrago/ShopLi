import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button, Muted } from '@/components/ui';
import { Colors, Layout } from '@/constants/theme';

type Props = {
  /** Called with the barcode text each time a code is read (until `paused` is true) */
  onScan: (code: string) => void;
  paused?: boolean;
  height?: number;
};

/** The phone camera as a barcode scanner: one scanner for price checks, selling and adding products. */
export function BarcodeScanner({ onScan, paused = false, height = 260 }: Props) {
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);

  if (!permission) {
    return <View style={[styles.box, { height }]} />;
  }

  if (!permission.granted) {
    return (
      <View style={[styles.box, styles.center, { height }]}>
        <Ionicons name="camera-outline" size={32} color={Colors.cream} />
        <Text style={styles.message}>
          {permission.canAskAgain
            ? 'ShopLi needs the camera to scan barcodes.'
            : 'Camera access is off. Turn it on for ShopLi in your phone’s Settings.'}
        </Text>
        {permission.canAskAgain ? <Button title="Allow camera" onPress={requestPermission} /> : null}
      </View>
    );
  }

  return (
    <View style={[styles.box, { height }]}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        enableTorch={torch}
        barcodeScannerSettings={{
          barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'itf14', 'qr'],
        }}
        onBarcodeScanned={paused ? undefined : (result) => onScan(result.data)}
      />
      <View pointerEvents="none" style={styles.frame} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={torch ? 'Turn the light off' : 'Turn the light on'}
        onPress={() => setTorch((on) => !on)}
        style={styles.torch}>
        <Ionicons name={torch ? 'flash' : 'flash-outline'} size={22} color={Colors.cream} />
      </Pressable>
      {paused ? (
        <View style={styles.pausedBanner}>
          <Muted>Scanning paused</Muted>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { width: '100%', backgroundColor: Colors.espresso, borderRadius: 12, overflow: 'hidden' },
  center: { alignItems: 'center', justifyContent: 'center', gap: 12, padding: 20 },
  message: { color: Colors.cream, textAlign: 'center', fontSize: 15 },
  frame: {
    position: 'absolute',
    top: '20%',
    bottom: '20%',
    left: '12%',
    right: '12%',
    borderWidth: 2,
    borderColor: Colors.gold,
    borderRadius: 12,
  },
  torch: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: Layout.minTapTarget,
    height: Layout.minTapTarget,
    borderRadius: Layout.minTapTarget / 2,
    backgroundColor: 'rgba(60,47,47,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pausedBanner: { position: 'absolute', bottom: 8, left: 8, backgroundColor: Colors.white, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 },
});
