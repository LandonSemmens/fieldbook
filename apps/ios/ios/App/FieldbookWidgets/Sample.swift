import Foundation

/// The picture in the widget gallery before anyone has signed in, and the gray shapes
/// iPhone shows while loading. Made-up people.
extension WidgetFile {
    static func sample(at now: Date) -> WidgetFile {
        var file = WidgetFile()
        file.signedUntil = now.addingTimeInterval(5 * 24 * 60 * 60)
        file.snapshot = LiveSnapshot.sample(at: now)
        return file
    }
}

extension LiveSnapshot {
    static func sample(at now: Date) -> LiveSnapshot {
        let calendar = Calendar.current
        let start = calendar.startOfDay(for: now)
        let end = calendar.date(byAdding: .day, value: 1, to: start) ?? start.addingTimeInterval(86_400)
        let hour: TimeInterval = 3600
        // On a half hour that is still ahead, so nothing in the picture is already over.
        let first = Date(timeIntervalSinceReferenceDate: (now.timeIntervalSinceReferenceDate / 1800).rounded(.up) * 1800 + hour)
        let monday = calendar.dateInterval(of: .weekOfYear, for: now)?.start ?? start

        let andrea = Stop(
            id: "1", kind: "visit", state: "ahead", name: "Andrea Fuller", place: "908 Magnolia Ct",
            startsAt: first, endsAt: first.addingTimeInterval(hour), timed: true,
            leaveAt: first.addingTimeInterval(-1200), driveMin: 18,
            ask: ["Noah's first job", "Dog: Pepper, a lab"], sponsor: "Kim, her sister", lookFor: "the blue Mazda"
        )
        let dana = Stop(
            id: "2", kind: "visit", state: "ahead", name: "Dana Whitfield", place: "2207 Hollow Bend Rd",
            startsAt: first.addingTimeInterval(1.5 * hour), endsAt: first.addingTimeInterval(2.5 * hour), timed: true,
            leaveAt: nil, driveMin: 12, ask: [], sponsor: "", lookFor: ""
        )
        let rita = Stop(
            id: "3", kind: "cod", state: "ahead", name: "Rita Owens", place: "14 Fern Ln",
            startsAt: first.addingTimeInterval(2.75 * hour), endsAt: first.addingTimeInterval(3 * hour), timed: true,
            leaveAt: nil, driveMin: 9, ask: [], sponsor: "", lookFor: ""
        )
        let calls = Callbacks(count: 3, overdue: 1, rows: [
            Callback(name: "Dana Whitfield", at: first, overdue: false),
            Callback(name: "Keisha Lane", at: nil, overdue: true)
        ])
        let weekDays: [WeekDay] = (0..<7).compactMap { offset in
            guard let day = calendar.date(byAdding: .day, value: offset, to: monday) else { return nil }
            return WeekDay(day: day, met: 3 + offset % 3, closed: 1 + offset % 2, bb: 8.5 + Double(offset))
        }

        return LiveSnapshot(
            v: 1,
            savedAt: now,
            isPrivate: false,
            days: [Day(start: start, end: end, stops: [andrea, dana, rita], callbacks: calls, checkins: Checkins(count: 2, names: ["Ruth Palmer", "Calvin Tran"]))],
            virtuals: [Virtual(id: "4", name: "Chloe Barnes", startsAt: first.addingTimeInterval(3.5 * hour), endsAt: first.addingTimeInterval(4.2 * hour), minutes: 40, canCall: true)],
            forms: Forms(count: 1, rows: [Form(id: "3", kind: "cod", name: "Rita Owens", day: start, at: first.addingTimeInterval(2.75 * hour))]),
            today: Today(doors: 18, doorsTalked: 7, doorsBooked: 2, dials: 23, talked: 9, booked: 5, adp: 3, dc: 2, wk: 1, refs: 11, bb: 21.65),
            week: Week(days: weekDays, met: 13, closed: 5, bb: 54.25, closedLastWeek: 3, visitsAhead: 9, virtualsAhead: 3)
        )
    }
}
