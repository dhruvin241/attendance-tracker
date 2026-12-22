// My timetable: the week as it is today, timetable changes, subjects and settings.

import { useMemo, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { subjectLabel } from '../../lib/subjects';
import { useStore } from '../../store';
import { Button, C, F, Row, Screen, s } from '../../ui';
import { activeVersion } from '../../lib/attendance';
import { WEEKDAY_SHORT, shortDate, weekdayOf } from '../../lib/dates';

export default function Timetable() {
  const store = useStore();
  const { state, today } = store;
  const [day, setDay] = useState(Math.min(weekdayOf(today), 6));
  const version = activeVersion(state, today) || [...state.versions].sort((a, b) => (a.from < b.from ? -1 : 1))[0];
  const slots = useMemo(
    () => (version ? state.slots.filter((x) => x.versionId === version.id && x.weekday === day).sort((a, b) => (a.start < b.start ? -1 : 1)) : []),
    [state.slots, version, day],
  );
  const name = (id) => subjectLabel(state.subjects.find((x) => x.id === id));
  const weekCount = version ? state.slots.filter((x) => x.versionId === version.id).length : 0;
  const weekHours = version ? state.slots.filter((x) => x.versionId === version.id).reduce((a, x) => a + x.hours, 0) : 0;
  const versions = [...state.versions].sort((a, b) => (a.from < b.from ? 1 : -1));

  function removeVersion(v) {
    if (state.versions.filter((x) => x.kind === 'permanent').length <= 1 && v.kind === 'permanent') {
      Alert.alert("Can't remove", 'You need at least one main timetable.');
      return;
    }
    Alert.alert('Remove this timetable change?', 'Days it covered will use the timetable before it. Marks on those days may no longer match a lecture.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          await store.deleteVersion(v.id);
        },
      },
    ]);
  }

  return (
    <Screen>
      <View style={[s.row, { justifyContent: 'space-between', alignItems: 'flex-start' }]}>
        <View style={{ flex: 1 }}>
          <Text style={s.h1}>My timetable</Text>
          <Text style={s.sub}>{weekCount} lectures · {weekHours} hrs a week</Text>
        </View>
        <Button title="Edit" kind="outline" small onPress={() => router.push('/timetable-edit')} />
      </View>

      <View style={{ flexDirection: 'row', gap: 6 }}>
        {[1, 2, 3, 4, 5, 6].map((wd) => {
          const on = wd === day;
          const n = version ? state.slots.filter((x) => x.versionId === version.id && x.weekday === wd).length : 0;
          return (
            <Pressable
              key={wd}
              onPress={() => setDay(wd)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              style={{ flex: 1, height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? C.ink : C.card, borderWidth: on ? 0 : 1, borderColor: C.line }}
            >
              <Text style={{ fontFamily: F.semibold, fontSize: 13, color: on ? C.paper : C.ink }}>{WEEKDAY_SHORT[wd]}</Text>
              <Text style={{ fontFamily: F.medium, fontSize: 10, color: on ? C.paper : C.muted }}>{n ? `${n} lec` : 'off'}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={[s.card, { overflow: 'hidden' }]}>
        {slots.length === 0 ? (
          <Text style={[s.sub, { padding: 16, textAlign: 'center' }]}>
            {day === 6 ? 'Saturday is off. Add a working Saturday from the Calendar.' : 'No lectures on this day.'}
          </Text>
        ) : null}
        {slots.map((x, i) => (
          <View key={x.id} style={[s.row, { gap: 12, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: '#EEEAE2' }]}>
            <View style={{ width: 48 }}>
              <Text style={{ fontFamily: F.semibold, fontSize: 12, color: C.ink }}>{x.start}</Text>
              <Text style={{ fontFamily: F.regular, fontSize: 12, color: C.muted }}>{x.end}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: F.semibold, fontSize: 14, color: C.ink }}>{name(x.subjectId)}</Text>
              <Text style={[s.sub, { fontSize: 12 }]}>Counts {x.hours} hr{x.hours === 1 ? '' : 's'}</Text>
            </View>
          </View>
        ))}
      </View>

      {versions.length > 1 ? (
        <View style={[s.card, { overflow: 'hidden' }]}>
          <Text style={[s.label, { paddingHorizontal: 16, paddingTop: 12 }]}>TIMETABLE CHANGES</Text>
          {versions.map((v, i) => (
            <Row
              key={v.id}
              first={i === 0}
              title={v.kind === 'temporary' ? `Temporary · ${shortDate(v.from)} – ${shortDate(v.to)}` : `From ${shortDate(v.from)}`}
              subtitle={v.id === version?.id ? 'In use today' : v.from > today ? 'Starts later' : v.kind === 'temporary' && v.to < today ? 'Finished' : 'Older timetable'}
              onPress={() => removeVersion(v)}
              right={<Text style={{ fontFamily: F.semibold, fontSize: 13, color: C.orangeText }}>Remove</Text>}
            />
          ))}
        </View>
      ) : null}

      <View style={[s.card, { overflow: 'hidden' }]}>
        <Row first title="Subjects" subtitle={`${state.subjects.length} subject${state.subjects.length === 1 ? '' : 's'}`} onPress={() => router.push('/subjects')} />
        <Row
          title="Sem dates, minimum %, reminders"
          subtitle={state.settings.semEnd ? `Sem ${shortDate(state.settings.semStart)} – ${shortDate(state.settings.semEnd)} · ${state.settings.minPercent}%` : `Started ${shortDate(state.settings.semStart)} · end date not set · ${state.settings.minPercent}%`}
          onPress={() => router.push('/settings')}
        />
      </View>
    </Screen>
  );
}
