// Phone features: daily reminder notifications.

import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

const CHANNEL = 'reminders';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

/** Turns on the daily reminder at 'HH:MM'. Returns false if the user refused permission. */
export async function scheduleDailyReminder(time) {
  const perm = await Notifications.requestPermissionsAsync();
  if (!perm.granted) return false;
  let channelId;
  if (Platform.OS === 'android') {
    try {
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: 'Daily reminder',
        // eslint-disable-next-line import/namespace -- exported via `export *` from a compiled enum; lint can't see it
        importance: Notifications.AndroidImportance.DEFAULT,
      });
      channelId = CHANNEL;
    } catch {
      // Some phones refuse a custom channel; the default channel still works.
      channelId = undefined;
    }
  }
  await Notifications.cancelAllScheduledNotificationsAsync();
  const [hour, minute] = time.split(':').map(Number);
  const trigger = { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute };
  if (channelId) trigger.channelId = channelId;
  await Notifications.scheduleNotificationAsync({
    content: { title: 'Mark today\'s lectures', body: 'Takes 10 seconds. Keeps your % correct.' },
    trigger,
  });
  return true;
}

export async function cancelReminders() {
  await Notifications.cancelAllScheduledNotificationsAsync();
}
