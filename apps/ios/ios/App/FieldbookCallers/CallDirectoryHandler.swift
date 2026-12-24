import CallKit
import Foundation

/// iPhone runs this when the app asks it to, or when he turns on Fieldbook under Call Blocking & Identification,
/// and keeps its own copy of what it is given. It never runs during a call and never learns who called.
/// It only names numbers. It never blocks one.
final class CallDirectoryHandler: CXCallDirectoryProvider {
    override func beginRequest(with context: CXCallDirectoryExtensionContext) {
        context.delegate = self

        // The whole list every time. Patching the last one could leave behind the name of someone who was taken off.
        if context.isIncremental {
            context.removeAllIdentificationEntries()
        }
        do {
            let stamp = try CallerFile.read { number, label in
                context.addIdentificationEntry(withNextSequentialPhoneNumber: number, label: label)
            }
            CallerFile.setLoaded(stamp)
            context.completeRequest()
        } catch {
            context.cancelRequest(withError: error)
        }
    }
}

extension CallDirectoryHandler: CXCallDirectoryExtensionContextDelegate {
    func requestFailed(for extensionContext: CXCallDirectoryExtensionContext, withError error: Error) {
        // The app sees this, and tries again.
        CallerFile.setLoaded(CallerFile.unsure)
    }
}
