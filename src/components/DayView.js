// One day's lectures: mark Attended / Not attended, "Taught as", Mark all
// present, holidays and working Saturdays. Used by the Today tab and by the
// day screen opened from the Calendar.

import { useMemo, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { subjectLabel, swapOrder } from '../lib/subjects';
import { useStore } from '../store';
import { Button, C, Chip, F, Screen, Sheet, s } from '../ui';
import { dayInfo, isOffDay, lecturesForDate, lectureState, markIndex, pendingDays } from '../lib/attendance';
import { WEEKDAY_LONG, WEEKDAY_SHORT, niceDate, nowTimeStr, weekdayOf } from '../lib/dates';
import { LectureForm } from './LectureForm';

export function DayView({ date, isToday, onBack }) {
  const store = useStore();
  const { state, now, today } = store;
  const [taughtFor, setTaughtFor] = useState(null); // lecture being changed
  const [daySheet, setDaySheet] = useState(false);

  const subjectName = (id) => subjectLabel(state.subjects.find((x) => x.id === id));
  const info = dayInfo(state, date);
  const lectures = useMemo(() => lecturesForDate(state, date), [state, date]);
  const marks = useMemo(() => markIndex(state), [state]);
  const nowTime = nowTimeStr(now);
  const totalHours = lectures.reduce((a, l) => a + l.hours, 0);
  const s0 = state.settings;
  const inSem = s0.semStart && date >= s0.semStart && (!s0.semEnd || date <= s0.semEnd);

  const rows = lectures.map((l) => {
    const mark = marks.get(date + '|' + l.key);
    return { lec: l, mark, st: lectureState(l, mark, date, today, nowTime) };
  });
  const markable = rows.filter((r) => r.st !== 'upcoming');
  const earlier = isToday ? pendingDays(state, now).filter((p) => p.date !== today) : [];

  const title = isToday ? 'Today' : niceDate(date);
  const sub = isToday
    ? `${niceDate(date)}${lectures.length ? ` · ${lectures.length} lecture${lectures.length > 1 ? 's' : ''} · ${totalHours} hr${totalHours === 1 ? '' : 's'}` : ''}`
    : lectures.length
      ? `${lectures.length} lecture${lectures.length === 1 ? '' : 's'} · ${totalHours} hr${totalHours === 1 ? '' : 's'}`
      : info.type === 'holiday' ? 'Holiday' : 'Day off';

  async function undoSpecial() {
    const marked = state.marks.filter((m) => m.date === date).length;
    const go = () => store.setDay(date, null, null, state);
    if (marked > 0) {
      Alert.alert('Remove this change?', `${marked} marked lecture${marked > 1 ? 's' : ''} on this day will be removed.`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: go },
      ]);
    } else {
      await go();
    }
  }

  let specialLabel = null;
  if (info.type === 'working') specialLabel = `${info.weekend ? 'Working Saturday' : 'Changed day'} · ${WEEKDAY_LONG[info.followWeekday]} timetable`;
  if (info.type === 'custom') specialLabel = `${info.weekend ? 'Working Saturday' : 'Changed day'} · my own lectures`;

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
          {onBack ? (
            <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back" style={{ width: 44, height: 44, marginLeft: -12, alignItems: 'center', justifyContent: 'center' }}>
              <Feather name="chevron-left" size={24} color={C.ink} />
            </Pressable>
          ) : null}
          <View style={{ flex: 1 }}>
            <Text style={s.h1}>{title}</Text>
            <Text style={s.sub}>{sub}</Text>
          </View>
        </View>
        {inSem ? <Button title="Holiday / change" kind="outline" small onPress={() => setDaySheet(true)} /> : null}
      </View>

      {earlier.length ? (
        <Pressable
          onPress={() => router.push(`/day/${earlier[0].date}`)}
          accessibilityRole="button"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, backgroundColor: C.card, borderWidth: 1, borderStyle: 'dashed', borderColor: '#9AA6D6' }}
        >
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: F.semibold, fontSize: 14, color: C.ink }}>
              {niceDate(earlier[0].date)}: {earlier[0].count} lecture{earlier[0].count > 1 ? 's' : ''} not marked
            </Text>
            <Text style={{ fontFamily: F.regular, fontSize: 12, color: C.orangeText }}>Counted as absent from {niceDate(earlier[0].autoOn)} if not marked</Text>
          </View>
          <Feather name="chevron-right" size={18} color={C.ink} />
        </Pressable>
      ) : null}

      {!inSem ? (
        <EmptyCard icon="calendar" title="Outside your sem" text="This day is before your sem started or after it ended. Change sem dates in Settings." />
      ) : null}

      {inSem && specialLabel ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: 12, borderRadius: 14, backgroundColor: C.green }}>
          <Text style={{ flex: 1, fontFamily: F.semibold, fontSize: 14, color: '#FFFFFF' }}>{specialLabel}</Text>
          <Button title="Undo" kind="soft" small onPress={undoSpecial} />
        </View>
      ) : null}

      {inSem && info.type === 'holiday' ? (
        <EmptyCard icon="sun" title="Holiday" text="No college this day. It is not counted in your %.">
          <Button title="Not a holiday" kind="outline" onPress={undoSpecial} style={{ alignSelf: 'stretch' }} />
        </EmptyCard>
      ) : null}

      {inSem && info.type === 'weekend' ? (
        <EmptyCard icon="calendar" title={`No lectures ${isToday ? 'today' : 'this day'}`} text={`${WEEKDAY_LONG[weekdayOf(date)]}s are off. If college called you in, add it as a working day.`}>
          <Button title={isToday ? 'College is open today' : 'College was open this day'} onPress={() => setDaySheet(true)} style={{ alignSelf: 'stretch' }} />
        </EmptyCard>
      ) : null}

      {inSem && (info.type === 'normal' || info.type === 'working' || info.type === 'custom') && lectures.length === 0 ? (
        <EmptyCard icon="inbox" title="No lectures" text="Your timetable has no lectures on this day. Add them in the Timetable tab." />
      ) : null}

      {markable.length > 1 ? (
        <Button
          title="Mark all present"
          onPress={() => store.markAllPresent(date, markable.map((r) => r.lec.key), state)}
        />
      ) : null}

      {rows.map(({ lec, mark, st }) => (
        <LectureCard
          key={lec.key}
          lec={lec}
          mark={mark}
          st={st}
          name={subjectName(lec.subjectId)}
          taughtName={mark?.taughtAs ? subjectName(mark.taughtAs) : null}
          onPresent={() => store.toggleMark(date, lec.key, 'present', state)}
          onAbsent={() => store.toggleMark(date, lec.key, 'absent', state)}
          onTaughtAs={() => setTaughtFor(lec)}
        />
      ))}

      <TaughtAsSheet
        lec={taughtFor}
        current={taughtFor ? marks.get(date + '|' + taughtFor.key)?.taughtAs || null : null}
        onClose={() => setTaughtFor(null)}
        onPick={async (id) => {
          await store.setTaughtAs(date, taughtFor.key, id === taughtFor.subjectId ? null : id, state);
          setTaughtFor(null);
        }}
      />
      {daySheet ? <DaySheet date={date} info={info} onClose={() => setDaySheet(false)} /> : null}
    </Screen>
  );
}

function EmptyCard({ icon, title, text, children }) {
  return (
    <View style={[s.card, { borderRadius: 22, padding: 22, alignItems: 'center', gap: 10, marginTop: 8 }]}>
      <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center' }}>
        <Feather name={icon} size={24} color={C.ink} />
      </View>
      <Text style={[s.h2, { fontSize: 21, textAlign: 'center' }]}>{title}</Text>
      <Text style={[s.sub, { fontSize: 14, textAlign: 'center', lineHeight: 20 }]}>{text}</Text>
      {children}
    </View>
  );
}

function LectureCard({ lec, mark, st, name, taughtName, onPresent, onAbsent, onTaughtAs }) {
  const present = mark?.status === 'present';
  const absent = mark?.status === 'absent';
  const btn = (label, on, onColor, onPress) => (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      style={{ flex: 1, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? onColor : C.paper, borderWidth: on ? 0 : 1, borderColor: C.line }}
    >
      <Text style={{ fontFamily: F.semibold, fontSize: 14, color: on ? '#FFFFFF' : C.ink }}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={[s.card, { borderRadius: 18, padding: 13, gap: 10 }]}>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ width: 46 }}>
          <Text style={{ fontFamily: F.semibold, fontSize: 13, color: C.ink }}>{lec.start}</Text>
          <Text style={{ fontFamily: F.regular, fontSize: 13, color: C.muted }}>{lec.end}</Text>
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={{ fontFamily: F.semibold, fontSize: 15, color: taughtName ? C.faint : C.ink, textDecorationLine: taughtName ? 'line-through' : 'none' }}>{name}</Text>
          {taughtName ? (
            <View style={{ alignSelf: 'flex-start' }}>
              <Chip text={`Taught as ${taughtName}`} bg={C.blueSoft} fg={C.blueText} />
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={[s.sub, { fontSize: 12 }]}>{`Lecture · ${lec.hours} hr${lec.hours === 1 ? '' : 's'}`}</Text>
            <Pressable onPress={onTaughtAs} accessibilityRole="button" hitSlop={10}>
              <Text style={{ fontFamily: F.medium, fontSize: 12, color: C.blue, textDecorationLine: 'underline' }}>Taught as…</Text>
            </Pressable>
          </View>
        </View>
      </View>
      {st === 'upcoming' ? (
        <View style={{ height: 36, borderRadius: 12, backgroundColor: C.paper, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={[s.sub, { fontSize: 13 }]}>You can mark this after {lec.end}</Text>
        </View>
      ) : (
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {btn('Attended', present, C.green, onPresent)}
            {btn('Not attended', absent, C.orange, onAbsent)}
          </View>
          {st === 'auto' ? <Text style={{ fontFamily: F.medium, fontSize: 12, color: C.orangeText }}>Not marked by you · counted as absent</Text> : null}
        </View>
      )}
    </View>
  );
}

function TaughtAsSheet({ lec, current, onClose, onPick }) {
  const { state } = useStore();
  if (!lec) return null;
  const original = state.subjects.find((x) => x.id === lec.subjectId);
  const options = [
    { id: lec.subjectId, label: `No swap: ${subjectLabel(original)}` },
    ...swapOrder(state.subjects, lec.subjectId).map((x) => ({ id: x.id, label: subjectLabel(x) })),
  ];
  const selected = current || lec.subjectId;
  const selName = subjectLabel(state.subjects.find((x) => x.id === selected));
  return (
    <Sheet visible onClose={onClose} title="Taught as" subtitle={`${lec.start}–${lec.end}. ${lec.hours === 1 ? 'This hour counts' : 'These hours count'} for ${selName}.`}>
      {options.map((o) => {
        const on = o.id === selected;
        return (
          <Pressable
            key={o.id}
            onPress={() => onPick(o.id)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            style={{ minHeight: 50, paddingHorizontal: 14, borderRadius: 14, justifyContent: 'center', borderWidth: on ? 2 : 1, borderColor: on ? C.green : C.line, backgroundColor: on ? '#F1F7F3' : C.card }}
          >
            <Text style={{ fontFamily: F.semibold, fontSize: 15, color: C.ink }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </Sheet>
  );
}

/** Change what kind of day it is: normal, holiday, follow a weekday, or my own lectures. */
export function DaySheet({ date, info, onClose }) {
  const store = useStore();
  const { state } = store;
  const weekend = isOffDay(state, date);
  const currentMode = info.type === 'working' ? 'follow' : info.type === 'custom' ? 'custom' : info.type === 'holiday' ? 'holiday' : 'normal';
  const [mode, setMode] = useState(weekend && currentMode === 'normal' ? 'follow' : currentMode);
  const [follow, setFollow] = useState(info.followWeekday || 1);
  const [custom, setCustom] = useState(() => state.dayLectures.filter((l) => l.date === date));
  const [editing, setEditing] = useState(null); // index or 'new'

  const option = (key, title, text) => {
    const on = mode === key;
    return (
      <Pressable
        key={key}
        onPress={() => setMode(key)}
        accessibilityRole="radio"
        accessibilityState={{ checked: on }}
        style={{ padding: 14, borderRadius: 16, gap: 3, borderWidth: on ? 2 : 1, borderColor: on ? C.green : C.line, backgroundColor: on ? '#F1F7F3' : C.card }}
      >
        <Text style={{ fontFamily: F.semibold, fontSize: 15, color: C.ink }}>{title}</Text>
        <Text style={[s.sub, { fontSize: 13 }]}>{text}</Text>
      </Pressable>
    );
  };

  async function save() {
    let day = null;
    let lecs = null;
    if (mode === 'holiday') day = { type: 'holiday' };
    if (mode === 'follow') day = { type: 'follow', followWeekday: follow };
    if (mode === 'custom') {
      if (custom.length === 0) {
        Alert.alert('Add a lecture', 'Add at least one lecture, or pick another option.');
        return;
      }
      day = { type: 'custom' };
      lecs = custom;
    }
    const marked = state.marks.filter((m) => m.date === date).length;
    const go = async () => {
      await store.setDay(date, day, lecs, state);
      onClose();
    };
    if (marked > 0 && mode !== currentMode) {
      Alert.alert('Change this day?', 'Marks for lectures that no longer happen on this day will be removed.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Change', onPress: go },
      ]);
    } else {
      await go();
    }
  }

  return (
    <Sheet visible onClose={onClose} title={weekend ? `College on ${niceDate(date)}?` : `Change ${niceDate(date)}`} subtitle="Pick what happens on this day.">
      {editing !== null ? (
        <LectureForm
          initial={editing === 'new' ? null : custom[editing]}
          onCancel={() => setEditing(null)}
          onDelete={editing === 'new' ? null : () => { setCustom(custom.filter((_, i) => i !== editing)); setEditing(null); }}
          onSave={(l) => {
            if (editing === 'new') setCustom([...custom, l]);
            else setCustom(custom.map((x, i) => (i === editing ? { ...x, ...l } : x)));
            setEditing(null);
          }}
        />
      ) : (
        <>
          {option('normal', weekend ? 'Day off' : 'Normal day', weekend ? 'No lectures, like every weekend' : 'Lectures from your timetable')}
          {option('holiday', 'Holiday', 'No college. Not counted in your %')}
          {option('follow', "Follow a weekday's timetable", 'Colleges usually say "Saturday follows Monday"')}
          {mode === 'follow' ? (
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {[1, 2, 3, 4, 5].map((wd) => {
                const on = follow === wd;
                return (
                  <Pressable
                    key={wd}
                    onPress={() => setFollow(wd)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={WEEKDAY_LONG[wd]}
                    style={{ flex: 1, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? C.ink : C.card, borderWidth: on ? 0 : 1, borderColor: C.line }}
                  >
                    <Text style={{ fontFamily: F.semibold, fontSize: 13, color: on ? C.paper : C.ink }}>{WEEKDAY_SHORT[wd]}</Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
          {option('custom', 'Add lectures myself', 'For a special schedule')}
          {mode === 'custom' ? (
            <View style={{ gap: 8 }}>
              {custom.map((l, i) => (
                <Pressable key={l.id || i} onPress={() => setEditing(i)} accessibilityRole="button" style={{ flexDirection: 'row', gap: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: C.line }}>
                  <Text style={{ fontFamily: F.semibold, fontSize: 13, color: C.ink, width: 92 }}>{l.start}–{l.end}</Text>
                  <Text style={{ flex: 1, fontFamily: F.medium, fontSize: 14, color: C.ink }}>{subjectLabel(state.subjects.find((x) => x.id === l.subjectId))}</Text>
                </Pressable>
              ))}
              <Button title="+ Add lecture" kind="soft" onPress={() => setEditing('new')} />
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
            <Button title="Cancel" kind="soft" style={{ flex: 1 }} onPress={onClose} />
            <Button title="Save" style={{ flex: 2 }} onPress={save} />
          </View>
        </>
      )}
    </Sheet>
  );
}
