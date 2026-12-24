import SwiftUI
import WidgetKit

struct NextStopEntry: TimelineEntry {
    let date: Date
    let snapshot: LiveSnapshot

    /// A stop that has started is no longer "next".
    var next: NextStop? {
        guard let next = snapshot.next, next.startsAt > date else { return nil }
        return next
    }
}

struct NextStopProvider: TimelineProvider {
    func placeholder(in context: Context) -> NextStopEntry {
        NextStopEntry(date: .now, snapshot: LiveSnapshot())
    }

    func getSnapshot(in context: Context, completion: @escaping (NextStopEntry) -> Void) {
        completion(NextStopEntry(date: .now, snapshot: LiveSnapshot.read()))
    }

    /// Redraws when it's time to leave and when the stop starts. The app asks for a redraw on any change.
    func getTimeline(in context: Context, completion: @escaping (Timeline<NextStopEntry>) -> Void) {
        let now = Date.now
        let snapshot = LiveSnapshot.read()
        let later = [snapshot.next?.leaveAt, snapshot.next?.startsAt].compactMap { $0 }.filter { $0 > now }
        let entries = ([now] + later).map { NextStopEntry(date: $0, snapshot: snapshot) }
        completion(Timeline(entries: entries, policy: .never))
    }
}

struct NextStopWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FieldbookNextStop", provider: NextStopProvider()) { entry in
            NextStopView(entry: entry)
        }
        .configurationDisplayName("Next stop")
        .description("Where you go next and when to leave.")
        .supportedFamilies([.systemSmall])
    }
}

struct NextStopView: View {
    @Environment(\.colorScheme) private var phone
    let entry: NextStopEntry

    var body: some View {
        let colors = Palette.pick(entry.snapshot.theme, phone: phone)
        VStack(alignment: .leading, spacing: 0) {
            Label("Next stop", systemImage: "car")
                .font(.footnote.weight(.semibold))
                .foregroundStyle(colors.muted)
            if let next = entry.next {
                Text(next.startsAt, format: .dateTime.hour().minute())
                    .font(.system(size: 28, weight: .semibold, design: .monospaced))
                    .minimumScaleFactor(0.6)
                    .foregroundStyle(colors.ink)
                    .padding(.top, 6)
                Text(next.isPrivate ? "Locked" : next.name)
                    .font(.headline)
                    .foregroundStyle(colors.ink)
                    .privacySensitive(entry.snapshot.hideNames && !next.isPrivate)
                Text(next.isPrivate ? "Open Fieldbook for who" : next.street)
                    .font(.footnote)
                    .foregroundStyle(colors.muted)
                Spacer(minLength: 4)
                LeaveLine(leaveAt: next.leaveAt, isTime: next.leaveAt <= entry.date)
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(colors.blueDeep)
            } else {
                Spacer(minLength: 4)
                Text("Nothing next")
                    .font(.headline)
                    .foregroundStyle(colors.ink)
                Text("Open Fieldbook to see your day.")
                    .font(.footnote)
                    .foregroundStyle(colors.muted)
            }
        }
        .lineLimit(entry.next == nil ? 2 : 1)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .containerBackground(colors.paper, for: .widget)
    }
}

/// "Leave 3:40 PM", then "Leave now".
private struct LeaveLine: View {
    let leaveAt: Date
    let isTime: Bool

    var body: some View {
        if isTime {
            Text("Leave now")
        } else {
            Text("Leave \(leaveAt, format: .dateTime.hour().minute())")
        }
    }
}
