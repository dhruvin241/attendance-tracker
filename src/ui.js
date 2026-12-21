// Shared look (colours and fonts from the Small design) and small building blocks.

import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { fromDate, toDate } from './lib/dates';

export const C = {
  paper: '#F4F2EC',
  card: '#FFFFFF',
  ink: '#17171A',
  muted: '#5E5B55',
  faint: '#6B675F',
  line: '#E3DFD6',
  soft: '#ECE8DF',
  green: '#1E6B47',
  greenSoft: '#E3F0E8',
  greenPale: '#CFE3D6',
  orange: '#B4410E',
  orangeText: '#93350B',
  orangeSoft: '#FBE7DC',
  blue: '#3B4FA0',
  blueText: '#23305E',
  blueSoft: '#E6EBF7',
  yellow: '#F2C94C',
};

export const F = {
  display: 'BricolageGrotesque_600SemiBold',
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
};

export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.paper },
  pad: { padding: 18, paddingBottom: 32, gap: 12 },
  h1: { fontFamily: F.display, fontSize: 26, color: C.ink, letterSpacing: -0.5 },
  h2: { fontFamily: F.display, fontSize: 19, color: C.ink },
  sub: { fontFamily: F.regular, fontSize: 13, color: C.muted },
  body: { fontFamily: F.regular, fontSize: 15, color: C.ink },
  label: { fontFamily: F.semibold, fontSize: 12, color: C.muted },
  card: { backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 20 },
  row: { flexDirection: 'row', alignItems: 'center' },
});

/** A screen with safe-area padding at the top, a scrollable body and an optional footer. */
export function Screen({ children, scroll = true, footer }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={s.screen}>
      {scroll ? (
        <ScrollView contentContainerStyle={[s.pad, { paddingTop: insets.top + 14 }]} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={[s.pad, { flex: 1, paddingTop: insets.top + 14 }]}>{children}</View>
      )}
      {footer ? <View style={{ padding: 18, paddingBottom: insets.bottom + 18 }}>{footer}</View> : null}
    </View>
  );
}

const BUTTON_LOOKS = {
  dark: { bg: C.ink, fg: C.paper, border: C.ink },
  green: { bg: C.green, fg: '#FFFFFF', border: C.green },
  orange: { bg: C.orange, fg: '#FFFFFF', border: C.orange },
  soft: { bg: C.paper, fg: C.ink, border: C.line },
  outline: { bg: C.card, fg: C.ink, border: '#D9D4C9' },
  text: { bg: 'transparent', fg: C.blue, border: 'transparent' },
};

/** Main buttons. kind: dark | green | orange | soft | outline | text */
export function Button({ title, onPress, kind = 'dark', disabled, style, small, accessibilityLabel }) {
  const look = BUTTON_LOOKS[kind];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || title}
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [
        {
          minHeight: small ? 40 : 46,
          paddingHorizontal: 16,
          borderRadius: small ? 99 : 14,
          backgroundColor: look.bg,
          borderWidth: 1,
          borderColor: look.border,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: disabled ? 0.4 : pressed ? 0.8 : 1,
        },
        style,
      ]}
    >
      <Text style={{ fontFamily: F.semibold, fontSize: small ? 13 : 15, color: look.fg }}>{title}</Text>
    </Pressable>
  );
}

/** A popup that slides up from the bottom. */
export function Sheet({ visible, onClose, title, subtitle, children }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(23,23,26,0.45)' }]} onPress={onClose} accessibilityLabel="Close" />
        <View style={{ backgroundColor: C.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, paddingTop: 10, paddingBottom: insets.bottom + 20, gap: 14, maxHeight: '88%' }}>
          <View style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 99, backgroundColor: '#D9D4C9' }} />
          {title ? (
            <View>
              <Text style={[s.h1, { fontSize: 22 }]}>{title}</Text>
              {subtitle ? <Text style={[s.sub, { fontSize: 14, marginTop: 4 }]}>{subtitle}</Text> : null}
            </View>
          ) : null}
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10 }}>
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** Opens Android's date picker. */
export function pickDate(value, onPick, { min, max } = {}) {
  DateTimePickerAndroid.open({
    value: value ? toDate(value) : new Date(),
    mode: 'date',
    minimumDate: min ? toDate(min) : undefined,
    maximumDate: max ? toDate(max) : undefined,
    onValueChange: (_event, d) => {
      if (d) onPick(fromDate(d));
    },
  });
}

/** Opens Android's time picker (24-hour). */
export function pickTime(value, onPick) {
  const [hh, mm] = (value || '10:00').split(':').map(Number);
  const base = new Date();
  base.setHours(hh, mm, 0, 0);
  DateTimePickerAndroid.open({
    value: base,
    mode: 'time',
    is24Hour: true,
    onValueChange: (_event, d) => {
      if (d) onPick(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
    },
  });
}

/** A tappable box that shows a value, like a date. */
export function Field({ label, value, onPress, style }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
      style={[{ backgroundColor: C.paper, borderRadius: 12, paddingVertical: 9, paddingHorizontal: 12, minHeight: 50, justifyContent: 'center' }, style]}
    >
      <Text style={{ fontFamily: F.medium, fontSize: 11, color: C.muted }}>{label}</Text>
      <Text style={{ fontFamily: F.semibold, fontSize: 15, color: C.ink, marginTop: 2 }}>{value}</Text>
    </Pressable>
  );
}

/** A list row with a title, a small line under it and an arrow. */
export function Row({ title, subtitle, subtitleColor, onPress, first, right }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [{
        minHeight: 54,
        paddingHorizontal: 16,
        paddingVertical: 8,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: '#EEEAE2',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        backgroundColor: pressed ? '#FAF9F6' : 'transparent',
      }]}
    >
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: F.semibold, fontSize: 15, color: C.ink }}>{title}</Text>
        {subtitle ? <Text style={{ fontFamily: F.regular, fontSize: 12, color: subtitleColor || C.muted, marginTop: 1 }}>{subtitle}</Text> : null}
      </View>
      {right || <Text style={{ fontSize: 20, color: C.faint }}>›</Text>}
    </Pressable>
  );
}

export function Chip({ text, bg, fg }) {
  return (
    <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 99, backgroundColor: bg }}>
      <Text style={{ fontFamily: F.semibold, fontSize: 12, color: fg }}>{text}</Text>
    </View>
  );
}

/** − 75% + control for the minimum attendance (50 to 95, steps of 5). */
export function Stepper({ value, onChange }) {
  const btn = (label, delta, a11y) => (
    <Pressable
      onPress={() => onChange(Math.min(95, Math.max(50, value + delta)))}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      style={{ width: 44, height: 44, borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: C.paper, alignItems: 'center', justifyContent: 'center' }}
    >
      <Text style={{ fontFamily: F.semibold, fontSize: 20, color: C.ink }}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      {btn('−', -5, 'Lower minimum')}
      <Text style={{ width: 58, textAlign: 'center', fontFamily: F.display, fontSize: 22, color: C.ink }}>{value}%</Text>
      {btn('+', 5, 'Raise minimum')}
    </View>
  );
}
