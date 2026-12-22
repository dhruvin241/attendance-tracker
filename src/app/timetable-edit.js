// Timetable editor. Changes are saved as a new version from a chosen date,
// so attendance already marked on earlier days stays correct.

import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { subjectKey, subjectLabel } from '../lib/subjects';
import { useStore } from '../store';
import { Button, C, F, Field, Screen, Sheet, pickDate, s } from '../ui';
import { activeVersion } from '../lib/attendance';
import { WEEKDAY_SHORT, maxDate, minutesOf, niceDate, shortDate } from '../lib/dates';
import { LIMITS } from '../lib/limits';
import { LectureForm } from '../components/LectureForm';
import { photoReaderReady, pickSource, readTimetable } from '../lib/photoReader';
import { batchesIn, forBatch, planDraft } from '../lib/timetablePhoto';
import { applyAnswer, doubtsForBatch } from '../lib/timetableChecks';

let tmpKey = 0;

export default function TimetableEdit() {
  const params = useLocalSearchParams();
  const first = params.first === '1';
  const store = useStore();
  const { state, today } = store;
  const base = activeVersion(state, today) || [...state.versions].sort((a, b) => (a.from < b.from ? 1 : -1))[0];
  const [draft, setDraft] = useState(() =>
    base ? state.slots.filter((x) => x.versionId === base.id).map((x) => ({ ...x, _k: ++tmpKey })) : [],
  );
  const [day, setDay] = useState(1);
  const [editing, setEditing] = useState(null); // slot _k or 'new'
  const [saving, setSaving] = useState(false);
  // null | 'choose' | { step: 'reading', progress } | { step: 'batch' | 'doubts' | 'result', ... }
  const [photo, setPhoto] = useState(null);

  const daySlots = useMemo(() => draft.filter((x) => x.weekday === day).sort((a, b) => minutesOf(a.start) - minutesOf(b.start)), [draft, day]);
  const name = (id) => subjectLabel(state.subjects.find((x) => x.id === id));
  const editingSlot = editing && editing !== 'new' ? draft.find((x) => x._k === editing) : null;

  function close() {
    if (router.canGoBack()) router.back();
    else router.replace('/timetable');
  }

  function onSaveLecture(l) {
    const others = draft.filter((x) => x.weekday === day && x._k !== editing);
    const clash = others.find((x) => minutesOf(l.start) < minutesOf(x.end) && minutesOf(x.start) < minutesOf(l.end));
    if (clash) {
      Alert.alert('Time clash', `This overlaps ${name(clash.subjectId)} (${clash.start}–${clash.end}). Save anyway?`, [
        { text: 'Change time', style: 'cancel' },
        { text: 'Save anyway', onPress: () => commitLecture(l) },
      ]);
      return;
    }
    commitLecture(l);
  }

  function commitLecture(l) {
    if (editing === 'new') {
      if (draft.length >= LIMITS.slots) {
        Alert.alert('Too many lectures', 'This timetable is full.');
        return;
      }
      setDraft([...draft, { ...l, weekday: day, _k: ++tmpKey }]);
    } else {
      setDraft(draft.map((x) => (x._k === editing ? { ...x, ...l } : x)));
    }
    setEditing(null);
  }

  function overlaps() {
    for (let wd = 1; wd <= 6; wd++) {
      const list = draft.filter((x) => x.weekday === wd).sort((a, b) => minutesOf(a.start) - minutesOf(b.start));
      for (let i = 1; i < list.length; i++) if (minutesOf(list[i].start) < minutesOf(list[i - 1].end)) return WEEKDAY_SHORT[wd];
    }
    return null;
  }

  async function saveAs(opts) {
    setSaving(true);
    try {
      await store.saveTimetable({ draft, ...opts }, state);
      if (first) router.replace('/');
      else close();
    } finally {
      setSaving(false);
    }
  }

  async function fromPhoto(source) {
    const src = await pickSource(source);
    if (!src) {
      setPhoto(null);
      return;
    }
    if (src.error) {
      setPhoto(null);
      Alert.alert('Timetable', src.error);
      return;
    }
    setPhoto({ step: 'reading', progress: { step: 'read', days: {} } });
    const res = await readTimetable(src, (progress) => setPhoto({ step: 'reading', progress }));
    if (!res.ok) {
      setPhoto(null);
      Alert.alert('Could not read the timetable', res.error);
      return;
    }
    const batches = batchesIn(res.lectures);
    if (batches.length) setPhoto({ step: 'batch', res, batches });
    else afterBatch(res, null);
  }

  // Keeps only the chosen batch, then asks the remaining questions (if any), one at a time.
  function afterBatch(res, batch) {
    const lectures = forBatch(res.lectures, batch);
    const doubts = doubtsForBatch(res.doubts, batch);
    if (doubts.length) setPhoto({ step: 'doubts', res, lectures, doubts, i: 0 });
    else showPlan(res, lectures);
  }

  function answer(choice) {
    const { res, doubts, i } = photo;
    const lectures = choice === undefined ? photo.lectures : applyAnswer(photo.lectures, doubts[i], choice);
    if (i + 1 < doubts.length) setPhoto({ ...photo, lectures, i: i + 1 });
    else showPlan(res, lectures);
  }

  function showPlan(res, lectures) {
    setPhoto({ step: 'result', res, lectures, plan: planDraft(lectures, state.subjects) });
  }

  async function usePhoto() {
    const { plan } = photo;
    const ids = [];
    for (const n of plan.newSubjects) ids.push((await store.addSubject(n.name, n.faculty)).id);
    const slots = plan.slots.map((x) => ({
      weekday: x.weekday,
      start: x.start,
      end: x.end,
      hours: x.hours,
      subjectId: x.subjectId || ids[x.newIndex],
      _k: ++tmpKey,
    }));
    setDraft(slots);
    setDay(slots[0]?.weekday || 1);
    setPhoto(null);
  }

  function trySave() {
    if (draft.length === 0) {
      Alert.alert('Empty timetable', 'Add at least one lecture.');
      return;
    }
    const clash = overlaps();
    const go = () => {
      if (first || !base) saveAs({ kind: 'permanent', from: state.settings.semStart });
      else setSaving('ask');
    };
    if (clash) {
      Alert.alert('Lectures overlap', `Two lectures on ${clash} overlap in time. Save anyway?`, [
        { text: 'Go back', style: 'cancel' },
        { text: 'Save anyway', onPress: go },
      ]);
    } else go();
  }

  return (
    <Screen
      footer={
        <View style={{ gap: 6 }}>
          <Button title={first ? 'Save and start' : 'Save timetable'} onPress={trySave} disabled={saving === true} />
          <Text style={[s.sub, { textAlign: 'center', fontSize: 12 }]}>Saved on this phone</Text>
        </View>
      }
    >
      <View style={[s.row, { gap: 6 }]}>
        {!first ? (
          <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Back" style={{ width: 44, height: 44, marginLeft: -12, alignItems: 'center', justifyContent: 'center' }}>
            <Feather name="chevron-left" size={24} color={C.ink} />
          </Pressable>
        ) : null}
        <View style={{ flex: 1 }}>
          <Text style={s.h1}>{first ? 'Add your timetable' : 'Edit timetable'}</Text>
          <Text style={s.sub}>{draft.length} {draft.length === 1 ? 'lecture' : 'lectures'} a week. Pick a day, then add its lectures.</Text>
        </View>
      </View>

      {photoReaderReady() ? (
        <Pressable
          onPress={() => setPhoto('choose')}
          accessibilityRole="button"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.green, backgroundColor: '#F1F7F3' }}
        >
          <Feather name="camera" size={20} color={C.green} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: F.semibold, fontSize: 15, color: C.ink }}>Fill from timetable PDF or photo</Text>
            <Text style={[s.sub, { fontSize: 12 }]}>AI reads it and checks every day</Text>
          </View>
          <Feather name="chevron-right" size={18} color={C.faint} />
        </Pressable>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 6 }}>
        {[1, 2, 3, 4, 5, 6].map((wd) => {
          const on = wd === day;
          const n = draft.filter((x) => x.weekday === wd).length;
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
      {day === 6 ? <Text style={[s.sub, { fontSize: 12 }]}>Only add Saturday lectures if every Saturday is a college day. For an odd working Saturday, use the Calendar instead.</Text> : null}

      <View style={[s.card, { overflow: 'hidden' }]}>
        {daySlots.map((x, i) => (
          <Pressable
            key={x._k}
            onPress={() => setEditing(x._k)}
            accessibilityRole="button"
            accessibilityLabel={`Edit ${name(x.subjectId)} at ${x.start}`}
            style={[s.row, { gap: 12, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: '#EEEAE2' }]}
          >
            <View style={{ width: 48 }}>
              <Text style={{ fontFamily: F.semibold, fontSize: 12, color: C.ink }}>{x.start}</Text>
              <Text style={{ fontFamily: F.regular, fontSize: 12, color: C.muted }}>{x.end}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: F.semibold, fontSize: 14, color: C.ink }}>{name(x.subjectId)}</Text>
              <Text style={[s.sub, { fontSize: 12 }]}>Counts {x.hours} hr{x.hours === 1 ? '' : 's'}</Text>
            </View>
            <Feather name="edit-2" size={16} color={C.faint} />
          </Pressable>
        ))}
        <Pressable onPress={() => setEditing('new')} accessibilityRole="button" style={{ height: 50, alignItems: 'center', justifyContent: 'center', borderTopWidth: daySlots.length ? 1 : 0, borderTopColor: '#EEEAE2', backgroundColor: '#FBFAF7' }}>
          <Text style={{ fontFamily: F.semibold, fontSize: 14, color: C.ink }}>+ Add lecture on {WEEKDAY_SHORT[day]}</Text>
        </Pressable>
      </View>

      {editing ? (
        <Sheet visible onClose={() => setEditing(null)} title={editing === 'new' ? `New lecture · ${WEEKDAY_SHORT[day]}` : 'Edit lecture'}>
          <LectureForm
            initial={editingSlot}
            onCancel={() => setEditing(null)}
            onDelete={editingSlot ? () => { setDraft(draft.filter((x) => x._k !== editing)); setEditing(null); } : null}
            onSave={onSaveLecture}
          />
        </Sheet>
      ) : null}

      {photo === 'choose' ? (
        <Sheet visible onClose={() => setPhoto(null)} title="Timetable photo or PDF" subtitle="The PDF from your college is best. For a photo or screenshot, crop it to just the table.">
          <Button title="Choose the timetable PDF" onPress={() => fromPhoto('pdf')} />
          <Button title="Choose a photo or screenshot" kind="soft" onPress={() => fromPhoto('gallery')} />
          <Button title="Take a photo" kind="soft" onPress={() => fromPhoto('camera')} />
          <Text style={[s.sub, { fontSize: 12 }]}>{"It is sent online to Google's AI to be read. Nothing else leaves your phone."}</Text>
        </Sheet>
      ) : null}

      {photo && photo.step === 'reading' ? <ReadingSheet progress={photo.progress} /> : null}

      {photo && photo.step === 'batch' ? (
        <Sheet visible onClose={() => setPhoto(null)} title="Which batch are you in?" subtitle={`Some labs or periods are batch-wise (${photo.batches.join(', ')}). Only your batch's periods will be added.`}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {photo.batches.map((b) => (
              <Button key={b} title={b} kind="soft" style={{ minWidth: 72 }} onPress={() => afterBatch(photo.res, b)} />
            ))}
          </View>
          <Button title="Keep every batch" kind="soft" onPress={() => afterBatch(photo.res, null)} />
        </Sheet>
      ) : null}

      {photo && photo.step === 'doubts' ? (
        <DoubtSheet doubt={photo.doubts[photo.i]} n={photo.i + 1} total={photo.doubts.length} onAnswer={answer} onCancel={() => setPhoto(null)} />
      ) : null}

      {photo && photo.step === 'result' ? (
        <PhotoResult
          lectures={photo.lectures}
          plan={photo.plan}
          missing={photo.res.missing}
          unchecked={photo.res.unchecked}
          hadLectures={draft.length > 0}
          onCancel={() => setPhoto(null)}
          onUse={usePhoto}
        />
      ) : null}

      {saving === 'ask' ? <WhenSheet onClose={() => setSaving(false)} onSave={saveAs} semStart={state.settings.semStart} today={today} /> : null}
    </Screen>
  );
}

function WhenSheet({ onClose, onSave, semStart, today }) {
  const [kind, setKind] = useState('permanent');
  const [from, setFrom] = useState(maxDate(today, semStart));
  const [to, setTo] = useState(maxDate(today, semStart));
  const option = (k, title, text) => {
    const on = kind === k;
    return (
      <Pressable
        onPress={() => setKind(k)}
        accessibilityRole="radio"
        accessibilityState={{ checked: on }}
        style={{ padding: 14, borderRadius: 16, gap: 3, borderWidth: on ? 2 : 1, borderColor: on ? C.green : C.line, backgroundColor: on ? '#F1F7F3' : C.card }}
      >
        <Text style={{ fontFamily: F.semibold, fontSize: 15, color: C.ink }}>{title}</Text>
        <Text style={[s.sub, { fontSize: 13 }]}>{text}</Text>
      </Pressable>
    );
  };
  return (
    <Sheet visible onClose={onClose} title="When does this start?" subtitle="Days before this keep the old timetable, so your old attendance stays correct.">
      {option('permanent', 'Permanent change', 'The college changed the timetable')}
      {option('temporary', 'Temporary', 'Only between two dates, then back to normal')}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Field style={{ flex: 1 }} label="From" value={shortDate(from)} onPress={() => pickDate(from, (d) => { setFrom(d); if (d > to) setTo(d); }, { min: semStart })} />
        {kind === 'temporary' ? <Field style={{ flex: 1 }} label="Until" value={shortDate(to)} onPress={() => pickDate(to, setTo, { min: from })} /> : null}
      </View>
      <Text style={[s.sub, { fontSize: 12 }]}>
        {kind === 'permanent' ? `Applies from ${niceDate(from, true)} onwards.` : `Applies ${niceDate(from)} – ${niceDate(to)}.`}
      </Text>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
        <Button title="Cancel" kind="soft" style={{ flex: 1 }} onPress={onClose} />
        <Button title="Save" style={{ flex: 2 }} onPress={() => onSave({ kind, from, to: kind === 'temporary' ? to : null })} />
      </View>
    </Sheet>
  );
}

function PhotoResult({ lectures, plan, missing = [], unchecked = [], hadLectures, onCancel, onUse }) {
  const [busy, setBusy] = useState(false);
  const days = [1, 2, 3, 4, 5, 6].map((d) => ({ d, n: lectures.filter((l) => l.day === d).length })).filter((x) => x.n);
  const subjects = new Set(lectures.map((l) => subjectKey(l.subject, l.faculty || ''))).size;
  return (
    <Sheet visible onClose={onCancel} title={`Found ${lectures.length} ${lectures.length === 1 ? 'lecture' : 'lectures'}`} subtitle={`${subjects} ${subjects === 1 ? 'subject' : 'subjects'} · ${days.map((x) => `${WEEKDAY_SHORT[x.d]} ${x.n}`).join(' · ')}`}>
      {plan.newSubjects.length ? (
        <Text style={[s.sub, { fontSize: 13 }]}>New subjects: {plan.newSubjects.map(subjectLabel).join(', ')}</Text>
      ) : null}
      {missing.length ? (
        <Text style={{ fontFamily: F.medium, fontSize: 13, color: C.orangeText }}>
          On the subject list but not found in the week: {missing.join(', ')}. Add them by hand if they have lectures.
        </Text>
      ) : null}
      {unchecked.length ? (
        <Text style={[s.sub, { fontSize: 13 }]}>Could not double-check {unchecked.map((d) => WEEKDAY_SHORT[d]).join(', ')} (the AI was busy). Look at {unchecked.length === 1 ? 'that day' : 'those days'} closely.</Text>
      ) : null}
      <View style={{ padding: 12, borderRadius: 12, backgroundColor: C.orangeSoft }}>
        <Text style={{ fontFamily: F.regular, fontSize: 13, color: C.orangeText }}>
          {hadLectures ? 'This replaces the lectures in this editor. ' : ''}Every day was read and then checked again. Still, have a quick look at each day before you save.
        </Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
        <Button title="Cancel" kind="soft" style={{ flex: 1 }} onPress={onCancel} />
        <Button
          title="Use these"
          style={{ flex: 2 }}
          disabled={busy}
          onPress={async () => {
            setBusy(true);
            try {
              await onUse();
            } finally {
              setBusy(false);
            }
          }}
        />
      </View>
    </Sheet>
  );
}

const lectureLabel = (l) => (l ? `${l.subject}${l.faculty ? ` · ${l.faculty}` : ''}` : 'No class');

function ReadingSheet({ progress }) {
  const days = Object.entries(progress.days || {});
  const row = (label, status) => (
    <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 28 }}>
      {status === 'busy' ? <ActivityIndicator color={C.green} size="small" /> : null}
      {status === 'done' ? <Feather name="check-circle" size={18} color={C.green} /> : null}
      {status === 'waiting' ? <Feather name="circle" size={18} color={C.faint} /> : null}
      {status === 'skipped' ? <Feather name="alert-circle" size={18} color={C.orangeText} /> : null}
      <Text style={{ fontFamily: F.medium, fontSize: 14, color: status === 'waiting' ? C.muted : C.ink }}>{label}</Text>
    </View>
  );
  return (
    <Sheet visible onClose={() => {}} title="Reading your timetable…" subtitle="First the AI reads it, then it checks every day again, cell by cell. This takes 1–2 minutes. Keep the app open.">
      <View style={{ gap: 6, marginVertical: 6 }}>
        {row('Reading the whole timetable', progress.step === 'read' ? 'busy' : 'done')}
        {days.map(([d, st]) =>
          row(
            `Checking ${WEEKDAY_SHORT[d]}${st === 'skipped' ? ' (could not check)' : ''}`,
            st === 'checking' ? 'busy' : st === 'done' ? 'done' : st === 'skipped' ? 'skipped' : 'waiting',
          ),
        )}
      </View>
    </Sheet>
  );
}

function DoubtSheet({ doubt, n, total, onAnswer, onCancel }) {
  return (
    <Sheet
      visible
      onClose={onCancel}
      title={`${WEEKDAY_SHORT[doubt.day]} ${doubt.start}–${doubt.end}`}
      subtitle={`${total > 1 ? `Question ${n} of ${total}. ` : ''}${doubt.note || 'The AI was not sure about this period. Which is right?'}`}
    >
      {doubt.options.map((o, k) => (
        <Pressable
          key={k}
          onPress={() => onAnswer(o)}
          accessibilityRole="button"
          style={{ padding: 14, borderRadius: 14, borderWidth: 1, borderColor: C.line, backgroundColor: C.card, gap: 2 }}
        >
          <Text style={{ fontFamily: F.semibold, fontSize: 15, color: C.ink }}>{lectureLabel(o)}</Text>
          {o ? <Text style={[s.sub, { fontSize: 12 }]}>{`${o.start}–${o.end}${o.kind === 'lab' ? ' · lab' : ''}`}</Text> : null}
        </Pressable>
      ))}
      <Button title="Not sure, keep as read" kind="soft" onPress={() => onAnswer(undefined)} />
    </Sheet>
  );
}
