import Capacitor
import Foundation
import WidgetKit

/// The bridge behind apps/ios/src/live.ts: the web app saves one stop, and the
/// widgets, the live card and the iPhone's own colors follow it.
@objc(FieldbookLivePlugin)
public class FieldbookLivePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "FieldbookLivePlugin"
    public let jsName = "FieldbookLive"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setTheme", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setPrivate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startCard", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "endCard", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise)
    ]

    @objc func setTheme(_ call: CAPPluginCall) {
        guard let theme = call.getString("theme"), AppTheme(rawValue: theme) != nil else {
            call.reject("theme must be light, dark or system")
            return
        }
        UserDefaults.standard.set(theme, forKey: AppTheme.key)
        DispatchQueue.main.async {
            (self.bridge?.viewController as? FieldbookViewController)?.applyTheme()
        }
        var snapshot = LiveSnapshot.read()
        if snapshot.theme != theme {
            snapshot.theme = theme
            try? snapshot.write()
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

    /// A PIN is on or off. On, the client comes out of what the widgets and the card already have.
    /// Off, they stay without one until the app next saves a stop.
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
        var snapshot = LiveSnapshot.read()
        snapshot.next = snapshot.next?.withoutClient
        try? snapshot.write()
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
        var snapshot = LiveSnapshot.read()
        snapshot.next = nextStop(call)
        snapshot.hideNames = call.getBool("hideNames") ?? true
        do {
            try snapshot.write()
        } catch {
            call.reject("Could not save for the widgets: \(error.localizedDescription)")
            return
        }
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve(currentStatus())
    }

    @objc func startCard(_ call: CAPPluginCall) {
        guard let next = nextStop(call) else {
            call.reject("No stop to show.")
            return
        }
        guard #available(iOS 16.2, *) else {
            call.reject("The live card needs iOS 16.2 or newer.")
            return
        }
        let hideNames = call.getBool("hideNames") ?? true
        let theme = AppTheme.saved.rawValue
        Task {
            do {
                try await LiveCard.start(next, hideNames: hideNames, theme: theme)
                call.resolve(self.currentStatus())
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }

    @objc func endCard(_ call: CAPPluginCall) {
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

    private func currentStatus() -> [String: Any] {
        var allowed = false
        var running = false
        if #available(iOS 16.2, *) {
            allowed = LiveCard.isAllowed
            running = LiveCard.isRunning
        }
        return ["sharedFolder": AppGroup.folder != nil, "allowed": allowed, "running": running]
    }

    /// Times arrive from the web app as milliseconds since 1970.
    private func nextStop(_ call: CAPPluginCall) -> NextStop? {
        guard let o = call.getObject("next"),
              let name = o["name"] as? String,
              let street = o["street"] as? String,
              let startsAt = (o["startsAt"] as? NSNumber)?.doubleValue,
              let leaveAt = (o["leaveAt"] as? NSNumber)?.doubleValue else { return nil }
        let stop = NextStop(
            name: name,
            street: street,
            startsAt: Date(timeIntervalSince1970: startsAt / 1000),
            leaveAt: Date(timeIntervalSince1970: leaveAt / 1000),
            driveMin: (o["driveMin"] as? NSNumber)?.intValue ?? 0,
            stopsAfter: (o["stopsAfter"] as? NSNumber)?.intValue ?? 0
        )
        return AppPin.isOn ? stop.withoutClient : stop
    }
}
