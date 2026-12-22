// Reports: this month, last month, whole sem, or any custom range.

import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useStore } from '../../store';
import { C, F, Field, Screen, pickDate, s } from '../../ui';
import { computeStats, percent } from '../../lib/attendance';
import { addMonths, firstOfMonth, lastOfMonth, shortDate } from '../../lib/dates';

export default function Reports() {
  const { state, now, today } = useStore();
  const semStart = state.settings.semStart;
  const [tab, setTab] = useState('month');
  const [custom, setCustom] = useState({ from: firstOfMonth(today), to: today });

  const range = useMemo(() => {
    if (tab === 'month') return { from: firstOfMonth(today), to: today };
    if (tab === 'last') {
      const f = addMonths(today, -1);
      return { from: f, to: lastOfMonth(f) };
    }
    if (tab === 'sem') return { from: semStart, to: state.settings.semEnd || today };
    return custom;
  }, [tab, today, semStart, state.settings.semEnd, custom]);

  const st = useMemo(() => computeStats(state, range.from, range.to, now), [state, range, now]);
  const pct = percent(st.attended, st.total);
  const min = state.settings.minPercent;
  const color = pct === null ? C.faint : pct >= min ? C.green : C.orange;

  const tabs = [['month', 'This month'], ['last', 'Last month'], ['sem', 'Whole sem'], ['custom', 'Custom']];

  return (
    <Screen>
      <Text style={s.h1}>Reports</Text>

      <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: 4, padding: 4, backgroundColor: '#E9E5DC', borderRadius: 14 }}>
        {tabs.map(([k, label]) => {
          const on = tab === k;
          return (
            <Pressable
              key={k}
              onPress={() => setTab(k)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              style={{ flex: 1, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? C.card : 'transparent' }}
            >
              <Text style={{ fontFamily: F.semibold, fontSize: 12, color: on ? C.ink : C.muted }}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      {tab === 'custom' ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Field
            style={{ flex: 1, backgroundColor: C.card, borderWidth: 1, borderColor: C.line }}
            label="From"
            value={shortDate(custom.from)}
            onPress={() => pickDate(custom.from, (d) => setCustom((c) => ({ from: d, to: d > c.to ? d : c.to })), { min: semStart, max: today })}
          />
          <Field
            style={{ flex: 1, backgroundColor: C.card, borderWidth: 1, borderColor: C.line }}
            label="To"
            value={shortDate(custom.to)}
            onPress={() => pickDate(custom.to, (d) => setCustom((c) => ({ to: d, from: d < c.from ? d : c.from })), { min: semStart, max: today })}
          />
        </View>
      ) : (
        <Text style={s.sub}>{shortDate(range.from < semStart ? semStart : range.from)} – {shortDate(range.to > today ? today : range.to)}</Text>
      )}

      <View style={[s.card, { padding: 16, gap: 12 }]}>
        <View style={[s.row, { justifyContent: 'space-between', alignItems: 'flex-end' }]}>
          <Text style={{ fontFamily: F.display, fontSize: 44, lineHeight: 48, color }}>{pct === null ? '—' : `${pct.toFixed(1)}%`}</Text>
          <Text style={[s.sub, { fontFamily: F.medium, marginBottom: 6 }]}>{st.attended} of {st.total} hrs attended</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Stat n={st.attended} label="Attended" bg={C.greenSoft} fg={C.green} />
          <Stat n={st.absent} label="Missed" bg={C.orangeSoft} fg={C.orangeText} />
          <Stat n={st.auto} label="Not marked by you" bg={C.soft} fg="#3A3833" />
        </View>
        {st.pending.length ? <Text style={[s.sub, { fontSize: 12 }]}>{st.pending.length} lecture{st.pending.length > 1 ? 's' : ''} waiting to be marked are not counted yet.</Text> : null}
      </View>

      <View style={[s.card, { overflow: 'hidden' }]}>
        <View style={[s.row, { paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#EEEAE2' }]}>
          <Text style={[s.label, { flex: 1 }]}>SUBJECT</Text>
          <Text style={[s.label, { width: 70, textAlign: 'right' }]}>HOURS</Text>
          <Text style={[s.label, { width: 64, textAlign: 'right' }]}>%</Text>
        </View>
        {state.subjects.map((sub, i) => {
          const b = st.bySubject[sub.id] || { attended: 0, total: 0 };
          const p = percent(b.attended, b.total);
          return (
            <View key={sub.id} style={[s.row, { paddingHorizontal: 16, paddingVertical: 11, borderTopWidth: i ? 1 : 0, borderTopColor: '#EEEAE2' }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: F.medium, fontSize: 14, color: C.ink }}>{sub.name}</Text>
                {sub.faculty ? <Text style={[s.sub, { fontSize: 12 }]}>{sub.faculty}</Text> : null}
              </View>
              <Text style={{ width: 70, textAlign: 'right', fontFamily: F.regular, fontSize: 14, color: C.muted }}>{b.attended} / {b.total}</Text>
              <Text style={{ width: 64, textAlign: 'right', fontFamily: F.semibold, fontSize: 14, color: p === null ? C.faint : p >= min ? C.green : C.orange }}>
                {p === null ? '—' : `${p.toFixed(1)}%`}
              </Text>
            </View>
          );
        })}
      </View>
    </Screen>
  );
}

function Stat({ n, label, bg, fg }) {
  return (
    <View style={{ flex: 1, padding: 10, borderRadius: 12, backgroundColor: bg, gap: 2 }}>
      <Text style={{ fontFamily: F.display, fontSize: 20, color: fg }}>{n} hr{n === 1 ? '' : 's'}</Text>
      <Text style={{ fontFamily: F.regular, fontSize: 11, color: fg }}>{label}</Text>
    </View>
  );
}

