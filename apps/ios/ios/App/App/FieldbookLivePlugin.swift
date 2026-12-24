import Capacitor
import Foundation
import UIKit
import WidgetKit

/// The bridge behind apps/ios/src/live.ts: the page works out what the widgets and the
/// live card say, and this saves it, shows it, and hands back what he tapped outside the app.
@objc(FieldbookLivePlugin)
public class FieldbookLivePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "FieldbookLivePlugin"
    public let jsName = "FieldbookLive"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setTheme", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setPrivate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "card", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "refreshed", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openOut", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "takeAction", returnType: CAPPluginReturnPromise)
    ]

    override public func load() {
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(tapped), name: PendingOpen.left, object: nil)
        // iPhone may run a button outside the app, where the note above isn't heard.
        center.addObserver(self, selector: #selector(tapped), name: UIApplication.didBecomeActiveNotification, object: nil)
    }

    @objc private func tapped() {
        notifyListeners("action", data: [:])
    }

    @objc func takeAction(_ call: CAPPluginCall) {
        if let action = PendingOpen.take() {
            call.resolve(["action": action])
        } else {
            call.resolve()
        }
    }

    @objc func setTheme(_ call: CAPPluginCall) {
        guard let theme = call.getString("theme"), AppTheme(rawValue: theme) != nil else {
            call.reject("theme must be light, dark or system")
            return
        }
        UserDefaults.standard.set(theme, forKey: AppTheme.key)
        DispatchQueue.main.async {
            (self.bridge?.viewController as? FieldbookViewController)?.applyTheme()
        }
        var file = WidgetFile.read()
        if file.theme != theme {
            file.theme = theme
            try? file.write()
            WidgetCenter.shared.reloadAllTimelines()
        }
        guard #available(iOS 16.2, *) else {
            call.resolve()
            return
        }
        Task {
            await LiveCard.recolor(theme: theme)
            call.resolve()
        }
    }

    /// A PIN is on or off. On, every client comes out of what the widgets and the card already have.
    /// Off, they stay without until the page next saves.
    @objc func setPrivate(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? true
        guard on != AppPin.isOn else {
            call.resolve()
            return
        }
        UserDefaults.standard.set(on, forKey: AppPin.key)
        guard on else {
            call.resolve()
            return
        }
        var file = WidgetFile.read()
        file.snapshot = file.snapshot?.withoutClients
        try? file.write()
        WidgetCenter.shared.reloadAllTimelines()
        guard #available(iOS 16.2, *) else {
            call.resolve()
            return
        }
        Task {
            await LiveCard.hideClient()
            call.resolve()
        }
    }

    @objc func save(_ call: CAPPluginCall) {
        do {
            let snapshot = try WidgetFile.decoder.decode(LiveSnapshot.self, from: Data((call.getString("json") ?? "").utf8))
            try store(AppPin.isOn ? snapshot.withoutClients : snapshot)
            call.resolve(currentStatus())
        } catch {
            call.reject("Could not save for the widgets: \(error.localizedDescription)")
        }
    }

    @objc func card(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else {
            call.reject("The live card needs iOS 16.2 or newer.")
            return
        }
        let json = call.getString("json") ?? ""
        let hideNames = call.getBool("hideNames") ?? true
        let start = call.getBool("start") ?? false
        let theme = AppTheme.saved.rawValue
        Task {
            do {
                if json.isEmpty {
                    await LiveCard.end()
                } else {
                    let card = try WidgetFile.decoder.decode(FieldCard.self, from: Data(json.utf8))
                    try await LiveCard.show(AppPin.isOn ? card.withoutClient : card, hideNames: hideNames, theme: theme, start: start)
                }
                call.resolve(self.currentStatus())
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }

    @objc func clear(_ call: CAPPluginCall) {
        try? store(nil)
        guard #available(iOS 16.2, *) else {
            call.resolve(currentStatus())
            return
        }
        Task {
            await LiveCard.end()
            call.resolve(self.currentStatus())
        }
    }

    @objc func status(_ call: CAPPluginCall) {
        call.resolve(currentStatus())
    }

    @objc func refreshed(_ call: CAPPluginCall) {
        SideStore.markRefreshed()
        do {
            try store(WidgetFile.read().snapshot)
            call.resolve(currentStatus())
        } catch {
            call.reject("Could not save for the widgets: \(error.localizedDescription)")
        }
    }

    /// Maps and phone calls only, whatever the page asks for.
    @objc func openOut(_ call: CAPPluginCall) {
        let maps = ["maps.apple.com", "waze.com", "www.google.com"]
        guard let url = URL(string: call.getString("url") ?? ""),
              url.scheme == "tel" || (url.scheme == "https" && maps.contains(url.host ?? "")) else {
            call.reject("Fieldbook only opens maps and calls.")
            return
        }
        DispatchQueue.main.async {
            UIApplication.shared.open(url)
            call.resolve()
        }
    }

    private func store(_ snapshot: LiveSnapshot?) throws {
        var file = WidgetFile.read()
        file.theme = AppTheme.saved.rawValue
        file.signedUntil = SideStore.signedUntil
        file.snapshot = snapshot
        try file.write()
        WidgetCenter.shared.reloadAllTimelines()
    }

    private func currentStatus() -> [String: Any] {
        var allowed = false
        var running = false
        if #available(iOS 16.2, *) {
            allowed = LiveCard.isAllowed
            running = LiveCard.isRunning
        }
        var status: [String: Any] = ["sharedFolder": AppGroup.folder != nil, "allowed": allowed, "running": running]
        if let until = SideStore.signedUntil {
            status["signedUntil"] = until.timeIntervalSince1970 * 1000
        }
        return status
    }
}
