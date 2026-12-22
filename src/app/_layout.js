// The app's outer shell: loads fonts, opens the database, provides the store.

import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useFonts, Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from '@expo-google-fonts/inter';
import { BricolageGrotesque_600SemiBold } from '@expo-google-fonts/bricolage-grotesque';
import { DB_NAME, migrate } from '../db/db';
import { StoreProvider, useStore } from '../store';
import { C } from '../ui';

// Keep the start screen (logo on paper) up until the app is ready, so there is no blank flash.
SplashScreen.preventAutoHideAsync().catch(() => {});
// Never keep it up forever, even if something goes wrong while starting.
setTimeout(() => SplashScreen.hide(), 6000);

function Loading() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.paper }}>
      <ActivityIndicator color={C.green} />
    </View>
  );
}

function Gate() {
  const { state } = useStore();
  useEffect(() => {
    if (state) SplashScreen.hide();
  }, [state]);
  if (!state) return <Loading />;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.paper } }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="setup" />
      <Stack.Screen name="day/[date]" />
      <Stack.Screen name="timetable-edit" />
      <Stack.Screen name="subjects" />
      <Stack.Screen name="settings" />
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({ ...Feather.font, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, BricolageGrotesque_600SemiBold });
  if (!fontsLoaded && !fontError) return <Loading />;
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <SQLiteProvider databaseName={DB_NAME} onInit={migrate}>
        <StoreProvider>
          <Gate />
        </StoreProvider>
      </SQLiteProvider>
    </SafeAreaProvider>
  );
}
