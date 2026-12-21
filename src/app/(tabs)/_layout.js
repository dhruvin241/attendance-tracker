// The bottom tab bar: Home, Today, Calendar, Reports, Timetable.

import { Redirect, Tabs } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../../store';
import { C, F } from '../../ui';

function Icon({ name, color, focused }) {
  return (
    <View style={{ width: 56, height: 28, alignItems: 'center', justifyContent: 'center', borderRadius: 99, backgroundColor: focused ? C.soft : 'transparent' }}>
      <Feather name={name} size={21} color={color} />
    </View>
  );
}

export default function TabsLayout() {
  const { state } = useStore();
  const insets = useSafeAreaInsets();
  if (!state.settings.setupDone) return <Redirect href="/setup" />;
  const tab = (name, title, icon) => (
    <Tabs.Screen
      name={name}
      options={{ title, tabBarIcon: ({ color, focused }) => <Icon name={icon} color={color} focused={focused} /> }}
    />
  );
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: C.ink,
        tabBarInactiveTintColor: C.faint,
        tabBarStyle: { backgroundColor: '#FFFFFF', borderTopColor: C.line, height: 66 + insets.bottom, paddingTop: 8, paddingBottom: insets.bottom + 6 },
        tabBarLabelStyle: { fontFamily: F.semibold, fontSize: 11 },
        tabBarIconStyle: { width: 56, height: 28 },
      }}
    >
      {tab('index', 'Home', 'home')}
      {tab('today', 'Today', 'check-square')}
      {tab('calendar', 'Calendar', 'calendar')}
      {tab('reports', 'Reports', 'bar-chart-2')}
      {tab('timetable', 'Timetable', 'grid')}
    </Tabs>
  );
}
