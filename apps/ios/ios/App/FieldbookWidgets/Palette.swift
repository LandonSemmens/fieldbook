import SwiftUI

/// The app's own colors, same names and values as packages/ui/src/fieldbook.css.
/// Never pure black: dark is the same warm paper with the light off.
struct Palette {
    let paper: Color
    let surface: Color
    let ink: Color
    let muted: Color
    let blueDeep: Color
    let edge: Color
    let actionFill: Color
    let onFill: Color

    static let light = Palette(
        paper: Color(hex: 0xF7F5F0),
        surface: Color(hex: 0xFFFFFF),
        ink: Color(hex: 0x1C2230),
        muted: Color(hex: 0x5E6573),
        blueDeep: Color(hex: 0x1F3A8C),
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
        edge: Color(hex: 0x8F8878),
        actionFill: Color(hex: 0x4A6AD6),
        onFill: Color(hex: 0xFFFFFF)
    )

    /// `theme` is his setting in the app; `phone` only counts for "system".
    static func pick(_ theme: String, phone: ColorScheme) -> Palette {
        switch theme {
        case "dark": return dark
        case "system": return phone == .dark ? dark : light
        default: return light
        }
    }
}

/// For the Dynamic Island only, which iPhone always makes black.
enum Island {
    static let time = Color(hex: 0xA9BCF5)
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
