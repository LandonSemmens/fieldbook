import Foundation

/// When this install stops opening. SideStore signs Fieldbook for 7 days at a time and puts
/// a new permit on the phone when it refreshes, but the copy inside the app keeps the day it
/// was installed with, so a refresh he marks in the app counts as 7 more.
enum SideStore {
    private static let key = "fieldbook.refreshedAt"
    private static let life: TimeInterval = 7 * 24 * 60 * 60

    static func markRefreshed() {
        UserDefaults.standard.set(Date.now, forKey: key)
    }

    static var signedUntil: Date? {
        let marked = (UserDefaults.standard.object(forKey: key) as? Date)?.addingTimeInterval(life)
        return [installed, marked].compactMap { $0 }.max()
    }

    /// The permit is a signed file with a plain property list in the middle.
    private static let installed: Date? = {
        guard let url = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"),
              let data = try? Data(contentsOf: url),
              let from = data.range(of: Data("<?xml".utf8)),
              let to = data.range(of: Data("</plist>".utf8), in: from.lowerBound..<data.endIndex),
              let list = try? PropertyListSerialization.propertyList(from: data.subdata(in: from.lowerBound..<to.upperBound), format: nil) as? [String: Any] else { return nil }
        return list["ExpirationDate"] as? Date
    }()
}
