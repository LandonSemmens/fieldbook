import AppIntents
import SwiftUI
import WidgetKit

// Four for Control Center, the Lock Screen's corner buttons and the Action button.

@available(iOS 18.0, *)
struct StartKnockingControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "FieldbookStartKnocking") {
            ControlWidgetButton(action: StartKnockingIntent()) {
                Label("Start knocking", systemImage: "door.left.hand.closed")
            }
        }
        .displayName("Start knocking")
        .description("Opens the next door and puts up the knocking card.")
    }
}

@available(iOS 18.0, *)
struct NewCallControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "FieldbookNewCall") {
            ControlWidgetButton(action: NewCallIntent()) {
                Label("New call", systemImage: "phone")
            }
        }
        .displayName("New call")
        .description("Opens a blank call.")
    }
}

@available(iOS 18.0, *)
struct CopyLastMessageControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "FieldbookCopyLast") {
            ControlWidgetButton(action: CopyLastMessageIntent()) {
                Label("Copy last message", systemImage: "doc.on.doc")
            }
        }
        .displayName("Copy last message")
        .description("Copies your last message for the group. You paste and send it.")
    }
}

@available(iOS 18.0, *)
struct StartRouteControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "FieldbookStartRoute") {
            ControlWidgetButton(action: StartRouteIntent()) {
                Label("Start route", systemImage: "car")
            }
        }
        .displayName("Start route")
        .description("Starts today's route and puts up the live card.")
    }
}
