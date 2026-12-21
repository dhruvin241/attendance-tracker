// Month calendar. Each day is coloured by what happened. Tap a day for quick
// actions: mark attendance, holiday, working day, or more options.

import { useMemo, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useStore } from '../../store';
import { Button, C, F, Screen, Sheet, s } from '../../ui';
import { computeStats, dayStatus, isOffDay, lecturesForDate, percent } from '../../lib/attendance';
import { MONTH_LONG, WEEKDAY_LONG, addDays, addMonths, firstOfMonth, lastOfMonth, niceDate, toDate, weekdayOf } from '../../lib/dates';
import { DaySheet } from '../../components/DayView';

const LOOK = {
  all: { bg: C.green, fg: '#FFFFFF' },
  'today-open': { bg: C.greenPale, fg: C.ink },
  some: { bg: C.greenPale, fg: C.ink },
  none: { bg: C.orange, fg: '#FFFFFF' },
  pending: { bg: '#FFFFFF', fg: C.blueText, dashed: C.blue },
  holiday: { bg: '#E4E0D6', fg: '#3A3833' },
  off: { bg: 'transparent', fg: '#A29D93' },
  future: { bg: '#FFFFFF', fg: C.ink, border: C.line },
};

const TEXT = {
  all: 'All attended',
  'today-open': 'All marked so far',
  some: 'Some missed',
  none: 'All missed',
  pending: 'Not marked yet',
  holiday: 'Holiday · not counted',
  off: 'No lectures',
  future: 'Upcoming',
};

export default function Calendar() {
  const { state, now, today } = useStore();
  const [month, setMonth] = useState(firstOfMonth(today));
  const [picked, setPicked] = useState(null); // date with the quick-actions sheet open
  const [changing, setChanging] = useState(null); // date with the full "change day" sheet open
  const end = lastOfMonth(month);
  const dt = toDate(month);

  // Rows of exactly 7 days (Mon-Sun), so the grid never wraps wrongly on any phone.
  const weeks = useMemo(() => {
    const cells = [];
    for (let i = 1; i < weekdayOf(month); i++) cells.push(null);
    for (let d = month; d <= end; d = addDays(d, 1)) cells.push({ date: d, st: dayStatus(state, d, now) });
    while (cells.length % 7) cells.push(null);
    const rows = [];
    for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
    return rows;
  }, [state, month, end, now]);

  const st = computeStats(state, month, end, now);
  const pct = percent(st.attended, st.total);

  return (
    <Screen>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <View style={{ flex: 1 }}>
          <Text style={s.h1}>{MONTH_LONG[dt.getMonth()]} {dt.getFullYear()}</Text>
          <Text style={s.sub}>{pct === null ? 'Nothing counted this month yet' : `${pct.toFixed(1)}% this month · ${st.attended} / ${st.total} hrs`}</Text>
        </View>
        <View style={[s.row, { gap: 6 }]}>
          <RoundBtn icon="chevron-left" label="Previous month" onPress={() => setMonth(addMonths(month, -1))} />
          <RoundBtn icon="chevron-right" label="Next month" onPress={() => setMonth(addMonths(month, 1))} />
        </View>
      </View>

      <View style={[s.card, { paddingVertical: 12, paddingHorizontal: 8, gap: 6 }]}>
        <View style={{ flexDirection: 'row' }}>
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => (
            <Text key={w} style={{ flex: 1, textAlign: 'center', fontFamily: F.medium, fontSize: 12, color: C.muted }}>{w}</Text>
          ))}
        </View>
        {weeks.map((week, wi) => (
          <View key={wi} style={{ flexDirection: 'row' }}>
            {week.map((c, i) => (
              <View key={i} style={{ flex: 1, paddingHorizontal: 2 }}>
                {c ? <DayCell c={c} isToday={c.date === today} onPress={() => setPicked(c.date)} /> : <View style={{ height: 48 }} />}
              </View>
            ))}
          </View>
        ))}
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 10, paddingHorizontal: 4 }}>
        <Legend label="All attended"><Swatch bg={C.green} /></Legend>
        <Legend label="Some missed"><Swatch bg={C.greenPale} /></Legend>
        <Legend label="All missed"><Swatch bg={C.orange} /></Legend>
        <Legend label="Not marked"><Swatch bg="#FFFFFF" border={C.blue} dashed /></Legend>
        <Legend label="Upcoming"><Swatch bg="#FFFFFF" border={C.line} /></Legend>
        <Legend label="Holiday (H)"><Swatch bg="#E4E0D6" /></Legend>
        <Legend label="Working day (W)"><Text style={{ width: 16, textAlign: 'center', fontFamily: F.semibold, fontSize: 12, color: C.ink }}>W</Text></Legend>
        <Legend label="Today"><Swatch bg="#FFFFFF" border={C.ink} thick /></Legend>
      </View>
      <Text style={[s.sub, { fontSize: 12, paddingHorizontal: 4 }]}>Tap a day to mark it, make it a holiday, or mark a working Saturday.</Text>

      {picked ? (
        <DayActions
          date={picked}
          onClose={() => setPicked(null)}
          onMore={() => {
            setChanging(picked);
            setPicked(null);
          }}
        />
      ) : null}
      {changing ? <DaySheet date={changing} info={dayStatus(state, changing, now).info} onClose={() => setChanging(null)} /> : null}
    </Screen>
  );
}

function DayCell({ c, isToday, onPress }) {
  const look = LOOK[c.st.kind];
  const working = c.st.info.type === 'working' || c.st.info.type === 'custom';
  const tag = isToday ? 'Today' : c.st.kind === 'holiday' ? 'H' : working ? 'W' : null;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${niceDate(c.date)}: ${TEXT[c.st.kind]}${working ? ', working day' : ''}${isToday ? ', today' : ''}`}
      style={{
        height: 48,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: look.bg,
        borderWidth: isToday ? 2 : look.dashed ? 1.5 : look.border ? 1 : 0,
        borderColor: isToday ? C.ink : look.dashed || look.border || 'transparent',
        borderStyle: look.dashed && !isToday ? 'dashed' : 'solid',
      }}
    >
      <Text style={{ fontFamily: F.semibold, fontSize: 15, color: look.fg }}>{toDate(c.date).getDate()}</Text>
      {tag ? <Text style={{ fontFamily: F.semibold, fontSize: 9, color: look.fg, marginTop: -1 }}>{tag}</Text> : null}
    </Pressable>
  );
}

/** Quick actions for one day, shown when it is tapped in the calendar. */
function DayActions({ date, onClose, onMore }) {
  const store = useStore();
  const { state, now } = store;
  const st = dayStatus(state, date, now);
  const info = st.info;
  const s0 = state.settings;
  const inSem = s0.semStart && date >= s0.semStart && (!s0.semEnd || date <= s0.semEnd);
  const lecs = lecturesForDate(state, date);
  const weekend = isOffDay(state, date);
  const marked = state.marks.filter((m) => m.date === date).length;

  function confirmThen(go) {
    if (marked > 0) {
      Alert.alert('Change this day?', `${marked} marked lecture${marked > 1 ? 's' : ''} on this day will be removed.`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Change', style: 'destructive', onPress: go },
      ]);
    } else go();
  }
  const makeHoliday = () => confirmThen(async () => { await store.setDay(date, { type: 'holiday' }, null, state); onClose(); });
  const undoDay = () => confirmThen(async () => { await store.setDay(date, null, null, state); onClose(); });
  const open = () => {
    onClose();
    router.push(`/day/${date}`);
  };

  const status =
    info.type === 'holiday' ? 'Holiday · not counted in your %'
      : info.type === 'working' ? `Working day · ${WEEKDAY_LONG[info.followWeekday]} timetable`
        : info.type === 'custom' ? 'Changed day · your own lectures'
          : lecs.length ? `${lecs.length} lecture${lecs.length === 1 ? '' : 's'} · ${TEXT[st.kind]}`
            : weekend ? 'Weekend · no college' : 'No lectures';

  return (
    <Sheet visible onClose={onClose} title={niceDate(date, true)} subtitle={inSem ? status : 'Outside your sem dates'}>
      {!inSem ? (
        <Button title="Close" kind="soft" onPress={onClose} />
      ) : (
        <>
          {lecs.length ? <Button title="Mark attendance" onPress={open} /> : null}
          {info.type === 'holiday' ? (
            <Button title="Not a holiday" kind="outline" onPress={undoDay} />
          ) : lecs.length || !weekend ? (
            <Button title="Mark as holiday" kind="outline" onPress={makeHoliday} />
          ) : null}
          {weekend && info.type !== 'working' && info.type !== 'custom' ? (
            <Button title="College was open (working day)" kind={lecs.length ? 'soft' : 'dark'} onPress={onMore} />
          ) : null}
          {info.type === 'working' || info.type === 'custom' ? <Button title="Back to normal" kind="outline" onPress={undoDay} /> : null}
          <Button title="More options" kind="text" onPress={onMore} />
        </>
      )}
    </Sheet>
  );
}

function Legend({ label, children }) {
  return (
    <View style={[s.row, { gap: 8, width: '50%' }]}>
      {children}
      <Text style={{ fontFamily: F.regular, fontSize: 13, color: '#3A3833' }}>{label}</Text>
    </View>
  );
}

function Swatch({ bg, border, dashed, thick }) {
  return <View style={{ width: 16, height: 16, borderRadius: 5, backgroundColor: bg, borderWidth: border ? (thick ? 2 : 1.5) : 0, borderColor: border, borderStyle: dashed ? 'dashed' : 'solid' }} />;
}

function RoundBtn({ icon, label, onPress }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={{ width: 44, height: 44, borderRadius: 99, borderWidth: 1, borderColor: '#D9D4C9', backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' }}>
      <Feather name={icon} size={18} color={C.ink} />
    </Pressable>
  );
}
