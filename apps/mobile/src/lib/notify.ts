import * as Notifications from 'expo-notifications'

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
})

let asked = false

export async function ensureNotificationPermission() {
  if (asked) return
  asked = true
  try {
    await Notifications.requestPermissionsAsync()
  } catch {
    // notifications are a nice-to-have
  }
}

export async function notify(title: string, body: string) {
  try {
    await Notifications.scheduleNotificationAsync({ content: { title, body }, trigger: null })
  } catch {
    // ignore
  }
}
