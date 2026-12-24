import Foundation

/// The one small JSON file in the shared folder: written by the app, read by the widgets.
struct WidgetFile: Codable {
    /// "light", "dark" or "system" (match the phone).
    var theme = "light"
    /// When this install stops opening, as far as the phone can tell.
    var signedUntil: Date?
    /// Nil until someone has signed in, and after they sign out.
    var snapshot: LiveSnapshot?

    init() {}

    /// Field by field: a snapshot this version can't read leaves the rest standing.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        theme = (try? c.decode(String.self, forKey: .theme)) ?? "light"
        signedUntil = try? c.decode(Date.self, forKey: .signedUntil)
        snapshot = try? c.decode(LiveSnapshot.self, forKey: .snapshot)
    }

    private static var url: URL? { AppGroup.folder?.appending(path: "widgets.json") }

    /// The page counts in milliseconds since 1970, so the file does too.
    static let decoder: JSONDecoder = {
        let d = JSONDecoder()
        d.dateDecodingStrategy = .millisecondsSince1970
        return d
    }()

    private static let encoder: JSONEncoder = {
        let e = JSONEncoder()
        e.dateEncodingStrategy = .millisecondsSince1970
        return e
    }()

    static func read() -> WidgetFile {
        guard let url, let data = try? Data(contentsOf: url) else { return WidgetFile() }
        return (try? decoder.decode(WidgetFile.self, from: data)) ?? WidgetFile()
    }

    /// Does nothing when there is no shared folder; the plugin reports that separately.
    func write() throws {
        guard let url = Self.url else { return }
        try Self.encoder.encode(self).write(to: url, options: .atomic)
        // The Phase 2b test stop. It held a name.
        if let old = AppGroup.folder?.appending(path: "live.json") {
            try? FileManager.default.removeItem(at: old)
        }
    }
}
