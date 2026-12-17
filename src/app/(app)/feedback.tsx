import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/screen';
import { Button, Card, ErrorText, Field, Muted, Notice } from '@/components/ui';
import { Colors, Layout } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

export default function FeedbackScreen() {
  const { session } = useAuth();
  const [rating, setRating] = useState(0);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  if (!session) return null;

  async function send() {
    setError(null);
    setNotice(null);
    if (rating < 1) return setError('Tap a star rating first.');
    setBusy(true);
    const { error: err } = await supabase
      .from('feedback')
      .insert({ user_id: session!.user.id, rating, message: message.trim() || null });
    setBusy(false);
    if (err) return setError(err.message);
    setRating(0);
    setMessage('');
    setNotice('Thank you! Your feedback was sent.');
  }

  return (
    <Screen title="Send feedback">
      <Card>
        <Muted>How is ShopLi working for your store?</Muted>
        <View style={styles.stars}>
          {[1, 2, 3, 4, 5].map((n) => (
            <Pressable
              key={n}
              accessibilityRole="button"
              accessibilityLabel={`${n} star${n > 1 ? 's' : ''}`}
              onPress={() => setRating(n)}
              style={styles.star}>
              <Text style={[styles.starText, n <= rating && styles.starOn]}>{n <= rating ? '★' : '☆'}</Text>
            </Pressable>
          ))}
        </View>
        <Field
          label="Anything to add? (optional)"
          value={message}
          onChangeText={setMessage}
          multiline
          placeholder="What works, what’s missing, what’s confusing"
          style={styles.box}
        />
        <ErrorText message={error} />
        <Notice message={notice} />
        <Button title="Send" onPress={send} loading={busy} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stars: { flexDirection: 'row', gap: 4 },
  star: { width: Layout.minTapTarget, height: Layout.minTapTarget, alignItems: 'center', justifyContent: 'center' },
  starText: { fontSize: 34, color: Colors.gold },
  starOn: { color: Colors.amber },
  box: { minHeight: 110, textAlignVertical: 'top', paddingTop: 10 },
});
