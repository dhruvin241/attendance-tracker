// Any single day, opened from the Calendar or a "not marked" banner.
// The date comes from the link, so it is checked before use: links can be
// opened from outside the app too (deep links), and a bad value must never
// reach the logic.

import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { DayView } from '../../components/DayView';
import { useStore } from '../../store';
import { isValidDate } from '../../lib/dates';

export default function Day() {
  const { date } = useLocalSearchParams();
  const { today } = useStore();
  const d = Array.isArray(date) ? date[0] : date;
  if (!isValidDate(d)) return <Redirect href="/calendar" />;
  return <DayView date={d} isToday={d === today} onBack={() => (router.canGoBack() ? router.back() : router.replace('/calendar'))} />;
}
