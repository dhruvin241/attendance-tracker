// Subjects: add, rename, delete (only if no lecture or mark uses it).
// A subject can have a faculty name; each faculty's attendance is counted separately.

import { useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useStore } from '../store';
import { Button, C, F, Screen, Sheet, s } from '../ui';
import { LIMITS } from '../lib/limits';
import { cleanName } from '../components/LectureForm';
import { findSame, subjectLabel } from '../lib/subjects';

export default function Subjects() {
  const store = useStore();
  const { state } = store;
  const [edit, setEdit] = useState(null); // {id?, name, faculty}

  async function save() {
    const n = cleanName(edit.name);
    const f = cleanName(edit.faculty || '');
    if (!n) return;
    if (findSame(state.subjects, n, f, edit.id)) {
      Alert.alert('Already added', `${subjectLabel({ name: n, faculty: f })} is already in your subjects.`);
      return;
    }
    if (edit.id) await store.renameSubject(edit.id, n, f);
    else {
      if (state.subjects.length >= LIMITS.subjects) {
        Alert.alert('Too many subjects', `You can have up to ${LIMITS.subjects} subjects.`);
        return;
      }
      await store.addSubject(n, f);
    }
    setEdit(null);
  }

  async function remove() {
    const ok = await store.deleteSubject(edit.id, state);
    if (!ok) {
      Alert.alert("Can't delete", 'This subject is used in your timetable or attendance. Remove it from the timetable first.');
      return;
    }
    setEdit(null);
  }

  return (
    <Screen>
      <View style={[s.row, { gap: 6 }]}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/timetable'))} accessibilityRole="button" accessibilityLabel="Back" style={{ width: 44, height: 44, marginLeft: -12, alignItems: 'center', justifyContent: 'center' }}>
          <Feather name="chevron-left" size={24} color={C.ink} />
        </Pressable>
        <Text style={[s.h1, { flex: 1 }]}>Subjects</Text>
        <Button title="+ Add" kind="outline" small onPress={() => setEdit({ name: '', faculty: '' })} />
      </View>
      <View style={[s.card, { overflow: 'hidden' }]}>
        {state.subjects.length === 0 ? <Text style={[s.sub, { padding: 16 }]}>No subjects yet.</Text> : null}
        {state.subjects.map((x, i) => (
          <Pressable
            key={x.id}
            onPress={() => setEdit({ id: x.id, name: x.name, faculty: x.faculty || '' })}
            accessibilityRole="button"
            style={[s.row, { minHeight: 52, paddingHorizontal: 16, borderTopWidth: i ? 1 : 0, borderTopColor: '#EEEAE2' }]}
          >
            <View style={{ flex: 1, paddingVertical: 8 }}>
              <Text style={{ fontFamily: F.semibold, fontSize: 15, color: C.ink }}>{x.name}</Text>
              {x.faculty ? <Text style={[s.sub, { fontSize: 13 }]}>{x.faculty}</Text> : null}
            </View>
            <Feather name="edit-2" size={16} color={C.faint} />
          </Pressable>
        ))}
      </View>

      {edit ? (
        <Sheet visible onClose={() => setEdit(null)} title={edit.id ? 'Edit subject' : 'New subject'} subtitle="If two faculties teach this subject, add it twice: once for each faculty. Leave faculty empty for a lab both of them take.">
          <TextInput
            value={edit.name}
            onChangeText={(t) => setEdit({ ...edit, name: t })}
            placeholder="Subject name"
            placeholderTextColor="#8C877D"
            maxLength={LIMITS.nameLength}
            autoFocus
            accessibilityLabel="Subject name"
            style={{ minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: C.line, paddingHorizontal: 12, fontFamily: F.regular, fontSize: 16, color: C.ink }}
          />
          <TextInput
            value={edit.faculty}
            onChangeText={(t) => setEdit({ ...edit, faculty: t })}
            placeholder="Faculty full name (optional)"
            placeholderTextColor="#8C877D"
            maxLength={LIMITS.nameLength}
            accessibilityLabel="Faculty name"
            style={{ minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: C.line, paddingHorizontal: 12, fontFamily: F.regular, fontSize: 16, color: C.ink }}
          />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {edit.id ? <Button title="Delete" kind="soft" style={{ flex: 1 }} onPress={remove} /> : null}
            <Button title="Save" style={{ flex: 2 }} onPress={save} />
          </View>
        </Sheet>
      ) : null}
    </Screen>
  );
}
