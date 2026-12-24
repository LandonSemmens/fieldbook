import AppIntents
import SwiftUI
import WidgetKit

// Four medium and two large.

struct NextThreeWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FieldbookNextThree", provider: FieldbookProvider()) { NextThreeView(entry: $0) }
            .configurationDisplayName("Next three stops")
            .description("What is left today, in order.")
            .supportedFamilies([.systemMedium])
    }
}

struct NextThreeView: View {
    let entry: FieldbookEntry

    var body: some View {
        let left = entry.snapshot?.left(at: entry.date) ?? []
        WidgetSheet(entry: entry, symbol: "list.bullet", title: entry.snapshot == nil ? "Next stops" : "Today, \(left.count) left", opens: Open.url("field"), hasParts: true) { snapshot, colors in
            if left.isEmpty {
                NothingToday(title: "Nothing left today", snapshot: snapshot, now: entry.date, colors: colors)
            } else {
                ForEach(left.prefix(3)) { stop in
                    Spacer(minLength: 2)
                    StopRow(stop: stop, now: entry.date, colors: colors)
                }
                Spacer(minLength: 2)
            }
        }
    }
}

/// An empty day still says when the next one is.
private struct NothingToday: View {
    let title: String
    let snapshot: LiveSnapshot
    let now: Date
    let colors: Palette

    var body: some View {
        AllClear(title: title, detail: detail, colors: colors)
    }

    private var detail: String {
        guard let next = snapshot.nextStop(at: now) else { return "Nothing booked for the next few days." }
        return "Next is \(next.day.start.dayWord(from: now)), \(next.stop.time)."
    }
}

struct QuickButtonsWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FieldbookQuickButtons", provider: FieldbookProvider()) { QuickButtonsView(entry: $0) }
            .configurationDisplayName("Quick buttons")
            .description("Closed, Knock, New call and Start route.")
            .supportedFamilies([.systemMedium])
    }
}

/// Works before anyone has signed in too: the buttons only open the app.
struct QuickButtonsView: View {
    @Environment(\.colorScheme) private var phone
    @Environment(\.widgetRenderingMode) private var mode
    @Environment(\.showsWidgetContainerBackground) private var onPaper
    let entry: FieldbookEntry

    var body: some View {
        let colors = Palette.pick(entry.file.theme, phone: phone, mode: mode, onPaper: onPaper)
        Grid(horizontalSpacing: 8, verticalSpacing: 8) {
            GridRow {
                Link(destination: Open.url("closed")) {
                    QuickFace(title: "Closed", symbol: "checkmark", colors: colors)
                }
                Button(intent: StartKnockingIntent()) {
                    QuickFace(title: "Knock", symbol: "door.left.hand.closed", colors: colors)
                }
            }
            GridRow {
                Link(destination: Open.url("calls/new")) {
                    QuickFace(title: "New call", symbol: "phone", colors: colors)
                }
                Button(intent: StartRouteIntent()) {
                    QuickFace(title: "Start route", symbol: "car", colors: colors)
                }
            }
        }
        .buttonStyle(.plain)
        .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
        .containerBackground(colors.paper, for: .widget)
    }
}

private struct QuickFace: View {
    let title: String
    let symbol: String
    let colors: Palette

    var body: some View {
        Label(title, systemImage: symbol)
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(colors.ink)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
            .padding(.horizontal, 6)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(colors.surface, in: RoundedRectangle(cornerRadius: 8))
            .overlay { RoundedRectangle(cornerRadius: 8).strokeBorder(colors.edge) }
    }
}

struct SignedWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FieldbookSigned", provider: FieldbookProvider()) { SignedView(entry: $0) }
            .configurationDisplayName("What you signed today")
            .description("Your five numbers, and closed this week.")
            .supportedFamilies([.systemMedium])
    }
}

struct SignedView: View {
    let entry: FieldbookEntry

    var body: some View {
        WidgetSheet(entry: entry, symbol: "signature", title: title, opens: Open.url("field")) { snapshot, colors in
            Spacer(minLength: 4)
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                SignedFigure(value: snapshot.today.adp, label: "adp", colors: colors)
                SignedFigure(value: snapshot.today.dc, label: "dc", colors: colors)
                SignedFigure(value: snapshot.today.wk, label: "wk", colors: colors)
                SignedFigure(value: snapshot.today.refs, label: "refs", colors: colors)
                SignedFigure(value: snapshot.today.bb, label: "bb", colors: colors)
                    .layoutPriority(1)
            }
            Spacer(minLength: 4)
            if snapshot.isThisWeek(at: entry.date) {
                Text("\(snapshot.week.closed) closed this week, \(snapshot.week.closedLastWeek) last week")
                    .font(.footnote)
                    .foregroundStyle(colors.muted)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
        }
    }

    private var title: String {
        guard let snapshot = entry.snapshot else { return "Signed" }
        return "Signed \(snapshot.countedOn(at: entry.date))"
    }
}

private struct SignedFigure: View {
    let value: Double
    let label: String
    let colors: Palette

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(value.tally)
                .font(.system(.title2, design: .monospaced, weight: .semibold))
                .foregroundStyle(colors.ink)
                .widgetAccentable()
            Text(label)
                .font(.footnote)
                .foregroundStyle(colors.muted)
        }
        .lineLimit(1)
        .minimumScaleFactor(0.6)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

struct BeforeWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FieldbookBefore", provider: FieldbookProvider()) { BeforeView(entry: $0) }
            .configurationDisplayName("Before you knock")
            .description("What to ask about, who sent you, and what to look for.")
            .supportedFamilies([.systemMedium])
    }
}

struct BeforeView: View {
    let entry: FieldbookEntry

    private var next: LiveSnapshot.Stop? { entry.snapshot?.nextStop(at: entry.date)?.stop }

    var body: some View {
        WidgetSheet(entry: entry, symbol: "door.left.hand.closed", title: title, opens: Open.stop(next?.id)) { snapshot, colors in
            if let next {
                let notes = lines(next)
                if snapshot.isPrivate {
                    AllClear(title: "Notes are hidden", detail: "Open Fieldbook to read them. The widget keeps nothing about a person.", colors: colors)
                } else if notes.isEmpty {
                    AllClear(title: next.title, detail: "Nothing written down about them yet.", colors: colors)
                } else {
                    ForEach(Array(notes.enumerated()), id: \.offset) { at, note in
                        Spacer(minLength: 2)
                        Text(note)
                            .font(at == 0 ? .subheadline.weight(.semibold) : .subheadline)
                            .foregroundStyle(colors.ink)
                            .lineLimit(1)
                            .minimumScaleFactor(0.8)
                    }
                    Spacer(minLength: 2)
                }
            } else {
                AllClear(title: "Nothing booked", detail: "What you know about the next person shows here.", colors: colors)
            }
        }
    }

    private var title: String {
        guard let next else { return "Before you knock" }
        let who = next.name.isEmpty ? "the next stop" : next.name.firstWord
        return "Before \(who), \(next.time)"
    }

    private func lines(_ stop: LiveSnapshot.Stop) -> [String] {
        var all: [String] = []
        if let first = stop.ask.first { all.append("Ask about: \(first)") }
        all += stop.ask.dropFirst().prefix(1)
        if !stop.sponsor.isEmpty { all.append("Sponsor: \(stop.sponsor)") }
        if !stop.lookFor.isEmpty { all.append("Look for: \(stop.lookFor)") }
        return all
    }
}

struct WholeDayWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FieldbookWholeDay", provider: FieldbookProvider()) { WholeDayView(entry: $0) }
            .configurationDisplayName("Whole day")
            .description("Every stop today, with doors to try in between.")
            .supportedFamilies([.systemLarge])
    }
}

struct WholeDayView: View {
    /// As many as fit at the largest text size it allows.
    private static let fits = 8
    let entry: FieldbookEntry

    var body: some View {
        let title = entry.date.formatted(.dateTime.weekday(.abbreviated).month(.abbreviated).day())
        WidgetSheet(entry: entry, symbol: "calendar.day.timeline.left", title: title, opens: Open.url("field"), hasParts: true) { snapshot, colors in
            let stops = snapshot.day(at: entry.date)?.stops ?? []
            let shown = window(stops)
            if stops.isEmpty {
                NothingToday(title: "Nothing booked today", snapshot: snapshot, now: entry.date, colors: colors)
                Spacer(minLength: 0)
            } else {
                ForEach(shown) { stop in
                    VStack(spacing: 6) {
                        Rectangle()
                            .fill(colors.rule)
                            .frame(height: 1)
                        StopRow(stop: stop, now: entry.date, colors: colors)
                    }
                    .padding(.top, 6)
                }
                Spacer(minLength: 4)
                if shown.count < stops.count {
                    Text("\(stops.count - shown.count) more in Fieldbook")
                        .font(.footnote)
                        .foregroundStyle(colors.muted)
                }
            }
        }
    }

    /// On a long day the marked ones at the top make room first.
    private func window(_ stops: [LiveSnapshot.Stop]) -> [LiveSnapshot.Stop] {
        var skip = 0
        while stops.count - skip > Self.fits, stops[skip].isMarked { skip += 1 }
        return Array(stops.dropFirst(skip).prefix(Self.fits))
    }
}

struct WeekWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FieldbookWeek", provider: FieldbookProvider()) { WeekView(entry: $0) }
            .configurationDisplayName("Your week")
            .description("Met, closed and bb by day, and what is booked ahead.")
            .supportedFamilies([.systemLarge])
    }
}

struct WeekView: View {
    let entry: FieldbookEntry

    var body: some View {
        let isLast = entry.snapshot?.isThisWeek(at: entry.date) == false
        WidgetSheet(entry: entry, symbol: "chart.bar", title: isLast ? "Last week" : "This week", opens: Open.url("field")) { snapshot, colors in
            Grid(alignment: .trailing, horizontalSpacing: 12, verticalSpacing: 7) {
                GridRow {
                    Text("Day")
                        .gridColumnAlignment(.leading)
                    Text("Met")
                        .frame(maxWidth: .infinity, alignment: .trailing)
                    Text("Closed")
                        .frame(maxWidth: .infinity, alignment: .trailing)
                    Text("bb")
                        .frame(maxWidth: .infinity, alignment: .trailing)
                }
                .font(.footnote.weight(.semibold))
                .foregroundStyle(colors.muted)
                // Up to today. The days still to come would all be zeros.
                ForEach(snapshot.week.days.filter { $0.day <= entry.date }) { day in
                    WeekLine(name: day.day.weekday, met: day.met, closed: day.closed, bb: day.bb, weight: .regular, colors: colors)
                }
                Rectangle()
                    .fill(colors.rule)
                    .frame(height: 1)
                    .gridCellUnsizedAxes(.horizontal)
                WeekLine(name: "Total", met: snapshot.week.met, closed: snapshot.week.closed, bb: snapshot.week.bb, weight: .semibold, colors: colors)
            }
            .padding(.top, 10)
            Spacer(minLength: 4)
            Text("Booked ahead: \(snapshot.week.visitsAhead) \(snapshot.week.visitsAhead == 1 ? "visit" : "visits"), \(snapshot.week.virtualsAhead) virtual")
                .font(.footnote.weight(.semibold))
                .foregroundStyle(colors.blueDeep)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
        }
    }
}

private struct WeekLine: View {
    let name: String
    let met: Int
    let closed: Int
    let bb: Double
    let weight: Font.Weight
    let colors: Palette

    var body: some View {
        GridRow {
            Text(name)
                .font(.subheadline.weight(weight))
            Group {
                Text("\(met)")
                    .accessibilityLabel("\(met) met")
                Text("\(closed)")
                    .accessibilityLabel("\(closed) closed")
                Text(bb.tally)
                    .accessibilityLabel("\(bb.tally) bb")
            }
            .font(.system(.subheadline, design: .monospaced, weight: weight))
        }
        .foregroundStyle(colors.ink)
        .lineLimit(1)
        .minimumScaleFactor(0.7)
    }
}
