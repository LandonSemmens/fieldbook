import SwiftUI
import WidgetKit

// Six for the Lock Screen. iPhone draws these in one color of its own, so weight does the work.

/// Before sign-in and once it is out of date, a round one shows a dash instead of a wrong 0.
private struct RoundCount: View {
    let count: Int?
    let word: String
    let spoken: String

    var body: some View {
        ZStack {
            AccessoryWidgetBackground()
            VStack(spacing: -1) {
                Text(count.map { "\($0)" } ?? "–")
                    .font(.system(.title2, design: .monospaced, weight: .semibold))
                    .widgetAccentable()
                Text(word)
                    .font(.caption2)
            }
            .lineLimit(1)
            .minimumScaleFactor(0.6)
            .padding(4)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(count.map { "\($0) \(spoken)" } ?? "Open Fieldbook to update")
        .containerBackground(.clear, for: .widget)
    }
}

/// Up to three lines, the first one bold.
private struct LockLines: View {
    let first: String
    let second: String
    var third: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(first)
                .font(.headline)
                .widgetAccentable()
            Text(second)
            if let third {
                Text(third)
            }
        }
        .lineLimit(1)
        .minimumScaleFactor(0.8)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
        .containerBackground(.clear, for: .widget)
    }

    static func nothingYet(_ entry: FieldbookEntry) -> LockLines {
        LockLines(first: "Fieldbook", second: entry.file.snapshot == nil ? "Open it to sign in" : "Open it to update")
    }
}

struct LockStopsWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FieldbookLockStops", provider: FieldbookProvider()) { entry in
            RoundCount(count: entry.snapshot?.left(at: entry.date).count, word: "stops", spoken: "stops left today")
                .widgetURL(Open.url("field"))
        }
        .configurationDisplayName("Stops left")
        .description("How many are left today.")
        .supportedFamilies([.accessoryCircular])
    }
}

struct LockCallbacksWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FieldbookLockCallbacks", provider: FieldbookProvider()) { entry in
            RoundCount(count: entry.snapshot?.day(at: entry.date)?.callbacks.count, word: "calls", spoken: "callbacks due today")
                .widgetURL(Open.url("calls"))
        }
        .configurationDisplayName("Callbacks")
        .description("How many to call back today.")
        .supportedFamilies([.accessoryCircular])
    }
}

struct LockNextStopWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FieldbookLockNextStop", provider: FieldbookProvider()) { LockNextStopView(entry: $0) }
            .configurationDisplayName("Next stop")
            .description("Who is next and when to leave.")
            .supportedFamilies([.accessoryRectangular])
    }
}

struct LockNextStopView: View {
    let entry: FieldbookEntry

    var body: some View {
        let next = entry.snapshot?.nextStop(at: entry.date)
        lines(next)
            .widgetURL(Open.stop(next?.stop.id))
    }

    private func lines(_ next: (stop: LiveSnapshot.Stop, day: LiveSnapshot.Day)?) -> LockLines {
        guard entry.snapshot != nil else { return .nothingYet(entry) }
        guard let next else { return LockLines(first: "Nothing booked", second: "for the next few days") }
        let first = "\(next.stop.time) \(next.stop.title)"
        let leave = next.stop.leaveWords(on: next.day, at: entry.date) ?? "Today"
        // With names hidden there is no street, so the leave-by line moves up.
        return next.stop.detail.isEmpty ? LockLines(first: first, second: leave) : LockLines(first: first, second: next.stop.detail, third: leave)
    }
}

struct LockVirtualWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FieldbookLockVirtual", provider: FieldbookProvider()) { LockVirtualView(entry: $0) }
            .configurationDisplayName("Next virtual")
            .description("Your next virtual call.")
            .supportedFamilies([.accessoryRectangular])
    }
}

struct LockVirtualView: View {
    let entry: FieldbookEntry

    var body: some View {
        let next = entry.snapshot?.nextVirtual(at: entry.date)
        lines(next)
            .widgetURL(next?.canCall == false ? Open.stop(next?.id) : Open.call(next?.id))
    }

    private func lines(_ next: LiveSnapshot.Virtual?) -> LockLines {
        guard entry.snapshot != nil else { return .nothingYet(entry) }
        guard let next else { return LockLines(first: "No virtuals", second: "None booked") }
        let when = next.startsAt <= entry.date ? "Started" : next.startsAt.dayWord(from: entry.date).sentenceStart
        return LockLines(first: "\(next.startsAt.clock) \(next.name.isEmpty ? "Virtual" : next.name)", second: "\(when), \(next.minutes) min")
    }
}

struct LockKnockingWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FieldbookLockKnocking", provider: FieldbookProvider()) { LockKnockingView(entry: $0) }
            .configurationDisplayName("Knocking")
            .description("Doors, talked and booked today.")
            .supportedFamilies([.accessoryRectangular])
    }
}

struct LockKnockingView: View {
    let entry: FieldbookEntry

    var body: some View {
        lines
            .widgetURL(Open.url("knock"))
    }

    private var lines: LockLines {
        guard let snapshot = entry.snapshot else { return .nothingYet(entry) }
        let doors = "\(snapshot.today.doors) \(snapshot.today.doors == 1 ? "door" : "doors")"
        let isToday = snapshot.age(at: entry.date) == .current
        return LockLines(first: isToday ? doors : "\(doors), \(snapshot.savedAt.weekday)", second: "\(snapshot.today.doorsTalked) talked, \(snapshot.today.doorsBooked) booked")
    }
}

struct LockLineWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FieldbookLockLine", provider: FieldbookProvider()) { entry in
            Text(line(entry))
                .widgetURL(Open.stop(entry.snapshot?.nextStop(at: entry.date)?.stop.id))
                .containerBackground(.clear, for: .widget)
        }
        .configurationDisplayName("One line")
        .description("When to leave, over the clock.")
        .supportedFamilies([.accessoryInline])
    }

    /// iPhone cuts this one short on small screens, so the time comes first.
    private func line(_ entry: FieldbookEntry) -> String {
        guard let snapshot = entry.snapshot else { return "Open Fieldbook" }
        guard let next = snapshot.nextStop(at: entry.date) else { return "Nothing booked" }
        let who = next.stop.name.isEmpty ? next.stop.kindWord : next.stop.name.firstWord
        guard next.day.start <= entry.date else { return "\(next.day.start.dayWord(from: entry.date).sentenceStart) \(next.stop.time), \(who)" }
        guard let leave = next.stop.leaveWords(on: next.day, at: entry.date) else { return "\(next.stop.time), \(who)" }
        return "\(leave), \(who)"
    }
}

private extension LiveSnapshot.Stop {
    /// "Leave 3:40", "Leave now", or the day when it isn't today. Nil when nothing says how far it is.
    func leaveWords(on day: LiveSnapshot.Day, at now: Date) -> String? {
        if day.start > now { return day.start.dayWord(from: now).sentenceStart }
        guard let leaveAt else { return nil }
        return leaveAt <= now ? "Leave now" : "Leave \(leaveAt.clock)"
    }
}
