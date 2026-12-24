import SwiftUI
import WidgetKit

// The eight small ones. One job each, and a tap anywhere opens the screen it is about.

struct NextStopWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FieldbookNextStop", provider: FieldbookProvider()) { NextStopView(entry: $0) }
            .configurationDisplayName("Next stop")
            .description("Where you go next and when to leave.")
            .supportedFamilies([.systemSmall])
    }
}

struct NextStopView: View {
    let entry: FieldbookEntry

    var body: some View {
        let next = entry.snapshot?.nextStop(at: entry.date)
        WidgetSheet(entry: entry, symbol: "car", title: "Next stop", opens: Open.stop(next?.stop.id)) { _, colors in
            if let next {
                BigFigure(text: next.stop.time, colors: colors)
                    .padding(.top, 4)
                    .accessibilityLabel(next.stop.spokenTime)
                Text(next.stop.title)
                    .font(.headline)
                    .foregroundStyle(colors.ink)
                    .lineLimit(1)
                Text(next.stop.detail)
                    .font(.footnote)
                    .foregroundStyle(colors.muted)
                    .lineLimit(1)
                Spacer(minLength: 4)
                LeaveLine(stop: next.stop, day: next.day, now: entry.date)
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(colors.blueDeep)
            } else {
                AllClear(title: "Nothing booked", detail: "for the next few days", colors: colors)
            }
        }
    }
}

struct CallbacksWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FieldbookCallbacks", provider: FieldbookProvider()) { CallbacksView(entry: $0) }
            .configurationDisplayName("Callbacks due")
            .description("Who to call back today, overdue ones too.")
            .supportedFamilies([.systemSmall])
    }
}

struct CallbacksView: View {
    let entry: FieldbookEntry

    var body: some View {
        WidgetSheet(entry: entry, symbol: "phone.arrow.down.left", title: "Callbacks", opens: Open.url("calls")) { snapshot, colors in
            let due = snapshot.day(at: entry.date)?.callbacks
            BigFigure(text: "\(due?.count ?? 0)", colors: colors)
                .padding(.top, 4)
            Text("due today")
                .font(.footnote)
                .foregroundStyle(colors.muted)
            Spacer(minLength: 4)
            if let due, due.count > 0 {
                // With names hidden the rows would only repeat the times, so it counts the overdue ones instead.
                if snapshot.isPrivate {
                    Text(due.overdue > 0 ? "\(due.overdue) overdue" : "None overdue")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(due.overdue > 0 ? colors.redDeep : colors.muted)
                } else {
                    ForEach(Array(due.rows.prefix(2).enumerated()), id: \.offset) { _, row in
                        CallbackLine(row: row, colors: colors)
                    }
                }
            } else {
                Text("All caught up")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(colors.muted)
            }
        }
    }
}

private struct CallbackLine: View {
    let row: LiveSnapshot.Callback
    let colors: Palette

    var body: some View {
        HStack(spacing: 4) {
            Text(row.name.firstWord)
                .fontWeight(.semibold)
                .foregroundStyle(colors.ink)
            Spacer(minLength: 2)
            Text(row.overdue ? "overdue" : row.at?.clock ?? "any time")
                .foregroundStyle(row.overdue ? colors.redDeep : colors.muted)
        }
        .font(.footnote)
        .lineLimit(1)
        .minimumScaleFactor(0.8)
    }
}

struct VirtualWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FieldbookVirtual", provider: FieldbookProvider()) { VirtualView(entry: $0) }
            .configurationDisplayName("Virtual calls")
            .description("Your next virtual. Tap to call.")
            .supportedFamilies([.systemSmall])
    }
}

struct VirtualView: View {
    let entry: FieldbookEntry

    var body: some View {
        let next = entry.snapshot?.nextVirtual(at: entry.date)
        WidgetSheet(entry: entry, symbol: "phone.connection", title: "Virtual", opens: next?.canCall == false ? Open.stop(next?.id) : Open.call(next?.id)) { _, colors in
            if let next {
                BigFigure(text: next.startsAt.clock, colors: colors)
                    .padding(.top, 4)
                Text(next.name.isEmpty ? "Presentation" : next.name)
                    .font(.headline)
                    .foregroundStyle(colors.ink)
                    .lineLimit(1)
                Text(when(next))
                    .font(.footnote)
                    .foregroundStyle(colors.muted)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                Spacer(minLength: 4)
                Text(next.canCall ? "Tap to call" : "Tap to open")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(colors.blueDeep)
            } else {
                AllClear(title: "None booked", detail: "Tap to schedule one", colors: colors)
            }
        }
    }

    private func when(_ next: LiveSnapshot.Virtual) -> String {
        let day = next.startsAt <= entry.date ? "Started" : next.startsAt.dayWord(from: entry.date).sentenceStart
        return "\(day), \(next.minutes) min"
    }
}

struct KnockingWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FieldbookKnocking", provider: FieldbookProvider()) { KnockingView(entry: $0) }
            .configurationDisplayName("Knocking today")
            .description("Doors, talked and booked.")
            .supportedFamilies([.systemSmall])
    }
}

struct KnockingView: View {
    let entry: FieldbookEntry

    var body: some View {
        WidgetSheet(entry: entry, symbol: "door.left.hand.closed", title: "Doors", opens: Open.url("knock")) { snapshot, colors in
            BigFigure(text: "\(snapshot.today.doors)", colors: colors)
                .padding(.top, 4)
            Text("knocked \(snapshot.countedOn(at: entry.date))")
                .font(.footnote)
                .foregroundStyle(colors.muted)
            Spacer(minLength: 4)
            FigureRow(label: "Talked", value: "\(snapshot.today.doorsTalked)", colors: colors)
            FigureRow(label: "Booked", value: "\(snapshot.today.doorsBooked)", colors: colors)
        }
    }
}

struct CheckinsWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FieldbookCheckins", provider: FieldbookProvider()) { CheckinsView(entry: $0) }
            .configurationDisplayName("1-year check-ins")
            .description("Who you met a year ago.")
            .supportedFamilies([.systemSmall])
    }
}

struct CheckinsView: View {
    let entry: FieldbookEntry

    var body: some View {
        WidgetSheet(entry: entry, symbol: "calendar", title: "1 year", opens: Open.url("leads/year")) { snapshot, colors in
            let due = snapshot.day(at: entry.date)?.checkins
            BigFigure(text: "\(due?.count ?? 0)", colors: colors)
                .padding(.top, 4)
            Text("to check in with")
                .font(.footnote)
                .foregroundStyle(colors.muted)
            Spacer(minLength: 4)
            ForEach(Array((due?.names ?? []).prefix(2).enumerated()), id: \.offset) { _, name in
                Text(name)
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(colors.ink)
                    .lineLimit(1)
            }
        }
    }
}

struct CallNumbersWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FieldbookCalls", provider: FieldbookProvider()) { CallNumbersView(entry: $0) }
            .configurationDisplayName("Call Clinic numbers")
            .description("Dials, talked and booked.")
            .supportedFamilies([.systemSmall])
    }
}

struct CallNumbersView: View {
    let entry: FieldbookEntry

    var body: some View {
        WidgetSheet(entry: entry, symbol: "phone", title: title, opens: Open.url("calls")) { snapshot, colors in
            Spacer(minLength: 4)
            FigureRow(label: "Dials", value: "\(snapshot.today.dials)", colors: colors)
            Spacer(minLength: 2)
            FigureRow(label: "Talked", value: "\(snapshot.today.talked)", colors: colors)
            Spacer(minLength: 2)
            FigureRow(label: "Booked", value: "\(snapshot.today.booked)", colors: colors)
            Spacer(minLength: 4)
        }
    }

    private var title: String {
        guard let snapshot = entry.snapshot else { return "Calls" }
        return "Calls \(snapshot.countedOn(at: entry.date))"
    }
}

struct FormsWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FieldbookForms", provider: FieldbookProvider()) { FormsView(entry: $0) }
            .configurationDisplayName("Forms to sign")
            .description("COD and OPAI forms still waiting.")
            .supportedFamilies([.systemSmall])
    }
}

struct FormsView: View {
    let entry: FieldbookEntry

    var body: some View {
        let first = entry.snapshot?.forms.rows.first
        WidgetSheet(entry: entry, symbol: "signature", title: "To sign", opens: Open.stop(first?.id)) { snapshot, colors in
            BigFigure(text: "\(snapshot.forms.count)", colors: colors)
                .padding(.top, 4)
            Text(snapshot.forms.count == 1 ? "form waiting" : "forms waiting")
                .font(.footnote)
                .foregroundStyle(colors.muted)
            Spacer(minLength: 4)
            if let first {
                if !first.name.isEmpty {
                    Text(first.name)
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(colors.ink)
                        .lineLimit(1)
                }
                Text(when(first))
                    .font(.footnote)
                    .foregroundStyle(colors.muted)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
        }
    }

    private func when(_ form: LiveSnapshot.Form) -> String {
        let kind = form.kind == "cod" ? "COD" : "OPAI"
        if form.day < Calendar.current.startOfDay(for: entry.date) { return "\(kind), from \(form.day.weekday)" }
        let day = form.day.dayWord(from: entry.date)
        guard let at = form.at else { return "\(kind), \(day)" }
        return "\(kind), \(at.clock) \(day)"
    }
}

struct RefreshWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FieldbookRefresh", provider: FieldbookProvider()) { RefreshView(entry: $0) }
            .configurationDisplayName("SideStore days left")
            .description("When Fieldbook needs a refresh in SideStore.")
            .supportedFamilies([.systemSmall])
    }
}

/// Needs no sign-in, so it draws its own paper.
struct RefreshView: View {
    @Environment(\.colorScheme) private var phone
    @Environment(\.widgetRenderingMode) private var mode
    @Environment(\.showsWidgetContainerBackground) private var onPaper
    let entry: FieldbookEntry

    var body: some View {
        let colors = Palette.pick(entry.file.theme, phone: phone, mode: mode, onPaper: onPaper)
        VStack(alignment: .leading, spacing: 0) {
            WidgetHeading(symbol: "arrow.clockwise", title: "Refresh", saved: nil, colors: colors)
            if let until = entry.file.signedUntil, until > entry.date {
                let days = daysLeft(until)
                BigFigure(text: days == 0 ? "Today" : "\(days)", colors: colors)
                    .padding(.top, 4)
                Text(days == 0 ? "is the last day" : days == 1 ? "day left" : "days left")
                    .font(.footnote)
                    .foregroundStyle(colors.muted)
                Spacer(minLength: 4)
                Text("Refresh by \(days == 0 ? until.clock : until.weekday)")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(days <= 1 ? colors.redDeep : colors.blueDeep)
            } else {
                AllClear(
                    title: "Check SideStore",
                    detail: entry.file.signedUntil == nil ? "Open Fieldbook once to start the count." : "Refreshed already? Tap here and say so.",
                    colors: colors
                )
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .accessibilityElement(children: .combine)
        .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
        .containerBackground(colors.paper, for: .widget)
        .widgetURL(Open.url("more/widgets"))
    }

    private func daysLeft(_ until: Date) -> Int {
        let calendar = Calendar.current
        return calendar.dateComponents([.day], from: calendar.startOfDay(for: entry.date), to: calendar.startOfDay(for: until)).day ?? 0
    }
}
