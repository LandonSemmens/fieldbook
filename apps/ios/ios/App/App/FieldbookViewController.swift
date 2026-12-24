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

/// Whether a PIN is on. The web app owns the PIN itself (packages/ui/src/lock.tsx); this only knows that there is one.
enum AppPin {
    static let key = "fieldbook.pin"
    static var isOn: Bool { UserDefaults.standard.bool(forKey: key) }
}

/// Capacitor's screen, plus Fieldbook's own plugin and colors.
class FieldbookViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(FieldbookLivePlugin())
        bridge?.registerPluginInstance(FieldbookSheetsPlugin())
        bridge?.registerPluginInstance(FieldbookDevicePlugin())
        bridge?.registerPluginInstance(FieldbookCallersPlugin())
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        applyTheme()
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(cover), name: UIApplication.willResignActiveNotification, object: nil)
        center.addObserver(self, selector: #selector(uncover), name: UIApplication.didBecomeActiveNotification, object: nil)
    }

    /// Over the page before iPhone takes its picture for the app switcher, while a PIN is on.
    private lazy var curtain: UIView = {
        let plain = UIView()
        plain.backgroundColor = AppTheme.ground
        plain.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        return plain
    }()

    @objc private func cover() {
        guard AppPin.isOn else { return }
        curtain.frame = view.bounds
        view.addSubview(curtain)
    }

    @objc private func uncover() {
        curtain.removeFromSuperview()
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
