import Capacitor
import Foundation

/// The bridge behind apps/ios/src/callers.ts: the page works out who is on the list, and this puts it
/// where iPhone can read it, or takes it away.
@objc(FieldbookCallersPlugin)
public class FieldbookCallersPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "FieldbookCallersPlugin"
    public let jsName = "FieldbookCallers"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSettings", returnType: CAPPluginReturnPromise)
    ]

    /// A list that was taken away while iPhone didn't let go of its copy. Asked again before anyone signs in.
    override public func load() {
        guard !CallerFile.isSaved, CallerFile.loaded != nil else { return }
        Task { _ = await Self.takeAway() }
    }

    @objc func save(_ call: CAPPluginCall) {
        guard let text = call.getString("text"), let stamp = call.getString("stamp") else {
            call.reject("save needs a list and its stamp")
            return
        }
        // Checked here too, whatever the page says: with a PIN on, names stay home unless he chose them.
        let names = !AppPin.isOn || (call.getBool("namesWithPin") ?? false)
        Task {
            do {
                let asGiven = try CallerFile.write(text, names: names)
                let problem = await CallerDirectory.reload()
                if problem == nil {
                    CallerFile.setLoaded(asGiven ? stamp : CallerFile.unsure)
                } else if !CallerDirectory.isSwitchedOff(problem) {
                    CallerFile.setLoaded(CallerFile.unsure)
                }
                call.resolve(await Self.currentStatus(problem))
            } catch {
                call.reject("Could not save the caller list: \(error.localizedDescription)")
            }
        }
    }

    @objc func clear(_ call: CAPPluginCall) {
        Task {
            let problem = await Self.takeAway()
            call.resolve(await Self.currentStatus(problem))
        }
    }

    @objc func status(_ call: CAPPluginCall) {
        Task { call.resolve(await Self.currentStatus(nil)) }
    }

    @objc func openSettings(_ call: CAPPluginCall) {
        Task {
            do {
                try await CallerDirectory.openSettings()
                call.resolve()
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }

    private static func takeAway() async -> Error? {
        do {
            try CallerFile.remove()
        } catch {
            return error
        }
        let problem = await CallerDirectory.reload()
        // Switched off, iPhone shows none of them, and reads the missing list when it is switched on.
        CallerFile.setLoaded(problem == nil || CallerDirectory.isSwitchedOff(problem) ? nil : CallerFile.unsure)
        return problem
    }

    private static func currentStatus(_ problem: Error?) async -> [String: Any] {
        var status: [String: Any] = [
            "installed": CallerDirectory.partID != nil,
            "sharedFolder": AppGroup.folder != nil,
            "iphone": await CallerDirectory.iphoneSwitch().rawValue,
            "saved": CallerFile.isSaved
        ]
        if let loaded = CallerFile.loaded {
            status["loaded"] = loaded
        }
        if let problem, !CallerDirectory.isSwitchedOff(problem) {
            status["problem"] = problem.localizedDescription
        }
        return status
    }
}
