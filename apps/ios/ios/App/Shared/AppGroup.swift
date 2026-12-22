import Foundation

/// The folder the app shares with its widgets. SideStore renames things when it
/// signs: the app becomes "com.fieldbook.app.<TEAM>" and the group
/// "group.com.fieldbook.app.<TEAM>", so the name is worked out while running.
enum AppGroup {
    /// Bundle id of the main app, even when called from the widgets.
    private static var appBundleID: String {
        var id = Bundle.main.bundleIdentifier ?? "com.fieldbook.app"
        if id.hasSuffix(".widgets") {
            id = String(id.dropLast(".widgets".count))
        } else if let r = id.range(of: ".widgets.") {
            // com.fieldbook.app.widgets.TEAM -> com.fieldbook.app.TEAM
            id = id.replacingCharacters(in: r, with: ".")
        }
        return id
    }

    /// Nil when the install has no shared folder. The widgets then have nothing to show.
    static var folder: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group." + appBundleID)
    }
}
