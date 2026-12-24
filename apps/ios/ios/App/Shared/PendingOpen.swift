import Foundation

/// What a button asked for, kept until the page is ready to do it: the app may still be
/// starting, or waiting at the PIN. A file, because iPhone may run the button outside the app.
enum PendingOpen {
    static let left = Notification.Name("fieldbook.pendingOpen")

    private struct Note: Codable {
        var action: String
        var at: Date
    }

    private static var url: URL { (AppGroup.folder ?? URL.temporaryDirectory).appending(path: "open.json") }

    static func leave(_ action: String) {
        try? JSONEncoder().encode(Note(action: action, at: .now)).write(to: url, options: .atomic)
        NotificationCenter.default.post(name: left, object: nil)
    }

    /// Once. A note older than two minutes belongs to a tap he has forgotten about.
    static func take() -> String? {
        guard let data = try? Data(contentsOf: url) else { return nil }
        try? FileManager.default.removeItem(at: url)
        guard let note = try? JSONDecoder().decode(Note.self, from: data), abs(note.at.timeIntervalSinceNow) < 120 else { return nil }
        return note.action
    }
}
