import SwiftUI
import WidgetKit

@main
struct FieldbookWidgetBundle: WidgetBundle {
    var body: some Widget {
        NextStopWidget()
        RouteLiveActivity()
    }
}
