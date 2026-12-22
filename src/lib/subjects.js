// Small helpers for subjects. A subject can have a faculty name, because one
// subject can be taught by two faculties and each one's attendance is counted
// separately (Adv. Java · Prof A and Adv. Java · Prof B are two rows).
// Labs taught by both faculties are kept as one subject with no faculty.

const norm = (t) => (t || '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** "Adv. Java · Prof A", or just "Adv. Java" when there is no faculty. */
export function subjectLabel(sub) {
  if (!sub) return 'Unknown subject';
  return sub.faculty ? `${sub.name} · ${sub.faculty}` : sub.name;
}

/** Same subject and same faculty, ignoring case, spaces and dots. */
export function subjectKey(name, faculty) {
  return `${norm(name) || name}|${norm(faculty)}`;
}

export function findSame(subjects, name, faculty, exceptId) {
  const k = subjectKey(name, faculty);
  return subjects.find((x) => x.id !== exceptId && subjectKey(x.name, x.faculty) === k) || null;
}

/** For the "Taught as" list: the other faculties of the same subject come first. */
export function swapOrder(subjects, originalId) {
  const orig = subjects.find((x) => x.id === originalId);
  const others = subjects.filter((x) => x.id !== originalId);
  if (!orig) return others;
  const same = others.filter((x) => norm(x.name) === norm(orig.name));
  return [...same, ...others.filter((x) => !same.includes(x))];
}
