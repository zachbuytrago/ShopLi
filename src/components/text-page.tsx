import { StyleSheet, Text } from 'react-native';

import { Screen } from '@/components/screen';
import { Card, Heading } from '@/components/ui';
import { Colors } from '@/constants/theme';

export type Section = { heading: string; body: string[] };

/** A plain reading page: About, Terms, FAQ. */
export function TextPage({ title, sections }: { title: string; sections: Section[] }) {
  return (
    <Screen title={title}>
      {sections.map((section) => (
        <Card key={section.heading}>
          <Heading>{section.heading}</Heading>
          {section.body.map((paragraph) => (
            <Text key={paragraph} style={styles.body}>
              {paragraph}
            </Text>
          ))}
        </Card>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { fontSize: 15, lineHeight: 22, color: Colors.espresso },
});
