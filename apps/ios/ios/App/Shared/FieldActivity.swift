import ActivityKit
import Foundation

/// The live card on the Lock Screen and in the Dynamic Island. One at a time, and one
/// type for all three kinds, so it can turn from the route into knocking without ending.
/// The app starts, changes and ends it; the widget extension draws it.
@available(iOS 16.2, *)
struct FieldActivityAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var card: FieldCard
        /// The Lock Screen leaves out who. The street stays, without its number.
        var hideNames: Bool
        var theme: String
    }

    var startedAt: Date
}

/// packages/ui/src/widgets/card.ts. Each kind fills in its own part.
struct FieldCard: Codable, Hashable {
    /// route, knock or virtual.
    var kind: String
    /// One outing. A card he swiped away stays away until this changes.
    var session: String
    /// When what it says stops being true by itself.
    var staleAt: Date
    var stopId: String?
    var name: String?
    var place: String?
    var street: String?
    var startsAt: Date?
    var endsAt: Date?
    var leaveAt: Date?
    var driveMin: Double?
    var stopsAfter: Int?
    var doors: Int?
    var talked: Int?
    var booked: Int?
    var nextAt: Date?
    var ask: String?
    var minutes: Int?
    var canCall: Bool?

    var withoutClient: FieldCard {
        var card = self
        card.name = nil
        card.place = nil
        card.street = nil
        card.ask = nil
        return card
    }
}
