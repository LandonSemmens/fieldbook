import SwiftUI
import WidgetKit

/// The app's own colors, same names and values as packages/ui/src/fieldbook.css.
/// Never pure black: dark is the same warm paper with the light off.
struct Palette {
    let paper: Color
    let surface: Color
    let ink: Color
    let muted: Color
    let blueDeep: Color
    let redDeep: Color
    let greenDeep: Color
    let rule: Color
    let edge: Color
    let actionFill: Color
    let onFill: Color

    static let light = Palette(
        paper: Color(hex: 0xF7F5F0),
        surface: Color(hex: 0xFFFFFF),
        ink: Color(hex: 0x1C2230),
        muted: Color(hex: 0x5E6573),
        blueDeep: Color(hex: 0x1F3A8C),
        redDeep: Color(hex: 0x8F2A1E),
        greenDeep: Color(hex: 0x1F5C39),
        rule: Color(hex: 0xE3DFD5),
        edge: Color(hex: 0x8C8678),
        actionFill: Color(hex: 0x2F4FB3),
        onFill: Color(hex: 0xFFFFFF)
    )

    static let dark = Palette(
        paper: Color(hex: 0x1B1916),
        surface: Color(hex: 0x27241F),
        ink: Color(hex: 0xF1ECE2),
        muted: Color(hex: 0xB5AE9F),
        blueDeep: Color(hex: 0xC6D3FD),
        redDeep: Color(hex: 0xF7B7AC),
        greenDeep: Color(hex: 0xAEE0C0),
        rule: Color(hex: 0x3B372F),
        edge: Color(hex: 0x8F8878),
        actionFill: Color(hex: 0x4A6AD6),
        onFill: Color(hex: 0xFFFFFF)
    )

    /// For a tinted or clear Home Screen. iPhone keeps only how solid each part is and
    /// picks the color itself, so a filled button would come out as a blank block.
    static let plain = Palette(
        paper: .clear,
        surface: .primary.opacity(0.12),
        ink: .primary,
        muted: .secondary,
        blueDeep: .primary,
        redDeep: .primary,
        greenDeep: .primary,
        rule: .primary.opacity(0.25),
        edge: .clear,
        actionFill: .primary.opacity(0.24),
        onFill: .primary
    )

    /// `theme` is his setting in the app; `phone` only counts for "system".
    static func pick(_ theme: String, phone: ColorScheme) -> Palette {
        switch theme {
        case "dark": return dark
        case "system": return phone == .dark ? dark : light
        default: return light
        }
    }

    /// `onPaper` is false where iPhone takes the paper away and leaves black, like StandBy on a charger.
    static func pick(_ theme: String, phone: ColorScheme, mode: WidgetRenderingMode, onPaper: Bool) -> Palette {
        guard mode == .fullColor else { return plain }
        return onPaper ? pick(theme, phone: phone) : dark
    }
}

/// For the Dynamic Island only, which iPhone always makes black.
enum Island {
    static let time = Color(hex: 0xA9BCF5)
    static let booked = Color(hex: 0x8FD3A8)
    static let quietFill = Color(hex: 0x2E2E30)
}

extension Color {
    init(hex: UInt32) {
        self.init(
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255
        )
    }
}
