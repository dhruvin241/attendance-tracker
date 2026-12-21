// Subjects: add, rename, delete (only if no lecture or mark uses it).

import { useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useStore } from '../store';
import { Button, C, F, Screen, Sheet, s } from '../ui';
import { LIMITS } from '../lib/limits';
import { cleanName } from '../components/LectureForm';

export default function Subjects() {
  const store = useStore();
  const { state } = store;
  const [edit, setEdit] = useState(null); // {id?, name}

  async function save() {
    const n = cleanName(edit.name);
    if (!n) return;
    if (state.subjects.some((x) => x.id !== edit.id && x.name.toLowerCase() === n.toLowerCase())) {
      Alert.alert('Already added', `${n} is already in your subjects.`);
      return;
    }
    if (edit.id) await store.renameSubject(edit.id, n);
    else {
      if (state.subjects.length >= LIMITS.subjects) {
        Alert.alert('Too many subjects', `You can have up to ${LIMITS.subjects} subjects.`);
        return;
      }
      await store.addSubject(n);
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
        <Button title="+ Add" kind="outline" small onPress={() => setEdit({ name: '' })} />
      </View>
      <View style={[s.card, { overflow: 'hidden' }]}>
        {state.subjects.length === 0 ? <Text style={[s.sub, { padding: 16 }]}>No subjects yet.</Text> : null}
        {state.subjects.map((x, i) => (
          <Pressable
            key={x.id}
            onPress={() => setEdit({ id: x.id, name: x.name })}
            accessibilityRole="button"
            style={[s.row, { minHeight: 52, paddingHorizontal: 16, borderTopWidth: i ? 1 : 0, borderTopColor: '#EEEAE2' }]}
          >
            <Text style={{ flex: 1, fontFamily: F.semibold, fontSize: 15, color: C.ink }}>{x.name}</Text>
            <Feather name="edit-2" size={16} color={C.faint} />
          </Pressable>
        ))}
      </View>

      {edit ? (
        <Sheet visible onClose={() => setEdit(null)} title={edit.id ? 'Rename subject' : 'New subject'}>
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
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {edit.id ? <Button title="Delete" kind="soft" style={{ flex: 1 }} onPress={remove} /> : null}
            <Button title="Save" style={{ flex: 2 }} onPress={save} />
          </View>
        </Sheet>
      ) : null}
    </Screen>
  );
}
