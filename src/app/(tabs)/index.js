// Home: overall % till today and every subject with its 75% helper.

import { useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useStore } from '../../store';
import { C, Chip, F, Screen, s } from '../../ui';
import { computeStats, helper, helperText, pendingDays, percent } from '../../lib/attendance';
import { MONTH_LONG, WEEKDAY_LONG, shortDate, toDate, weekdayOf } from '../../lib/dates';

export default function Home() {
  const { state, now, today } = useStore();
  const min = state.settings.minPercent;
  const stats = useMemo(() => computeStats(state, state.settings.semStart, today, now), [state, today, now]);
  const pending = useMemo(() => pendingDays(state, now), [state, now]);
  const pendingCount = pending.reduce((a, p) => a + p.count, 0);
  const pct = percent(stats.attended, stats.total);
  const h = helper(stats.attended, stats.total, min);
  const dt = toDate(today);

  const subjects = state.subjects.map((sub) => {
    const b = stats.bySubject[sub.id] || { attended: 0, total: 0 };
    return { ...sub, ...b, pct: percent(b.attended, b.total), help: helper(b.attended, b.total, min) };
  });

  return (
    <Screen>
      <View>
        <Text style={s.sub}>{WEEKDAY_LONG[weekdayOf(today)]}, {dt.getDate()} {MONTH_LONG[dt.getMonth()]}</Text>
        <Text style={[s.h1, { marginTop: 2 }]}>Your attendance</Text>
      </View>

      {pendingCount > 0 ? (
        <Pressable
          onPress={() => router.push(pending[0].date === today ? '/today' : `/day/${pending[0].date}`)}
          accessibilityRole="button"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, backgroundColor: C.blueSoft }}
        >
          <View style={{ width: 8, height: 8, borderRadius: 99, backgroundColor: C.blue }} />
          <Text style={{ flex: 1, fontFamily: F.regular, fontSize: 14, color: C.blueText }}>
            {pendingCount} lecture{pendingCount > 1 ? 's' : ''} not marked yet
          </Text>
          <Text style={{ fontFamily: F.semibold, fontSize: 14, color: C.blueText }}>Mark now</Text>
        </Pressable>
      ) : null}

      <View style={[s.card, { padding: 16, gap: 8 }]}>
        <View style={s.row}>
          <Text style={[s.sub, { flex: 1 }]}>Overall, till today</Text>
          <Text style={s.sub}>Since {shortDate(state.settings.semStart)}</Text>
        </View>
        <View style={[s.row, { alignItems: 'flex-end' }]}>
          <Text style={{ fontFamily: F.display, fontSize: 52, lineHeight: 56, color: C.ink, letterSpacing: -1.5 }}>
            {pct === null ? '—' : pct.toFixed(1)}
          </Text>
          {pct !== null ? <Text style={{ fontFamily: F.display, fontSize: 26, color: C.ink, marginBottom: 6 }}>%</Text> : null}
          <Text style={[s.sub, { marginLeft: 'auto', marginBottom: 8, fontFamily: F.medium }]}>
            {stats.attended} of {stats.total} hrs
          </Text>
        </View>
        <Bar pct={pct} min={min} height={10} color={C.green} />
        <View style={[s.row, { gap: 8, marginTop: 6 }]}>
          <Feather name={h.kind === 'need' ? 'alert-circle' : 'check-circle'} size={18} color={h.kind === 'need' ? C.orange : C.green} />
          <Text style={{ flex: 1, fontFamily: F.medium, fontSize: 14, color: h.kind === 'need' ? C.orangeText : C.green }}>
            {h.kind === 'none' ? 'Mark your lectures to see your %'
              : h.kind === 'skip' ? `You can skip ${h.n} hrs and stay above ${min}%`
                : h.kind === 'need' ? `Attend the next ${h.n} hrs to reach ${min}%`
                  : `Below ${min}%`}
          </Text>
        </View>
      </View>


      <View style={[s.row, { justifyContent: 'space-between', marginTop: 4 }]}>
        <Text style={s.h2}>Subjects</Text>
        <Text style={[s.sub, { fontSize: 12 }]}>Hours attended / held</Text>
      </View>

      <View style={[s.card, { overflow: 'hidden' }]}>
        {subjects.length === 0 ? (
          <Text style={[s.sub, { padding: 16 }]}>No subjects yet. Add your timetable in the Timetable tab.</Text>
        ) : null}
        {subjects.map((sub, i) => {
          const ok = sub.help.kind !== 'need';
          const color = sub.total === 0 ? C.faint : ok ? C.green : C.orange;
          return (
            <View key={sub.id} style={{ paddingHorizontal: 16, paddingVertical: 10, gap: 6, borderTopWidth: i ? 1 : 0, borderTopColor: '#EEEAE2' }}>
              <View style={[s.row, { justifyContent: 'space-between' }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: F.semibold, fontSize: 15, color: C.ink }}>{sub.name}</Text>
                  {sub.faculty ? <Text style={[s.sub, { fontSize: 12 }]}>{sub.faculty}</Text> : null}
                </View>
                <Text style={{ fontFamily: F.display, fontSize: 18, color }}>{sub.pct === null ? '—' : `${sub.pct.toFixed(1)}%`}</Text>
              </View>
              <Bar pct={sub.pct} min={min} height={6} color={color} />
              <View style={[s.row, { justifyContent: 'space-between' }]}>
                <Text style={[s.sub, { fontSize: 12 }]}>{sub.attended} / {sub.total} hrs</Text>
                {sub.total > 0 ? (
                  <Chip text={helperText(sub.help)} bg={ok ? C.greenSoft : C.orangeSoft} fg={ok ? C.green : C.orangeText} />
                ) : null}
              </View>
            </View>
          );
        })}
      </View>
    </Screen>
  );
}

function Bar({ pct, min, height, color }) {
  const w = pct === null ? 0 : Math.max(0, Math.min(100, pct));
  return (
    <View style={{ height: height + 8, justifyContent: 'center' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={{ height, borderRadius: 99, backgroundColor: C.soft, overflow: 'hidden' }}>
        <View style={{ width: `${w}%`, height: '100%', borderRadius: 99, backgroundColor: color }} />
      </View>
      <View style={{ position: 'absolute', left: `${min}%`, top: 0, bottom: 0, width: 2, borderRadius: 2, backgroundColor: C.ink, opacity: 0.6 }} />
    </View>
  );
}
