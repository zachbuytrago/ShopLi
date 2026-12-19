import { Platform, Share } from 'react-native';

/**
 * Shares text: the phone's share sheet (Messenger, SMS, Notes...). On a computer browser that cannot share,
 * the text is copied instead. Returns what happened so the screen can say so.
 */
export async function shareText(message: string, title?: string): Promise<'shared' | 'copied' | 'failed'> {
  try {
    if (Platform.OS !== 'web') {
      await Share.share({ message, title });
      return 'shared';
    }
    type WebNavigator = {
      share?: (data: { text: string; title?: string }) => Promise<void>;
      clipboard?: { writeText: (text: string) => Promise<void> };
    };
    const nav = (typeof navigator === 'undefined' ? undefined : navigator) as WebNavigator | undefined;
    if (nav?.share) {
      await nav.share({ text: message, title });
      return 'shared';
    }
    if (nav?.clipboard) {
      await nav.clipboard.writeText(message);
      return 'copied';
    }
    return 'failed';
  } catch {
    return 'failed';
  }
}
