import Capacitor
import UIKit

/// The bridge behind apps/ios/src/sheets.ts: gets a day sheet photo and the
/// copied question to the Claude or Gemini app, and the answer back.
@objc(FieldbookSheetsPlugin)
public class FieldbookSheetsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "FieldbookSheetsPlugin"
    public let jsName = "FieldbookSheets"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "copyText", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "paste", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "sharePhoto", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "savePhoto", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openGroupMe", returnType: CAPPluginReturnPromise)
    ]

    /// Fixed here, so the page can't open an address of its own. iPhone opens the
    /// app when it is installed and Safari when it isn't.
    private static let pages = [
        "claude": URL(string: "https://claude.ai/new")!,
        "gemini": URL(string: "https://gemini.google.com/app")!,
        "chatgpt": URL(string: "https://chatgpt.com/")!
    ]

    /// GroupMe has no published address. This one opens the app if it is installed.
    /// It is also listed under LSApplicationQueriesSchemes in Info.plist, which iPhone
    /// requires before an app may ask whether GroupMe is there.
    private static let groupMe = URL(string: "groupme://")!

    private var saving: CAPPluginCall?

    @objc func copyText(_ call: CAPPluginCall) {
        guard let text = call.getString("text") else {
            call.reject("Nothing to copy.")
            return
        }
        DispatchQueue.main.async {
            UIPasteboard.general.string = text
            call.resolve()
        }
    }

    /// iPhone asks him to allow the paste, once per tap.
    @objc func paste(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let text = UIPasteboard.general.string else {
                call.reject("Nothing was pasted.")
                return
            }
            call.resolve(["text": text])
        }
    }

    @objc func sharePhoto(_ call: CAPPluginCall) {
        guard let photo = jpeg(from: call) else { return }
        let file = FileManager.default.temporaryDirectory.appendingPathComponent("day-sheet.jpg")
        do {
            try photo.write(to: file, options: .atomic)
        } catch {
            call.reject("The photo could not be shared.")
            return
        }
        DispatchQueue.main.async {
            guard let screen = self.bridge?.viewController else {
                call.reject("The share list did not open.")
                return
            }
            let list = UIActivityViewController(activityItems: [file], applicationActivities: nil)
            // Only used on an iPad, which stops the app without it.
            list.popoverPresentationController?.sourceView = screen.view
            list.popoverPresentationController?.sourceRect = CGRect(x: screen.view.bounds.midX, y: screen.view.bounds.maxY, width: 0, height: 0)
            list.completionWithItemsHandler = { _, done, _, _ in
                try? FileManager.default.removeItem(at: file)
                call.resolve(["shared": done])
            }
            screen.present(list, animated: true)
        }
    }

    @objc func savePhoto(_ call: CAPPluginCall) {
        guard let photo = jpeg(from: call) else { return }
        guard let image = UIImage(data: photo) else {
            call.reject("The photo could not be saved.")
            return
        }
        DispatchQueue.main.async {
            self.saving = call
            UIImageWriteToSavedPhotosAlbum(image, self, #selector(self.saved(_:error:context:)), nil)
        }
    }

    @objc private func saved(_ image: UIImage, error: Error?, context: UnsafeRawPointer?) {
        if let error {
            saving?.reject(error.localizedDescription)
        } else {
            saving?.resolve()
        }
        saving = nil
    }

    @objc func open(_ call: CAPPluginCall) {
        guard let page = Self.pages[call.getString("app") ?? ""] else {
            call.reject("app must be claude, gemini or chatgpt")
            return
        }
        DispatchQueue.main.async {
            UIApplication.shared.open(page) { opened in
                if opened {
                    call.resolve()
                } else {
                    call.reject("It did not open.")
                }
            }
        }
    }

    /// Resolves `{ opened: false }` when GroupMe is not installed, so the page can say so.
    @objc func openGroupMe(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard UIApplication.shared.canOpenURL(Self.groupMe) else {
                call.resolve(["opened": false])
                return
            }
            UIApplication.shared.open(Self.groupMe) { opened in
                call.resolve(["opened": opened])
            }
        }
    }

    private func jpeg(from call: CAPPluginCall) -> Data? {
        guard let text = call.getString("photo"), let data = Data(base64Encoded: text) else {
            call.reject("No photo.")
            return nil
        }
        return data
    }
}
