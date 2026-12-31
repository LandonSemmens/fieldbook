/**
 * Virtual-call reminders on the device. The rules (which reminders, what to
 * change on the device) are in @fieldbook/core/reminders and are tested there.
 * This file is the thin part that runs them: a hook for the screens, and the
 * PC's stand-in device (timers and a Windows notification while the app is
 * open). The iPhone's real device is apps/ios/src/reminders.ts.
 */
import { briefingPlan } from '@fieldbook/core/briefing';
import { type ReminderDevice, reminderPlan, syncReminders } from '@fieldbook/core/reminders';
import { textsPlan } from '@fieldbook/core/texts';
import { reminderOptions, settingsOf } from '@fieldbook/core/settings';
import { useEffect, useMemo } from 'react';
import type { AppData } from '../data';
import { useLock } from '../lock';
import { useTextRows } from '../texts/marks';

/**
 * Timers and Notification, for a browser or the Windows app. They only fire while
 * Fieldbook is open, which is why the iPhone must use its own device.
 */
export function webReminderDevice(): ReminderDevice {
  const timers = new Map<number, ReturnType<typeof setTimeout>>();
  const fire = (title: string, body: string) => {
    try {
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') new Notification(title, { body });
    } catch {
      /* A browser that refuses notifications just skips the pop-up. */
    }
  };
  return {
    pending: async () => [...timers.keys()],
    schedule: async (items) => {
      for (const i of items) {
        const wait = i.at.getTime() - Date.now();
        // setTimeout cannot wait longer than about 24 days.
        if (wait <= 0 || wait > 2_000_000_000) continue;
        timers.set(i.id, setTimeout(() => (timers.delete(i.id), fire(i.title, i.body)), wait));
      }
    },
    cancel: async (ids) => {
      for (const id of ids) {
        clearTimeout(timers.get(id));
        timers.delete(id);
      }
    },
  };
}

let shared: ReminderDevice | null = null;
const sharedWeb = () => (shared ??= webReminderDevice());

/** Asks once for permission to show notifications (called when he books a virtual, which is a tap). */
export function askForNotifications() {
  try {
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') void Notification.requestPermission();
  } catch {
    /* Not available here. */
  }
}

/** Keeps the device's waiting reminders in step with the booked virtuals. Runs on open and after every change. */
export function useVirtualReminders(data: AppData, now: Date, device: ReminderDevice | undefined) {
  const dev = device ?? sharedWeb();
  const leadsById = useMemo(() => new Map(data.leads.map((l) => [l.id, l])), [data.leads]);
  const settings = settingsOf(data.settings);
  const hideNames = useLock().lock !== null;
  const texts = useTextRows(data);
  const plan = useMemo(
    () => [
      ...reminderPlan(data.appointments, leadsById, now, undefined, { ...reminderOptions(settings, data.callbacks), hideNames }),
      // Counts only, so it is the same with a PIN on.
      ...briefingPlan(data.appointments, data.callbacks, data.leads, now, { on: settings.reminders.briefing, at: settings.reminders.briefingAt, checkinDays: settings.reminders.checkinDays }),
      ...textsPlan(texts, settings.confirm, now),
    ],
    [data.appointments, data.callbacks, data.leads, leadsById, now, settings, hideNames, texts],
  );
  // Only the keys matter: the clock ticking does not change what should be waiting.
  const keys = plan.map((p) => p.key).join('|');
  useEffect(() => {
    void syncReminders(dev, plan).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys, dev]);
}
