import Foundation
import Capacitor
#if canImport(FoundationModels)
import FoundationModels
#endif

/// Phase 2 test: does Apple's on-device model answer inside LiveContainer?
/// `availability` reports why not when it can't; `ask` sends one short prompt.
/// Phase 3 builds the day-sheet reader on the same session API.
@objc(FoundationModelsPlugin)
public class FoundationModelsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "FoundationModelsPlugin"
    public let jsName = "FoundationModels"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "availability", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "ask", returnType: CAPPluginReturnPromise)
    ]

    @objc func availability(_ call: CAPPluginCall) {
        #if canImport(FoundationModels)
        if #available(iOS 26.0, *) {
            let availability = SystemLanguageModel.default.availability
            if case .available = availability {
                call.resolve(["available": true, "reason": "available"])
            } else if case .unavailable(let reason) = availability {
                call.resolve(["available": false, "reason": String(describing: reason)])
            } else {
                call.resolve(["available": false, "reason": String(describing: availability)])
            }
            return
        }
        call.resolve(["available": false, "reason": "This iPhone is not on iOS 26 yet."])
        #else
        call.resolve(["available": false, "reason": "This build was made without the iOS 26 SDK."])
        #endif
    }

    @objc func ask(_ call: CAPPluginCall) {
        let prompt = call.getString("prompt") ?? "Reply with one short sentence: are you working?"
        #if canImport(FoundationModels)
        if #available(iOS 26.0, *) {
            Task {
                let started = Date()
                do {
                    let session = LanguageModelSession()
                    let response = try await session.respond(to: prompt)
                    call.resolve([
                        "text": response.content,
                        "ms": Int(Date().timeIntervalSince(started) * 1000)
                    ])
                } catch {
                    call.reject("The model did not answer: \(error)")
                }
            }
            return
        }
        call.reject("Needs iOS 26.")
        #else
        call.reject("This build was made without the iOS 26 SDK.")
        #endif
    }
}
