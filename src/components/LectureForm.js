// Form for one lecture: subject, start, end, hours. Used by the timetable
// editor and by "Add lectures myself" on special days.

import { useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import { useStore } from '../store';
import { Button, C, F, Field, pickTime, s } from '../ui';
import { hoursBetween, minutesOf } from '../lib/dates';
import { LIMITS } from '../lib/limits';
import { findSame, subjectLabel } from '../lib/subjects';

export function cleanName(text) {
  return text.replace(/[\u0000-\u001F\u007F]/g, '').replace(/\s+/g, ' ').trim().slice(0, LIMITS.nameLength);
}

export function SubjectPicker({ value, onChange }) {
  const { state, addSubject } = useStore();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [faculty, setFaculty] = useState('');

  async function add() {
    const n = cleanName(name);
    const f = cleanName(faculty);
    if (!n) return;
    const same = findSame(state.subjects, n, f);
    if (same) {
      onChange(same.id);
      setName(''); setFaculty(''); setAdding(false);
      return;
    }
    if (state.subjects.length >= LIMITS.subjects) {
      Alert.alert('Too many subjects', `You can have up to ${LIMITS.subjects} subjects.`);
      return;
    }
    const sub = await addSubject(n, f);
    onChange(sub.id);
    setName('');
    setFaculty('');
    setAdding(false);
  }

  return (
    <View style={{ gap: 8 }}>
      <Text style={s.label}>Subject</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {state.subjects.map((sub) => {
          const on = sub.id === value;
          return (
            <Pressable
              key={sub.id}
              onPress={() => onChange(sub.id)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              style={{ minHeight: 40, paddingHorizontal: 12, borderRadius: 99, justifyContent: 'center', backgroundColor: on ? C.ink : C.paper, borderWidth: 1, borderColor: on ? C.ink : C.line }}
            >
              <Text style={{ fontFamily: F.semibold, fontSize: 13, color: on ? C.paper : C.ink }}>{subjectLabel(sub)}</Text>
            </Pressable>
          );
        })}
        {!adding ? (
          <Pressable onPress={() => setAdding(true)} accessibilityRole="button" style={{ minHeight: 40, paddingHorizontal: 12, borderRadius: 99, justifyContent: 'center', borderWidth: 1, borderStyle: 'dashed', borderColor: '#CFC9BC' }}>
            <Text style={{ fontFamily: F.semibold, fontSize: 13, color: C.ink }}>+ New subject</Text>
          </Pressable>
        ) : null}
      </View>
      {adding ? (
        <View style={{ gap: 8 }}>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Subject name"
            placeholderTextColor="#8C877D"
            maxLength={LIMITS.nameLength}
            autoFocus
            accessibilityLabel="New subject name"
            style={{ flex: 1, minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: C.line, paddingHorizontal: 12, fontFamily: F.regular, fontSize: 16, color: C.ink, backgroundColor: C.card }}
          />
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <TextInput
              value={faculty}
              onChangeText={setFaculty}
              placeholder="Faculty (optional)"
              placeholderTextColor="#8C877D"
              maxLength={LIMITS.nameLength}
              onSubmitEditing={add}
              accessibilityLabel="Faculty name"
              style={{ flex: 1, minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: C.line, paddingHorizontal: 12, fontFamily: F.regular, fontSize: 16, color: C.ink, backgroundColor: C.card }}
            />
            <Button title="Add" small onPress={add} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** Edits one lecture { subjectId, start, end, hours }. Calls onSave(lecture) when valid. */
export function LectureForm({ initial, onSave, onCancel, onDelete }) {
  const [subjectId, setSubjectId] = useState(initial?.subjectId || null);
  const [start, setStart] = useState(initial?.start || '10:00');
  const [end, setEnd] = useState(initial?.end || '11:00');
  const [hours, setHours] = useState(initial?.hours || 1);
  // Keep auto-updating hours unless the student set a custom value earlier.
  const [hoursTouched, setHoursTouched] = useState(!!initial && initial.hours !== hoursBetween(initial.start, initial.end));

  function setTimes(st, en) {
    setStart(st);
    setEnd(en);
    if (!hoursTouched && minutesOf(en) > minutesOf(st)) setHours(hoursBetween(st, en));
  }

  function save() {
    if (!subjectId) {
      Alert.alert('Pick a subject', 'Choose which subject this lecture is.');
      return;
    }
    if (minutesOf(end) <= minutesOf(start)) {
      Alert.alert('Check the times', 'End time must be after start time.');
      return;
    }
    onSave({ subjectId, start, end, hours });
  }

  return (
    <View style={{ gap: 12 }}>
      <SubjectPicker value={subjectId} onChange={setSubjectId} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Field style={{ flex: 1 }} label="Starts" value={start} onPress={() => pickTime(start, (t) => setTimes(t, end))} />
        <Field style={{ flex: 1 }} label="Ends" value={end} onPress={() => pickTime(end, (t) => setTimes(start, t))} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <Text style={s.label}>Counts as</Text>
          <Text style={[s.sub, { fontSize: 12 }]}>1-hour lecture = 1, 2-hour lab = 2</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Button title="−" kind="soft" small accessibilityLabel="Less" onPress={() => { setHoursTouched(true); setHours(Math.max(0.5, hours - 0.5)); }} />
          <Text style={{ width: 64, textAlign: 'center', fontFamily: F.display, fontSize: 18, color: C.ink }}>{hours} hr{hours === 1 ? '' : 's'}</Text>
          <Button title="+" kind="soft" small accessibilityLabel="More" onPress={() => { setHoursTouched(true); setHours(Math.min(12, hours + 0.5)); }} />
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
        {onDelete ? <Button title="Delete" kind="soft" style={{ flex: 1 }} onPress={onDelete} /> : null}
        {onCancel ? <Button title="Cancel" kind="soft" style={{ flex: 1 }} onPress={onCancel} /> : null}
        <Button title="Save lecture" style={{ flex: 2 }} onPress={save} />
      </View>
    </View>
  );
}
