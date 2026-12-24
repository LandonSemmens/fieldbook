import Foundation

/// Everything the widgets show: today and the next three days, worked out by the app
/// (packages/ui/src/widgets/snapshot.ts, which says how to add to it). The app and its
/// widgets can be different versions for a while, so anything added later must be optional here.
struct LiveSnapshot: Codable {
    var v: Int
    var savedAt: Date
    /// Names, places and details were left out: a PIN is on, or he hides names.
    var isPrivate: Bool
    var days: [Day]
    var virtuals: [Virtual]
    var forms: Forms
    var today: Today
    var week: Week

    enum CodingKeys: String, CodingKey {
        case v, savedAt, days, virtuals, forms, today, week
        case isPrivate = "private"
    }

    struct Day: Codable {
        var start: Date
        var end: Date
        var stops: [Stop]
        var callbacks: Callbacks
        var checkins: Checkins
    }

    struct Stop: Codable, Identifiable {
        var id: String
        /// visit, virtual, cod, opai or gap (open time with doors to try).
        var kind: String
        /// ahead, now, done, no_show, tried or unmarked.
        var state: String
        var name: String
        var place: String
        var startsAt: Date?
        var endsAt: Date?
        /// False when he only knows the hour.
        var timed: Bool
        var leaveAt: Date?
        var driveMin: Double?
        var ask: [String]
        var sponsor: String
        var lookFor: String
    }

    struct Callbacks: Codable {
        var count: Int
        var overdue: Int
        var rows: [Callback]
    }

    struct Callback: Codable {
        var name: String
        var at: Date?
        var overdue: Bool
    }

    struct Checkins: Codable {
        var count: Int
        var names: [String]
    }

    struct Virtual: Codable, Identifiable {
        var id: String
        var name: String
        var startsAt: Date
        var endsAt: Date
        var minutes: Int
        var canCall: Bool
    }

    struct Forms: Codable {
        var count: Int
        var rows: [Form]
    }

    struct Form: Codable, Identifiable {
        var id: String
        var kind: String
        var name: String
        var day: Date
        var at: Date?
    }

    struct Today: Codable {
        var doors: Int
        var doorsTalked: Int
        var doorsBooked: Int
        var dials: Int
        var talked: Int
        var booked: Int
        var adp: Double
        var dc: Double
        var wk: Double
        var refs: Double
        var bb: Double
    }

    struct WeekDay: Codable, Identifiable {
        var day: Date
        var met: Int
        var closed: Int
        var bb: Double

        var id: Date { day }
    }

    struct Week: Codable {
        var days: [WeekDay]
        var met: Int
        var closed: Int
        var bb: Double
        var closedLastWeek: Int
        var visitsAhead: Int
        var virtualsAhead: Int
    }

    /// Times, kinds and counts only. Used whenever the app has a PIN: who and where are not even saved for the widgets.
    var withoutClients: LiveSnapshot {
        var s = self
        s.isPrivate = true
        s.days = days.map { day in
            var d = day
            d.stops = day.stops.map { stop in
                var x = stop
                x.name = ""
                x.place = ""
                x.ask = []
                x.sponsor = ""
                x.lookFor = ""
                return x
            }
            d.callbacks.rows = day.callbacks.rows.map { Callback(name: "", at: $0.at, overdue: $0.overdue) }
            d.checkins.names = []
            return d
        }
        s.virtuals = virtuals.map { virtual in
            var v = virtual
            v.name = ""
            return v
        }
        s.forms.rows = forms.rows.map { form in
            var f = form
            f.name = ""
            return f
        }
        return s
    }
}
