import { LocalNotifications } from '@capacitor/local-notifications';
import type { ReminderDevice } from '@fieldbook/core/reminders';

/**
 * The iPhone's own reminder list, for virtual calls. All it does is translate:
 * which reminders to have is decided (and tested) in @fieldbook/core/reminders.
 * This file is NOT proven from the PC: it needs a real iPhone (see PLAN.md Phase 5).
 */
export const phoneReminders: ReminderDevice = {
  async pending() {
    const { notifications } = await LocalNotifications.getPending();
    return notifications.map((n) => n.id);
  },
  async schedule(items) {
    // Asks once, the first time there is something to remind him about.
    let perm = await LocalNotifications.checkPermissions();
    if (perm.display === 'prompt' || perm.display === 'prompt-with-rationale') perm = await LocalNotifications.requestPermissions();
    if (perm.display !== 'granted') return;
    await LocalNotifications.schedule({
      notifications: items.map((i) => ({
        id: i.id,
        title: i.title,
        body: i.body,
        schedule: { at: i.at, allowWhileIdle: true },
      })),
    });
  },
  async cancel(ids) {
    await LocalNotifications.cancel({ notifications: ids.map((id) => ({ id })) });
  },
};
