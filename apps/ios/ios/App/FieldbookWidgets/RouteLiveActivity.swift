import ActivityKit
import SwiftUI
import WidgetKit

/// Where the buttons go. For now they only open Fieldbook; Phase 5 makes them act.
private enum Open {
    static let directions = URL(string: "fieldbook://route/directions")!
    static let here = URL(string: "fieldbook://route/here")!
}

struct RouteLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: RouteActivityAttributes.self) { context in
            LockScreenCard(startedAt: context.attributes.startedAt, state: context.state)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    IslandPlace(next: context.state.next)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    IslandLeave(startedAt: context.attributes.startedAt, leaveAt: context.state.next.leaveAt)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    HStack(spacing: 8) {
                        CardButton(title: "Directions", url: Open.directions, fill: Island.time, words: .black)
                        CardButton(title: "I'm here", url: Open.here, fill: Island.quietFill, words: .white)
                    }
                    .padding(.top, 4)
                }
            } compactLeading: {
                IslandCar()
            } compactTrailing: {
                Countdown(from: context.attributes.startedAt, to: context.state.next.leaveAt)
                    .font(.system(.footnote, design: .monospaced, weight: .semibold))
                    .foregroundStyle(Island.time)
                    // A timer asks for all the width it can get; this keeps the island small.
                    .frame(maxWidth: 52)
            } minimal: {
                IslandCar()
            }
            .keylineTint(Island.time)
        }
    }
}

private struct IslandCar: View {
    var body: some View {
        Image(systemName: "car.fill")
            .foregroundStyle(Island.time)
            .accessibilityLabel("Next stop")
    }
}

private struct IslandPlace: View {
    let next: NextStop

    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(next.isPrivate ? "Next stop" : next.name)
                .font(.headline)
                .foregroundStyle(Color.white)
            Text(next.isPrivate ? "Open Fieldbook for who" : next.street)
                .font(.footnote)
                .foregroundStyle(Color.white.opacity(0.75))
        }
        .lineLimit(1)
        .padding(.leading, 4)
    }
}

private struct IslandLeave: View {
    let startedAt: Date
    let leaveAt: Date

    var body: some View {
        VStack(alignment: .trailing, spacing: 1) {
            Countdown(from: startedAt, to: leaveAt)
                .font(.system(.title3, design: .monospaced, weight: .semibold))
                .foregroundStyle(Island.time)
            Text("until you leave")
                .font(.caption)
                .foregroundStyle(Color.white.opacity(0.75))
        }
        .padding(.trailing, 4)
    }
}

/// "28:14", counting down to when he has to leave, then holding at 0:00.
private struct Countdown: View {
    let from: Date
    let to: Date

    var body: some View {
        Text(timerInterval: from...max(from, to), countsDown: true)
            .monospacedDigit()
            .multilineTextAlignment(.trailing)
    }
}

private struct CardButton: View {
    let title: LocalizedStringKey
    let url: URL
    let fill: Color
    let words: Color
    var edge: Color = .clear

    var body: some View {
        Link(destination: url) {
            Text(title)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(words)
                .frame(maxWidth: .infinity, minHeight: 44)
                .background(fill, in: RoundedRectangle(cornerRadius: 8))
                .overlay { RoundedRectangle(cornerRadius: 8).strokeBorder(edge) }
        }
    }
}

/// Paper card on the Lock Screen. With "Hide names when locked" on, it never shows who.
private struct LockScreenCard: View {
    @Environment(\.colorScheme) private var phone
    let startedAt: Date
    let state: RouteActivityAttributes.ContentState

    var body: some View {
        let colors = Palette.pick(state.theme, phone: phone)
        let next = state.next
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Next, \(next.startsAt, format: .dateTime.hour().minute())")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(colors.muted)
                    Text(next.isPrivate ? "Open Fieldbook for who" : state.hideNames ? next.street : next.name)
                        .font(.title3.bold())
                        .foregroundStyle(colors.ink)
                    Text("\(next.driveMin) min drive, \(next.stopsAfter) stops after")
                        .font(.footnote)
                        .foregroundStyle(colors.muted)
                }
                .lineLimit(1)
                Spacer(minLength: 8)
                VStack(alignment: .trailing, spacing: 2) {
                    Text("Leave in")
                        .font(.footnote)
                        .foregroundStyle(colors.muted)
                    Countdown(from: startedAt, to: next.leaveAt)
                        .font(.system(.title2, design: .monospaced, weight: .semibold))
                        .foregroundStyle(colors.blueDeep)
                        .frame(maxWidth: 96, alignment: .trailing)
                }
            }
            HStack(spacing: 8) {
                CardButton(title: "Directions", url: Open.directions, fill: colors.actionFill, words: colors.onFill)
                CardButton(title: "I'm here", url: Open.here, fill: colors.surface, words: colors.ink, edge: colors.edge)
            }
        }
        .padding(14)
        .activityBackgroundTint(colors.paper)
        .activitySystemActionForegroundColor(colors.ink)
    }
}
