// Settings: sem dates, minimum %, daily reminder, delete all.

import { Alert, Pressable, Switch, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useStore } from '../store';
import { Button, C, Field, Screen, Stepper, pickDate, pickTime, s } from '../ui';
import { shortDate } from '../lib/dates';
import { cancelReminders, scheduleDailyReminder } from '../lib/device';

export default function Settings() {
  const store = useStore();
  const { state, today } = store;
  const st = state.settings;

  async function setReminder(on, time = st.reminderTime) {
    try {
      if (on) {
        const ok = await scheduleDailyReminder(time);
        if (!ok) {
          Alert.alert('Notifications are off', 'Allow notifications for this app in your phone settings to get reminders.');
          await store.saveSettings({ remindersOn: false });
          return;
        }
      } else {
        await cancelReminders();
      }
      await store.saveSettings({ remindersOn: on, reminderTime: time });
    } catch {
      Alert.alert('Reminder not set', 'Your phone did not allow the reminder. Please try again.');
      await store.saveSettings({ remindersOn: false });
    }
  }

  function eraseAll() {
    Alert.alert('Delete all data?', 'Your timetable and all attendance will be deleted from this phone. This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete everything',
        style: 'destructive',
        onPress: async () => {
          await cancelReminders();
          await store.eraseEverything();
          router.replace('/setup');
        },
      },
    ]);
  }

  return (
    <Screen>
      <View style={[s.row, { gap: 6 }]}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/timetable'))} accessibilityRole="button" accessibilityLabel="Back" style={{ width: 44, height: 44, marginLeft: -12, alignItems: 'center', justifyContent: 'center' }}>
          <Feather name="chevron-left" size={24} color={C.ink} />
        </Pressable>
        <Text style={[s.h1, { flex: 1 }]}>Settings</Text>
      </View>

      <View style={[s.card, { padding: 16, gap: 10 }]}>
        <Text style={s.label}>SEMESTER</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Field
            style={{ flex: 1 }}
            label="Started"
            value={shortDate(st.semStart)}
            onPress={() => pickDate(st.semStart, (d) => store.saveSettings({ semStart: d }), { max: st.semEnd || undefined })}
          />
          <Field
            style={{ flex: 1 }}
            label="Ends"
            value={st.semEnd ? shortDate(st.semEnd) : 'Not set'}
            onPress={() => pickDate(st.semEnd || today, (d) => store.saveSettings({ semEnd: d }), { min: st.semStart })}
          />
        </View>
        {st.semEnd ? <Button title="Clear end date" kind="text" small onPress={() => store.saveSettings({ semEnd: null })} /> : null}
      </View>

      <View style={[s.card, { padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }]}>
        <View style={{ flex: 1 }}>
          <Text style={s.label}>MINIMUM ATTENDANCE</Text>
          <Text style={[s.sub, { fontSize: 12 }]}>{'Used for "can skip" and "attend next"'}</Text>
        </View>
        <Stepper value={st.minPercent} onChange={(v) => store.saveSettings({ minPercent: v })} />
      </View>

      <View style={[s.card, { padding: 16, gap: 10 }]}>
        <View style={[s.row, { gap: 12 }]}>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>DAILY REMINDER</Text>
            <Text style={[s.sub, { fontSize: 12 }]}>{"A notification to mark the day's lectures"}</Text>
          </View>
          <Switch value={st.remindersOn} onValueChange={(v) => setReminder(v)} trackColor={{ true: C.green }} accessibilityLabel="Daily reminder" />
        </View>
        {st.remindersOn ? <Field label="Time" value={st.reminderTime} onPress={() => pickTime(st.reminderTime, (t) => setReminder(true, t))} /> : null}
      </View>

      <Button title="Delete all data" kind="soft" onPress={eraseAll} />
      <Text style={[s.sub, { fontSize: 12, textAlign: 'center' }]}>No account needed. Your attendance stays on this phone. Only a timetable photo you choose to scan is sent online, to be read.</Text>
    </Screen>
  );
}
