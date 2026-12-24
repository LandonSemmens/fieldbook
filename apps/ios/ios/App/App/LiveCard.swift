import ActivityKit
import Foundation

/// Starts, changes and ends the one live card. There is never more than one.
@available(iOS 16.2, *)
enum LiveCard {
    private typealias Card = Activity<FieldActivityAttributes>

    enum Problem: LocalizedError {
        case turnedOff

        var errorDescription: String? {
            "Live Activities are off for Fieldbook. Turn them on in iPhone Settings, Apps, Fieldbook."
        }
    }

    private static let sessionKey = "fieldbook.card.session"
    private static let startedKey = "fieldbook.card.startedAt"
    /// iPhone ends a card after 8 hours, so an older one is swapped for a new one first.
    private static let life: TimeInterval = 7.5 * 60 * 60

    static var isAllowed: Bool { ActivityAuthorizationInfo().areActivitiesEnabled }

    private static var up: [Card] {
        Card.activities.filter { $0.activityState == .active || $0.activityState == .stale }
    }

    static var isRunning: Bool { !up.isEmpty }

    /// `start`: he tapped for it, so it comes back even if he swiped this one away.
    static func show(_ card: FieldCard, hideNames: Bool, theme: String, start: Bool) async throws {
        guard isAllowed else { throw Problem.turnedOff }
        let state = FieldActivityAttributes.ContentState(card: card, hideNames: hideNames, theme: theme)
        let content = ActivityContent(state: state, staleDate: card.staleAt)
        let kept = UserDefaults.standard

        if let now = up.first, now.attributes.startedAt.timeIntervalSinceNow > -life {
            kept.set(card.session, forKey: sessionKey)
            await now.update(content)
            return
        }
        if up.isEmpty, !start, kept.string(forKey: sessionKey) == card.session,
           let began = kept.object(forKey: startedKey) as? Date, began.timeIntervalSinceNow > -life {
            // It was up and is gone: he swiped it away.
            return
        }
        await dismiss()
        _ = try Card.request(attributes: FieldActivityAttributes(startedAt: .now), content: content, pushType: nil)
        kept.set(card.session, forKey: sessionKey)
        kept.set(Date.now, forKey: startedKey)
    }

    static func recolor(theme: String) async {
        for activity in up {
            var state = activity.content.state
            state.theme = theme
            await activity.update(ActivityContent(state: state, staleDate: activity.content.staleDate))
        }
    }

    static func hideClient() async {
        for activity in up {
            var state = activity.content.state
            state.card = state.card.withoutClient
            await activity.update(ActivityContent(state: state, staleDate: activity.content.staleDate))
        }
    }

    static func end() async {
        UserDefaults.standard.removeObject(forKey: sessionKey)
        await dismiss()
    }

    private static func dismiss() async {
        for activity in Card.activities {
            await activity.end(nil, dismissalPolicy: .immediate)
        }
    }
}
