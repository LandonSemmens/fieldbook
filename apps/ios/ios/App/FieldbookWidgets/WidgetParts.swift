import SwiftUI
import WidgetKit

/// The paper, the heading, and what to say when there is nothing to show. Most Home Screen widgets sit in one.
struct WidgetSheet<Content: View>: View {
    @Environment(\.colorScheme) private var phone
    @Environment(\.widgetRenderingMode) private var mode
    @Environment(\.showsWidgetContainerBackground) private var onPaper
    let entry: FieldbookEntry
    let symbol: String
    let title: String
    /// The screen a tap opens.
    let opens: URL
    /// Rows with their own link stay separate for VoiceOver.
    var hasParts = false
    @ViewBuilder let content: (LiveSnapshot, Palette) -> Content

    var body: some View {
        let colors = Palette.pick(entry.file.theme, phone: phone, mode: mode, onPaper: onPaper)
        VStack(alignment: .leading, spacing: 0) {
            WidgetHeading(symbol: symbol, title: title, saved: saved, colors: colors)
            if let snapshot = entry.snapshot {
                content(snapshot, colors)
            } else {
                NothingYet(savedAt: entry.file.snapshot?.savedAt, colors: colors)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .accessibilityElement(children: hasParts && entry.snapshot != nil ? .contain : .combine)
        // The widget itself can't grow. Past this size, words would be cut instead of read.
        .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
        .containerBackground(colors.paper, for: .widget)
        .widgetURL(opens)
    }

    private var saved: Date? {
        guard let snapshot = entry.snapshot, snapshot.age(at: entry.date) == .old else { return nil }
        return snapshot.savedAt
    }
}

struct WidgetHeading: View {
    let symbol: String
    let title: String
    /// Set when the app hasn't been opened today.
    let saved: Date?
    let colors: Palette

    var body: some View {
        HStack(spacing: 5) {
            Image(systemName: symbol)
                .accessibilityHidden(true)
            Text(title)
            Spacer(minLength: 2)
            if let saved {
                Text("From \(saved.weekday)")
                    .fontWeight(.regular)
                    .accessibilityLabel("Last updated \(saved.weekday). Open Fieldbook to update.")
            }
        }
        .font(.footnote.weight(.semibold))
        .foregroundStyle(colors.muted)
        .lineLimit(1)
        .minimumScaleFactor(0.75)
    }
}

/// Before anyone has signed in, and once the days it knows have run out.
struct NothingYet: View {
    let savedAt: Date?
    let colors: Palette

    var body: some View {
        AllClear(
            title: savedAt == nil ? "Open Fieldbook" : "Out of date",
            detail: savedAt == nil ? "Your day shows here after you sign in." : "Open Fieldbook to update.",
            colors: colors
        )
    }
}

/// Words in place of a number: nothing booked, or nothing known.
struct AllClear: View {
    let title: String
    let detail: String
    let colors: Palette

    var body: some View {
        Spacer(minLength: 4)
        Text(title)
            .font(.headline)
            .foregroundStyle(colors.ink)
        Text(detail)
            .font(.footnote)
            .foregroundStyle(colors.muted)
    }
}

/// The one number or time a small widget is about.
struct BigFigure: View {
    let text: String
    let colors: Palette

    var body: some View {
        Text(text)
            .font(.system(.title, design: .monospaced, weight: .semibold))
            .foregroundStyle(colors.ink)
            .lineLimit(1)
            .minimumScaleFactor(0.6)
            .widgetAccentable()
    }
}

/// "Dials  23"
struct FigureRow: View {
    let label: String
    let value: String
    let colors: Palette

    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(label)
                .foregroundStyle(colors.muted)
            Spacer(minLength: 4)
            Text(value)
                .font(.system(.body, design: .monospaced, weight: .semibold))
                .foregroundStyle(colors.ink)
        }
        .font(.subheadline)
        .lineLimit(1)
        .minimumScaleFactor(0.7)
        .accessibilityElement(children: .combine)
    }
}

/// "Leave 3:40", counting down in the last hour, then "Leave now". On a later day, which day.
struct LeaveLine: View {
    static let countdown: TimeInterval = 60 * 60

    let stop: LiveSnapshot.Stop
    let day: LiveSnapshot.Day
    let now: Date

    var body: some View {
        if day.start > now {
            Text(day.start.dayWord(from: now).sentenceStart)
        } else if let leaveAt = stop.leaveAt {
            if leaveAt <= now {
                Text("Leave now")
            } else if leaveAt.timeIntervalSince(now) <= Self.countdown {
                Text("Leave in \(Text(timerInterval: now...leaveAt, countsDown: true))")
            } else {
                Text("Leave \(leaveAt.clock)")
            }
        } else {
            Text("Today")
        }
    }
}

/// One booking on one line. Opens that stop.
struct StopRow: View {
    let stop: LiveSnapshot.Stop
    let now: Date
    let colors: Palette

    var body: some View {
        Link(destination: stop.isGap ? Open.url("knock") : Open.stop(stop.id)) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(stop.time)
                    .font(.system(.subheadline, design: .monospaced, weight: .semibold))
                    .foregroundStyle(colors.blueDeep)
                    .frame(minWidth: 48, alignment: .leading)
                    .accessibilityLabel(stop.spokenTime)
                Text(stop.title)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(stop.isGap || stop.isMarked ? colors.muted : colors.ink)
                    .layoutPriority(1)
                Spacer(minLength: 4)
                if let word = stop.stateWord(at: now) {
                    Text(word)
                        .foregroundStyle(tone(word))
                } else {
                    Text(stop.detail)
                        .foregroundStyle(colors.muted)
                }
            }
            .font(.footnote)
            .lineLimit(1)
            .minimumScaleFactor(0.8)
        }
        .accessibilityElement(children: .combine)
    }

    private func tone(_ word: String) -> Color {
        switch word {
        case "Done": return colors.greenDeep
        case "No show": return colors.redDeep
        default: return colors.blueDeep
        }
    }
}
