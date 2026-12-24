import SwiftUI
import WidgetKit

/// 24 widgets and the live card, all in this one extension: each extension would use
/// up another of the 10 App IDs a week. A bundle takes only so many, so they sit in groups.
@main
struct FieldbookWidgetBundle: WidgetBundle {
    var body: some Widget {
        HomeSmallWidgets().body
        HomeLargerWidgets().body
        LockScreenWidgets().body
        LiveCardWidget()
        if #available(iOS 18.0, *) {
            FieldbookControls().body
        }
    }
}

struct HomeSmallWidgets: WidgetBundle {
    var body: some Widget {
        NextStopWidget()
        CallbacksWidget()
        VirtualWidget()
        KnockingWidget()
        CheckinsWidget()
        CallNumbersWidget()
        FormsWidget()
        RefreshWidget()
    }
}

struct HomeLargerWidgets: WidgetBundle {
    var body: some Widget {
        NextThreeWidget()
        QuickButtonsWidget()
        SignedWidget()
        BeforeWidget()
        WholeDayWidget()
        WeekWidget()
    }
}

struct LockScreenWidgets: WidgetBundle {
    var body: some Widget {
        LockStopsWidget()
        LockCallbacksWidget()
        LockNextStopWidget()
        LockVirtualWidget()
        LockKnockingWidget()
        LockLineWidget()
    }
}

@available(iOS 18.0, *)
struct FieldbookControls: WidgetBundle {
    var body: some Widget {
        StartKnockingControl()
        NewCallControl()
        CopyLastMessageControl()
        StartRouteControl()
    }
}
