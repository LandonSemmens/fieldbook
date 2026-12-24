import SwiftUI

/// Links the app understands (packages/ui/src/widgets/open.ts). They open a screen, nothing more.
enum Open {
    static func url(_ path: String) -> URL { URL(string: "fieldbook://" + path) ?? URL(string: "fieldbook://field")! }

    static func directions(_ id: String?) -> URL { url(id.map { "directions/" + $0 } ?? "directions") }
    static func stop(_ id: String?) -> URL { url(id.map { "stop/" + $0 } ?? "field") }
    static func call(_ id: String?) -> URL { url(id.map { "call/" + $0 } ?? "calls/virtual") }
}

extension Date {
    /// "4:00", the way the app writes it.
    var clock: String { formatted(.dateTime.hour(.defaultDigits(amPM: .omitted)).minute()) }
    /// "Thu"
    var weekday: String { formatted(.dateTime.weekday(.abbreviated)) }

    /// "today", "tomorrow", then "Fri".
    func dayWord(from now: Date) -> String {
        let calendar = Calendar.current
        switch calendar.dateComponents([.day], from: calendar.startOfDay(for: now), to: calendar.startOfDay(for: self)).day {
        case 0: return "today"
        case 1: return "tomorrow"
        default: return weekday
        }
    }
}

extension String {
    var firstWord: String { split(separator: " ").first.map(String.init) ?? self }
    var sentenceStart: String { prefix(1).uppercased() + String(dropFirst()) }
}

extension Double {
    /// "3", or "21.65" for bb.
    var tally: String {
        formatted(.number.precision(.fractionLength(self == rounded() ? 0 : 2)))
    }
}

extension LiveSnapshot {
    /// What he did "today", named for the day it is really about.
    func countedOn(at now: Date) -> String {
        age(at: now) == .current ? "today" : savedAt.weekday
    }

    /// The week changes on Monday, and these numbers don't until the app is opened.
    func isThisWeek(at now: Date) -> Bool {
        guard let first = week.days.first?.day, let end = Calendar.current.date(byAdding: .day, value: 7, to: first) else { return false }
        return now < end
    }
}

extension LiveSnapshot.Stop {
    var kindWord: String {
        switch kind {
        case "virtual": return "Virtual"
        case "cod": return "COD form"
        case "opai": return "OPAI form"
        case "gap": return "Doors to try"
        default: return "Visit"
        }
    }

    /// Who, or what it is when names are hidden.
    var title: String { name.isEmpty ? kindWord : name }

    /// "COD form", "Virtual" or the street. Nothing twice.
    var detail: String {
        if kind == "visit" || kind == "gap" { return place }
        return name.isEmpty ? place : kindWord
    }

    /// "4:00", "~4:15" when he only knows about when, "Any time" for a form with no time.
    var time: String {
        guard let startsAt else { return "Any time" }
        return timed ? startsAt.clock : "~" + startsAt.clock
    }

    var spokenTime: String {
        guard let startsAt else { return "any time" }
        return timed ? startsAt.clock : "about " + startsAt.clock
    }

    /// Shown beside a row, so the color is never the only sign.
    func stateWord(at now: Date) -> String? {
        switch state {
        case "done": return "Done"
        case "no_show": return "No show"
        case "tried": return "Tried"
        case "unmarked": return "How did it go?"
        default:
            if isOn(at: now) { return "Now" }
            if !isGap, let endsAt, endsAt <= now { return "How did it go?" }
            return nil
        }
    }
}
