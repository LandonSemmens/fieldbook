import Foundation

/// The folder the app shares with its widgets and its caller names. SideStore renames things when it
/// signs: the app becomes "com.fieldbook.app.<TEAM>" and the group
/// "group.com.fieldbook.app.<TEAM>", so the name is worked out while running.
enum AppGroup {
    /// What each part inside the app adds to the app's own bundle id.
    private static let parts = [".widgets", ".callers"]

    /// Bundle id of the main app, even when called from one of its parts.
    private static var appBundleID: String {
        let id = Bundle.main.bundleIdentifier ?? "com.fieldbook.app"
        for part in parts {
            if id.hasSuffix(part) {
                return String(id.dropLast(part.count))
            }
            if let r = id.range(of: part + ".") {
                // com.fieldbook.app.widgets.TEAM -> com.fieldbook.app.TEAM
                return id.replacingCharacters(in: r, with: ".")
            }
        }
        return id
    }

    /// Nil when the install has no shared folder. The widgets then have nothing to show.
    static var folder: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group." + appBundleID)
    }
}
