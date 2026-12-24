import AppIntents
import Foundation

/// Fieldbook's own buttons, for Control Center, the Action button, the Lock Screen and the
/// Quick buttons widget. Each one opens the app and leaves a note of what to do there
/// (packages/ui/src/widgets/open.ts). A link can't do these, because any website could use a link.
struct StartKnockingIntent: AppIntent {
    static let title: LocalizedStringResource = "Start knocking"
    static let description = IntentDescription("Opens Knock on the next door and puts up the knocking card.")
    static let openAppWhenRun: Bool = true

    @available(iOS 26.0, *)
    static var supportedModes: IntentModes { .foreground(.immediate) }

    @MainActor
    func perform() async throws -> some IntentResult {
        PendingOpen.leave("knock")
        return .result()
    }
}

struct NewCallIntent: AppIntent {
    static let title: LocalizedStringResource = "New call"
    static let description = IntentDescription("Opens a blank call.")
    static let openAppWhenRun: Bool = true

    @available(iOS 26.0, *)
    static var supportedModes: IntentModes { .foreground(.immediate) }

    @MainActor
    func perform() async throws -> some IntentResult {
        PendingOpen.leave("new-call")
        return .result()
    }
}

struct CopyLastMessageIntent: AppIntent {
    static let title: LocalizedStringResource = "Copy last message"
    static let description = IntentDescription("Copies your last message for the group and opens GroupMe. You paste and send it.")
    static let openAppWhenRun: Bool = true

    @available(iOS 26.0, *)
    static var supportedModes: IntentModes { .foreground(.immediate) }

    @MainActor
    func perform() async throws -> some IntentResult {
        PendingOpen.leave("copy-last")
        return .result()
    }
}

struct StartRouteIntent: AppIntent {
    static let title: LocalizedStringResource = "Start route"
    static let description = IntentDescription("Starts today's route and puts up the live card.")
    static let openAppWhenRun: Bool = true

    @available(iOS 26.0, *)
    static var supportedModes: IntentModes { .foreground(.immediate) }

    @MainActor
    func perform() async throws -> some IntentResult {
        PendingOpen.leave("start-route")
        return .result()
    }
}
