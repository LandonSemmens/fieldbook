import Capacitor
import UIKit

/// Light, Dark, or match the phone. The web app owns the choice (packages/ui/src/theme.ts);
/// the copy here colors the iPhone's own parts before the page has loaded.
enum AppTheme: String {
    case light, dark, system

    static let key = "fieldbook.theme"

    static var saved: AppTheme {
        AppTheme(rawValue: UserDefaults.standard.string(forKey: key) ?? "") ?? .light
    }

    var style: UIUserInterfaceStyle {
        switch self {
        case .light: return .light
        case .dark: return .dark
        case .system: return .unspecified
        }
    }

    /// --fb-paper in packages/ui/src/fieldbook.css.
    static let ground = UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 0x1B / 255, green: 0x19 / 255, blue: 0x16 / 255, alpha: 1)
            : UIColor(red: 0xF7 / 255, green: 0xF5 / 255, blue: 0xF0 / 255, alpha: 1)
    }
}

/// Capacitor's screen, plus Fieldbook's own plugin and colors.
class FieldbookViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(FieldbookLivePlugin())
        bridge?.registerPluginInstance(FieldbookSheetsPlugin())
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        applyTheme()
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        // The window exists only now, and the status bar takes its color from it.
        applyTheme()
    }

    func applyTheme() {
        let style = AppTheme.saved.style
        overrideUserInterfaceStyle = style
        view.window?.overrideUserInterfaceStyle = style
        view.backgroundColor = AppTheme.ground
        webView?.backgroundColor = AppTheme.ground
        webView?.scrollView.backgroundColor = AppTheme.ground
    }
}
