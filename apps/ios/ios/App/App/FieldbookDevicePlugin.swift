import Capacitor
import LocalAuthentication
import UIKit
import UniformTypeIdentifiers

/// The bridge behind apps/ios/src/device.ts: Face ID for the PIN screen, daily
/// copies of the agent's own data, and handing him a file. Nothing here goes
/// over the network.
@objc(FieldbookDevicePlugin)
public class FieldbookDevicePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "FieldbookDevicePlugin"
    public let jsName = "FieldbookDevice"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "biometrics", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "check", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "giveFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "backupWhere", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "backupChoose", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "backupList", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "backupSave", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "backupRead", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "backupDrop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "backupForget", returnType: CAPPluginReturnPromise)
    ]

    private var choosing: CAPPluginCall?

    // MARK: Face ID

    /// `name` is empty when there is none, or he hasn't set it up.
    @objc func biometrics(_ call: CAPPluginCall) {
        let context = LAContext()
        guard context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil) else {
            call.resolve(["name": ""])
            return
        }
        switch context.biometryType {
        case .faceID: call.resolve(["name": "Face ID"])
        case .touchID: call.resolve(["name": "Touch ID"])
        default: call.resolve(["name": ""])
        }
    }

    @objc func check(_ call: CAPPluginCall) {
        let context = LAContext()
        // The PIN is the other way in, so iPhone's own "Enter Password" button would only confuse.
        context.localizedFallbackTitle = ""
        context.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, localizedReason: "Open Fieldbook") { ok, _ in
            call.resolve(["ok": ok])
        }
    }

    // MARK: Files

    /// The share sheet: Save to Files, AirDrop, Mail and so on. He picks where it goes.
    @objc func giveFile(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), !name.contains("/"), let text = call.getString("text") else {
            call.reject("Nothing to save.")
            return
        }
        let file = FileManager.default.temporaryDirectory.appendingPathComponent(name)
        do {
            try Data(text.utf8).write(to: file, options: [.atomic, .completeFileProtection])
        } catch {
            call.reject("The file could not be made: \(error.localizedDescription)")
            return
        }
        DispatchQueue.main.async {
            guard let screen = self.bridge?.viewController else {
                call.reject("Fieldbook is not on screen.")
                return
            }
            let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
            // An iPad needs to know where to point the sheet from.
            sheet.popoverPresentationController?.sourceView = screen.view
            sheet.popoverPresentationController?.sourceRect = CGRect(x: screen.view.bounds.midX, y: screen.view.bounds.midY, width: 0, height: 0)
            sheet.completionWithItemsHandler = { _, _, _, _ in
                try? FileManager.default.removeItem(at: file)
                call.resolve()
            }
            screen.present(sheet, animated: true)
        }
    }

    // MARK: Backups

    private static let bookmark = "fieldbook.backups.folder"
    private static let name = "^fieldbook-backup-\\d{4}-\\d{2}-\\d{2}\\.json$"

    /// Inside the app until he picks a folder. Not shown in the Files app, so the PIN still covers it.
    private static var own: URL {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Backups", isDirectory: true)
    }

    /// The folder he picked, if iPhone can still reach it.
    private static var picked: URL? {
        guard let saved = UserDefaults.standard.data(forKey: bookmark) else { return nil }
        var stale = false
        guard let url = try? URL(resolvingBookmarkData: saved, bookmarkDataIsStale: &stale) else { return nil }
        if stale, url.startAccessingSecurityScopedResource() {
            if let fresh = try? url.bookmarkData() { UserDefaults.standard.set(fresh, forKey: bookmark) }
            url.stopAccessingSecurityScopedResource()
        }
        return url
    }

    /// Runs `work` on the backup folder, with iPhone's permission for a picked one.
    private static func inFolder<T>(practice: Bool, _ work: (URL) throws -> T) throws -> T {
        let root = picked ?? own
        let scoped = root.startAccessingSecurityScopedResource()
        defer { if scoped { root.stopAccessingSecurityScopedResource() } }
        // Made-up data gets a folder of its own, so it never mixes with the real copies.
        let folder = practice ? root.appendingPathComponent("Practice", isDirectory: true) : root
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        return try work(folder)
    }

    private static func isBackup(_ name: String) -> Bool {
        name.range(of: Self.name, options: .regularExpression) != nil
    }

    /// Off the main thread: a folder in iCloud Drive can be slow to answer.
    private func backup(_ call: CAPPluginCall, _ work: @escaping (URL) throws -> [String: Any]) {
        let practice = call.getBool("practice") ?? false
        DispatchQueue.global(qos: .utility).async {
            do {
                call.resolve(try Self.inFolder(practice: practice, work))
            } catch {
                call.reject("iPhone wouldn't let Fieldbook use that folder. Pick it again, or pick another.")
            }
        }
    }

    @objc func backupWhere(_ call: CAPPluginCall) {
        call.resolve(["folder": Self.picked?.lastPathComponent ?? ""])
    }

    @objc func backupList(_ call: CAPPluginCall) {
        backup(call) { folder in
            let names = try FileManager.default.contentsOfDirectory(atPath: folder.path)
            return ["names": names.filter(Self.isBackup)]
        }
    }

    @objc func backupSave(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), Self.isBackup(name), let text = call.getString("text") else {
            call.reject("Not a backup file.")
            return
        }
        backup(call) { folder in
            try Data(text.utf8).write(to: folder.appendingPathComponent(name), options: [.atomic, .completeFileProtection])
            return [:]
        }
    }

    @objc func backupRead(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), Self.isBackup(name) else {
            call.reject("Not a backup file.")
            return
        }
        backup(call) { folder in
            ["text": try String(contentsOf: folder.appendingPathComponent(name), encoding: .utf8)]
        }
    }

    @objc func backupDrop(_ call: CAPPluginCall) {
        let names = (call.getArray("names") ?? []).compactMap { $0 as? String }.filter(Self.isBackup)
        backup(call) { folder in
            for name in names { try? FileManager.default.removeItem(at: folder.appendingPathComponent(name)) }
            return [:]
        }
    }

    /// For a forgotten PIN: the copies inside the app go. A folder he picked is his, and stays.
    @objc func backupForget(_ call: CAPPluginCall) {
        try? FileManager.default.removeItem(at: Self.own)
        UserDefaults.standard.removeObject(forKey: Self.bookmark)
        call.resolve()
    }

    @objc func backupChoose(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let screen = self.bridge?.viewController else {
                call.reject("Fieldbook is not on screen.")
                return
            }
            self.choosing?.resolve(["chosen": false])
            self.choosing = call
            let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.folder])
            picker.delegate = self
            screen.present(picker, animated: true)
        }
    }
}

extension FieldbookDevicePlugin: UIDocumentPickerDelegate {
    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        let call = choosing
        choosing = nil
        guard let url = urls.first else {
            call?.resolve(["chosen": false])
            return
        }
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        do {
            UserDefaults.standard.set(try url.bookmarkData(), forKey: Self.bookmark)
            call?.resolve(["chosen": true])
        } catch {
            call?.reject("iPhone wouldn't let Fieldbook keep using that folder. Pick another.")
        }
    }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        choosing?.resolve(["chosen": false])
        choosing = nil
    }
}
