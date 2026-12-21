// First-time setup: sem start date and minimum %, then the timetable editor.

import { useState } from 'react';
import { Text, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { useStore } from '../store';
import { Button, Field, Screen, Stepper, pickDate, s } from '../ui';
import { niceDate, todayStr } from '../lib/dates';

export default function Setup() {
  const { state, saveSettings } = useStore();
  const [semStart, setSemStart] = useState(todayStr());
  const [min, setMin] = useState(75);
  const [busy, setBusy] = useState(false);

  if (state.settings.setupDone) return <Redirect href="/" />;

  async function start() {
    setBusy(true);
    try {
      await saveSettings({ semStart, minPercent: min, setupDone: true });
      router.replace('/timetable-edit?first=1');
    } finally {
      setBusy(false);
    }
  }



  return (
    <Screen
      footer={
        <View style={{ gap: 8 }}>
          <Button title="Continue" onPress={start} disabled={busy} />
          <Text style={[s.sub, { textAlign: 'center', fontSize: 12 }]}>Everything stays on this phone. No login needed.</Text>
        </View>
      }
    >
      <View style={{ marginTop: 12 }}>
        <Text style={s.sub}>Welcome</Text>
        <Text style={[s.h1, { fontSize: 30, marginTop: 4 }]}>Set up your sem</Text>
        <Text style={[s.sub, { fontSize: 14, marginTop: 8 }]}>Two quick things, then add your timetable.</Text>
      </View>

      <View style={[s.card, { padding: 16, gap: 10 }]}>
        <Text style={s.label}>1 · When did your sem start?</Text>
        <Field label="Sem start date" value={niceDate(semStart, true)} onPress={() => pickDate(semStart, setSemStart, { max: todayStr() })} />
        <Text style={[s.sub, { fontSize: 12 }]}>End date is optional. Add it later in Settings.</Text>
      </View>

      <View style={[s.card, { padding: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }]}>
        <View style={{ flex: 1 }}>
          <Text style={s.label}>2 · Minimum attendance</Text>
          <Text style={[s.sub, { fontSize: 12 }]}>Most colleges use 75%</Text>
        </View>
        <Stepper value={min} onChange={setMin} />
      </View>

    </Screen>
  );
}
