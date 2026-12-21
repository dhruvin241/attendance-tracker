import { DayView } from '../../components/DayView';
import { useStore } from '../../store';

export default function Today() {
  const { today } = useStore();
  return <DayView date={today} isToday />;
}
