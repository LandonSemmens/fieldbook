import ActivityKit
import Foundation

/// The live card on the Lock Screen and in the Dynamic Island while he is on his route.
/// The app starts and updates it; the widget extension draws it.
@available(iOS 16.2, *)
struct RouteActivityAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var next: NextStop
        /// The Lock Screen shows the street in place of the name.
        var hideNames: Bool
        var theme: String
    }

    /// Start of the countdown.
    var startedAt: Date
}
