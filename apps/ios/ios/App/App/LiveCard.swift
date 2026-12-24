import ActivityKit
import Foundation

/// Starts, updates and ends the one live card. There is never more than one.
@available(iOS 16.2, *)
enum LiveCard {
    enum Problem: LocalizedError {
        case turnedOff

        var errorDescription: String? {
            "Live Activities are off for Fieldbook. Turn them on in iPhone Settings, Apps, Fieldbook."
        }
    }

    static var isAllowed: Bool { ActivityAuthorizationInfo().areActivitiesEnabled }

    static var isRunning: Bool {
        Activity<RouteActivityAttributes>.activities.contains { $0.activityState == .active || $0.activityState == .stale }
    }

    static func start(_ next: NextStop, hideNames: Bool, theme: String) async throws {
        guard isAllowed else { throw Problem.turnedOff }
        await end()
        let state = RouteActivityAttributes.ContentState(next: next, hideNames: hideNames, theme: theme)
        _ = try Activity.request(
            attributes: RouteActivityAttributes(startedAt: .now),
            content: ActivityContent(state: state, staleDate: next.startsAt),
            pushType: nil
        )
    }

    static func recolor(theme: String) async {
        for activity in Activity<RouteActivityAttributes>.activities {
            var state = activity.content.state
            state.theme = theme
            await activity.update(ActivityContent(state: state, staleDate: activity.content.staleDate))
        }
    }

    static func hideClient() async {
        for activity in Activity<RouteActivityAttributes>.activities {
            var state = activity.content.state
            state.next = state.next.withoutClient
            await activity.update(ActivityContent(state: state, staleDate: activity.content.staleDate))
        }
    }

    static func end() async {
        for activity in Activity<RouteActivityAttributes>.activities {
            await activity.end(nil, dismissalPolicy: .immediate)
        }
    }
}
