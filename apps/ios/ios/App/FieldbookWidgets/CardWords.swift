import ActivityKit
import Foundation

/// What the live card says at the moment iPhone draws it: when the app changes it, and once
/// more at `staleAt`. In between, only the counting numbers move by themselves.
struct CardWords {
    let title: String
    /// Who or where, for the Lock Screen. Street only when names are hidden.
    let lockName: String
    /// For the island, which only shows on an open phone.
    let islandName: String
    let lockDetail: String
    let islandDetail: String
    let side: Side
    let symbol: String
    let buttons: [CardButtonWords]
    /// For VoiceOver on the small island.
    let spoken: String
    /// Its mark on the island is green, the color for virtuals.
    var isVirtual = false

    enum Side {
        /// Counts down to a time.
        case until(Date, label: String)
        /// Counts up from one.
        case since(Date, label: String)
        case number(Int, label: String)
        case words(String, label: String)
    }
}

struct CardButtonWords: Identifiable {
    let title: String
    let symbol: String
    let opens: URL

    var id: String { title }
}

extension CardWords {
    init(_ state: FieldActivityAttributes.ContentState, isStale: Bool, drawn: Date = .now) {
        let card = state.card
        // Drawn because its time came: count that moment as past even if the clock is a hair short.
        let now = isStale ? max(drawn, card.staleAt) : drawn
        switch card.kind {
        case "knock": self = Self.knock(card, now: now)
        case "virtual": self = Self.virtual(card, hideNames: state.hideNames, now: now)
        default: self = Self.route(card, hideNames: state.hideNames, now: now)
        }
    }

    private static let hidden = "Open Fieldbook for who"

    /// An address nobody has typed in yet is empty, not missing.
    private static func known(_ text: String?) -> String? {
        guard let text, !text.isEmpty else { return nil }
        return text
    }

    private static func route(_ card: FieldCard, hideNames: Bool, now: Date) -> CardWords {
        let time = card.startsAt?.clock ?? ""
        let drive = card.driveMin.map { "\(Int($0.rounded())) min drive" }
        let after = card.stopsAfter.map { $0 == 1 ? "1 stop after" : "\($0) stops after" }
        let detail = [drive, after].compactMap { $0 }.joined(separator: ", ")
        let side: Side
        if let startsAt = card.startsAt, startsAt <= now {
            side = .words(time, label: "Time to be there")
        } else if let leaveAt = card.leaveAt {
            side = leaveAt <= now ? .words("Now", label: "Leave") : .until(leaveAt, label: "Leave in")
        } else {
            side = .words(time, label: "Be there")
        }
        return CardWords(
            title: "Next, \(time)",
            lockName: known(hideNames ? card.street : card.name) ?? hidden,
            islandName: card.name ?? "Next stop",
            lockDetail: detail,
            islandDetail: [known(card.place), time].compactMap { $0 }.joined(separator: ", "),
            side: side,
            symbol: "car.fill",
            buttons: [
                CardButtonWords(title: "Directions", symbol: "arrow.triangle.turn.up.right.diamond", opens: Open.directions(card.stopId)),
                CardButtonWords(title: "I'm here", symbol: "mappin", opens: Open.stop(card.stopId))
            ],
            spoken: "Next stop"
        )
    }

    private static func knock(_ card: FieldCard, now: Date) -> CardWords {
        var next = "No stop booked after this"
        if let nextAt = card.nextAt {
            next = "Next stop \(nextAt.clock)"
            if let leaveAt = card.leaveAt { next += leaveAt <= now ? ", leave now" : ", leave \(leaveAt.clock)" }
        }
        let doors = card.doors ?? 0
        var buttons = [CardButtonWords(title: "Next door", symbol: "door.left.hand.closed", opens: Open.url("knock/next"))]
        if let stopId = card.stopId {
            buttons.append(CardButtonWords(title: "Next stop", symbol: "car", opens: Open.directions(stopId)))
        }
        return CardWords(
            title: "Knocking",
            lockName: known(card.street) ?? "Doors",
            islandName: known(card.street) ?? "Knocking",
            lockDetail: next,
            islandDetail: next,
            side: .number(doors, label: "\(doors == 1 ? "door" : "doors"), \(card.booked ?? 0) booked"),
            symbol: "door.left.hand.closed",
            buttons: buttons,
            spoken: "Knocking"
        )
    }

    private static func virtual(_ card: FieldCard, hideNames: Bool, now: Date) -> CardWords {
        let time = card.startsAt?.clock ?? ""
        let starts = card.startsAt ?? now
        let isOn = starts <= now
        let isOver = (card.endsAt ?? .distantFuture) <= now
        let length = "\(card.minutes ?? 0) min on the phone"
        let ask = known(card.ask).map { "Ask about: \($0)" }
        let side: Side = isOn ? .since(starts, label: isOver ? "Past the end" : "On the phone") : .until(starts, label: "Starts in")
        let call = CardButtonWords(title: "Call now", symbol: "phone.fill", opens: Open.call(card.stopId))
        let stop = CardButtonWords(title: isOn ? "How did it go?" : "Move it", symbol: isOn ? "checkmark" : "calendar", opens: Open.stop(card.stopId))
        return CardWords(
            title: "Virtual, \(time)",
            lockName: (hideNames ? nil : card.name) ?? "Presentation",
            islandName: card.name ?? "Presentation",
            lockDetail: length,
            islandDetail: ask ?? length,
            side: side,
            symbol: "phone.fill",
            // Someone marked Do not call since it was booked has no call button.
            buttons: card.canCall == false || isOver ? [stop] : [call, stop],
            spoken: "Virtual call",
            isVirtual: true
        )
    }
}
