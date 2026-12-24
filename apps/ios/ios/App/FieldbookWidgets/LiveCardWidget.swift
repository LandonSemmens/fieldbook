import ActivityKit
import SwiftUI
import WidgetKit

/// The live card and the Dynamic Island. iPhone has one switch for the two.
struct LiveCardWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: FieldActivityAttributes.self) { context in
            LockScreenCard(words: CardWords(context.state, isStale: context.isStale), theme: context.state.theme)
                .widgetURL(Open.home(context.state.card))
        } dynamicIsland: { context in
            let words = CardWords(context.state, isStale: context.isStale)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    IslandWho(words: words)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    CardFigure(side: words.side, size: .title3, tint: Island.time, muted: .white.opacity(0.75), labelBelow: true)
                        .padding(.trailing, 4)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    HStack(spacing: 8) {
                        ForEach(words.buttons) { button in
                            let isFirst = button.id == words.buttons.first?.id
                            CardButton(button: button, fill: isFirst ? Island.time : Island.quietFill, ink: isFirst ? .black : .white, edge: .clear)
                        }
                    }
                    .padding(.top, 4)
                }
            } compactLeading: {
                IslandMark(words: words)
            } compactTrailing: {
                CompactFigure(side: words.side)
            } minimal: {
                IslandMark(words: words)
            }
            .keylineTint(Island.time)
            .widgetURL(Open.home(context.state.card))
        }
    }
}

private extension Open {
    /// Where a tap beside the buttons goes.
    static func home(_ card: FieldCard) -> URL {
        card.kind == "knock" ? url("knock") : stop(card.stopId)
    }
}

private struct IslandMark: View {
    let words: CardWords

    var body: some View {
        Image(systemName: words.symbol)
            .foregroundStyle(words.isVirtual ? Island.booked : Island.time)
            .accessibilityLabel(words.spoken)
    }
}

private struct IslandWho: View {
    let words: CardWords

    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(words.islandName)
                .font(.headline)
                .foregroundStyle(.white)
            Text(words.islandDetail)
                .font(.footnote)
                .foregroundStyle(.white.opacity(0.75))
        }
        .lineLimit(1)
        .minimumScaleFactor(0.8)
        .padding(.leading, 4)
        .accessibilityElement(children: .combine)
    }
}

/// The island's right side while it is small: "28:14", "18", or "Now".
private struct CompactFigure: View {
    let side: CardWords.Side

    var body: some View {
        Group {
            switch side {
            case let .until(date, _):
                RunningClock(from: .now, to: date, down: true)
            case let .since(date, _):
                RunningClock(from: date, to: date.addingTimeInterval(8 * 60 * 60), down: false)
            case let .number(count, _):
                Text("\(count)")
            case let .words(text, _):
                Text(text)
            }
        }
        .font(.system(.footnote, design: .monospaced, weight: .semibold))
        .foregroundStyle(Island.time)
        .lineLimit(1)
        .minimumScaleFactor(0.7)
        // A clock asks for all the width it can get; this keeps the island small.
        .frame(maxWidth: 52)
    }
}

/// A number with its label over it, or under it in the island.
private struct CardFigure: View {
    let side: CardWords.Side
    let size: Font.TextStyle
    let tint: Color
    let muted: Color
    let labelBelow: Bool

    var body: some View {
        VStack(alignment: .trailing, spacing: 1) {
            if !labelBelow { caption }
            figure
                .font(.system(size, design: .monospaced, weight: .semibold))
                .foregroundStyle(tint)
            if labelBelow { caption }
        }
        .lineLimit(1)
        .minimumScaleFactor(0.7)
        .frame(maxWidth: 116, alignment: .trailing)
        .accessibilityElement(children: .combine)
    }

    private var caption: some View {
        Text(label)
            .font(.caption)
            .foregroundStyle(muted)
    }

    private var label: String {
        switch side {
        case let .until(_, label), let .since(_, label): return label
        case let .number(_, label): return label
        case let .words(_, label): return label
        }
    }

    @ViewBuilder private var figure: some View {
        switch side {
        case let .until(date, _):
            RunningClock(from: .now, to: date, down: true)
        case let .since(date, _):
            RunningClock(from: date, to: date.addingTimeInterval(8 * 60 * 60), down: false)
        case let .number(count, _):
            Text("\(count)")
        case let .words(text, _):
            Text(text)
        }
    }
}

/// iPhone moves this one by itself. Down, it stops at 0:00.
private struct RunningClock: View {
    let from: Date
    let to: Date
    let down: Bool

    var body: some View {
        Text(timerInterval: from...max(from, to), countsDown: down)
            .monospacedDigit()
            .multilineTextAlignment(.trailing)
    }
}

private struct CardButton: View {
    let button: CardButtonWords
    let fill: Color
    let ink: Color
    let edge: Color

    var body: some View {
        Link(destination: button.opens) {
            Label(button.title, systemImage: button.symbol)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(ink)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
                .padding(.horizontal, 8)
                .frame(maxWidth: .infinity, minHeight: 44)
                .background(fill, in: RoundedRectangle(cornerRadius: 8))
                .overlay { RoundedRectangle(cornerRadius: 8).strokeBorder(edge) }
        }
    }
}

/// Paper card on the Lock Screen. With "Hide names" on, it never shows who.
private struct LockScreenCard: View {
    @Environment(\.colorScheme) private var phone
    let words: CardWords
    let theme: String

    var body: some View {
        let colors = Palette.pick(theme, phone: phone)
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(words.title)
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(colors.muted)
                    Text(words.lockName)
                        .font(.title3.bold())
                        .foregroundStyle(colors.ink)
                    Text(words.lockDetail)
                        .font(.footnote)
                        .foregroundStyle(colors.muted)
                }
                .lineLimit(1)
                .minimumScaleFactor(0.8)
                .accessibilityElement(children: .combine)
                Spacer(minLength: 8)
                CardFigure(side: words.side, size: .title2, tint: colors.blueDeep, muted: colors.muted, labelBelow: words.countsThings)
            }
            HStack(spacing: 8) {
                ForEach(words.buttons) { button in
                    let isFirst = button.id == words.buttons.first?.id
                    CardButton(button: button, fill: isFirst ? colors.actionFill : colors.surface, ink: isFirst ? colors.onFill : colors.ink, edge: isFirst ? .clear : colors.edge)
                }
            }
        }
        .padding(14)
        // iPhone cuts the card off at a fixed height, so it stops growing before the buttons would go.
        .dynamicTypeSize(...DynamicTypeSize.xLarge)
        .activityBackgroundTint(colors.paper)
        .activitySystemActionForegroundColor(colors.ink)
    }
}

private extension CardWords {
    /// "18" over "doors, 2 booked". A time has its label on top instead.
    var countsThings: Bool {
        if case .number = side { return true }
        return false
    }
}
