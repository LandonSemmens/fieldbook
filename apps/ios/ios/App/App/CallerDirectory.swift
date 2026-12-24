import CallKit
import Foundation

/// The app's side of the caller part: is it there, is it switched on, and "read your list again".
enum CallerDirectory {
    enum Switch: String {
        case on, off, unknown
    }

    /// Read from the part itself, because SideStore gives it a new name when it signs. Nil when an install left it out.
    static let partID: String? = {
        guard let url = Bundle.main.builtInPlugInsURL?.appending(path: "FieldbookCallers.appex") else { return nil }
        return Bundle(url: url)?.bundleIdentifier
    }()

    /// iPhone's own switch, in its Settings.
    static func iphoneSwitch() async -> Switch {
        guard let partID else { return .unknown }
        return await withCheckedContinuation { done in
            CXCallDirectoryManager.sharedInstance.getEnabledStatusForExtension(withIdentifier: partID) { status, _ in
                switch status {
                case .enabled: done.resume(returning: .on)
                case .disabled: done.resume(returning: .off)
                default: done.resume(returning: .unknown)
                }
            }
        }
    }

    /// Has iPhone read the list again. Waits its turn when iPhone is still on the last one. Nil when it worked.
    static func reload() async -> Error? {
        guard let partID else { return nil }
        var problem: Error?
        for _ in 0..<5 {
            problem = await reloadOnce(partID)
            guard code(problem) == .currentlyLoading else { break }
            try? await Task.sleep(for: .seconds(2))
        }
        return problem
    }

    /// His switch in iPhone Settings is off. The list waits, and iPhone reads it when he turns it on.
    static func isSwitchedOff(_ problem: Error?) -> Bool {
        code(problem) == .extensionDisabled
    }

    static func openSettings() async throws {
        try await withCheckedThrowingContinuation { (done: CheckedContinuation<Void, Error>) in
            CXCallDirectoryManager.sharedInstance.openSettings { problem in
                if let problem {
                    done.resume(throwing: problem)
                } else {
                    done.resume()
                }
            }
        }
    }

    private static func reloadOnce(_ partID: String) async -> Error? {
        await withCheckedContinuation { done in
            CXCallDirectoryManager.sharedInstance.reloadExtension(withIdentifier: partID) { problem in
                done.resume(returning: problem)
            }
        }
    }

    private static func code(_ problem: Error?) -> CXErrorCodeCallDirectoryManagerError.Code? {
        (problem as? CXErrorCodeCallDirectoryManagerError)?.code
    }
}
