import Foundation
import WidgetKit

struct FieldbookEntry: TimelineEntry {
    let date: Date
    let file: WidgetFile

    /// Nil when nobody has signed in yet, or when the days it knows have run out.
    var snapshot: LiveSnapshot? {
        guard let snapshot = file.snapshot, snapshot.age(at: date) != .out else { return nil }
        return snapshot
    }
}

/// One for every widget. The app asks for a redraw on any change; between those, each moment
/// that changes something by itself is drawn ahead of time, up to three days out.
struct FieldbookProvider: TimelineProvider {
    /// iPhone keeps every one of these drawn, so there is a limit to how many are worth it.
    private static let most = 48

    func placeholder(in context: Context) -> FieldbookEntry {
        FieldbookEntry(date: .now, file: .sample(at: .now))
    }

    func getSnapshot(in context: Context, completion: @escaping (FieldbookEntry) -> Void) {
        let file = WidgetFile.read()
        // The picture in the widget gallery, before anyone has signed in.
        completion(FieldbookEntry(date: .now, file: context.isPreview && file.snapshot == nil ? .sample(at: .now) : file))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<FieldbookEntry>) -> Void) {
        let now = Date.now
        let file = WidgetFile.read()
        var moments = Set(file.snapshot?.changes(after: now) ?? [])
        for day in file.snapshot?.days ?? [] {
            // From an hour before he leaves, the time to leave counts down.
            moments.formUnion(day.stops.compactMap { $0.leaveAt?.addingTimeInterval(-LeaveLine.countdown) })
        }
        // SideStore days run past the days in the snapshot.
        let today = Calendar.current.startOfDay(for: now)
        moments.formUnion((1...8).compactMap { Calendar.current.date(byAdding: .day, value: $0, to: today) })
        let later = Array(moments.filter { $0 > now }.sorted().prefix(Self.most))
        completion(Timeline(entries: ([now] + later).map { FieldbookEntry(date: $0, file: file) }, policy: .atEnd))
    }
}
