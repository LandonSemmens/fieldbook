import Foundation

/// What a snapshot means at a given minute. The widgets are drawn ahead of time, so
/// everything here goes by the minute being drawn, never by the clock.
extension LiveSnapshot {
    enum Age: Equatable {
        /// Saved today: everything holds.
        case current
        /// Saved on an earlier day. The bookings hold; what he did today isn't known.
        case old
        /// Past the last day it knows.
        case out
    }

    func age(at now: Date) -> Age {
        guard let first = days.first, now >= first.start else { return .out }
        if now < first.end { return .current }
        return day(at: now) == nil ? .out : .old
    }

    func day(at now: Date) -> Day? {
        days.first { $0.start <= now && now < $0.end }
    }

    /// Every booking still ahead of him today, in his order.
    func left(at now: Date) -> [Stop] {
        day(at: now)?.stops.filter { $0.isAhead(at: now) } ?? []
    }

    /// The next booking he drives to, today or on a later day.
    func nextStop(at now: Date) -> (stop: Stop, day: Day)? {
        for day in days where day.end > now {
            if let stop = day.stops.first(where: { $0.isAhead(at: now) && $0.kind != "virtual" }) { return (stop, day) }
        }
        return nil
    }

    /// The next one that hasn't ended.
    func nextVirtual(at now: Date) -> Virtual? {
        virtuals.first { $0.endsAt > now }
    }

    /// Each moment something on a widget changes by itself, after `now`, soonest first.
    func changes(after now: Date) -> [Date] {
        var all = Set<Date>()
        for day in days {
            all.formUnion([day.start, day.end])
            for stop in day.stops {
                all.formUnion([stop.leaveAt, stop.startsAt, stop.endsAt].compactMap { $0 })
            }
        }
        for virtual in virtuals {
            all.formUnion([virtual.startsAt, virtual.endsAt])
        }
        return all.filter { $0 > now }.sorted()
    }
}

extension LiveSnapshot.Stop {
    var isGap: Bool { kind == "gap" }

    var isMarked: Bool { ["done", "no_show", "tried"].contains(state) }

    /// Not marked, and not begun by the minute being drawn. A form with no time stays ahead all day.
    func isAhead(at now: Date) -> Bool {
        guard !isGap, !isMarked, state != "unmarked" else { return false }
        guard let startsAt else { return true }
        return startsAt > now
    }

    func isOn(at now: Date) -> Bool {
        guard !isGap, !isMarked, let startsAt, let endsAt else { return false }
        return startsAt <= now && now < endsAt
    }
}
