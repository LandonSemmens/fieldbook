import Foundation

/// The next stop, as the widgets and the live card show it.
struct NextStop: Codable, Hashable {
    var name: String
    var street: String
    var startsAt: Date
    var leaveAt: Date
    var driveMin: Int
    var stopsAfter: Int
}

/// Everything the widgets know: one small JSON file, written by the app, read by the widgets.
struct LiveSnapshot: Codable {
    /// "light", "dark" or "system" (match the phone).
    var theme = "light"
    var hideNames = true
    var next: NextStop?

    private static var file: URL? { AppGroup.folder?.appending(path: "live.json") }

    static func read() -> LiveSnapshot {
        guard let url = file,
              let data = try? Data(contentsOf: url),
              let saved = try? JSONDecoder().decode(LiveSnapshot.self, from: data) else { return LiveSnapshot() }
        return saved
    }

    /// Does nothing when there is no shared folder; the plugin reports that separately.
    func write() throws {
        guard let url = Self.file else { return }
        try JSONEncoder().encode(self).write(to: url, options: .atomic)
    }
}
