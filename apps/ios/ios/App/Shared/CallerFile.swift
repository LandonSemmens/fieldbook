import Foundation

/// Who's calling: the list of numbers and names in the shared folder. The app writes it,
/// the caller part (FieldbookCallers) reads it when iPhone asks. Lines of text, not JSON, so tens of
/// thousands of numbers can be read a few at a time in the little memory iPhone gives that part.
///
///     v1<tab>stamp
///     12515550101<tab>Ann Test, Client
///
/// The order, the labels and the stamp are worked out and tested in packages/core/src/callers.ts.
enum CallerFile {
    enum Trouble: LocalizedError {
        case noSharedFolder

        var errorDescription: String? { "This install has no shared folder." }
    }

    /// Said instead of a name while a PIN is on.
    static let noName = "Fieldbook contact"
    /// Stands in for a stamp when an update went wrong and nobody knows what iPhone still has.
    static let unsure = "?"

    private static let tab = UInt8(ascii: "\t")
    private static let newline = UInt8(ascii: "\n")

    private static var list: URL? { AppGroup.folder?.appending(path: "callers.txt") }
    private static var receipt: URL? { AppGroup.folder?.appending(path: "callers-loaded.txt") }

    static var isSaved: Bool {
        guard let list else { return false }
        return FileManager.default.fileExists(atPath: list.path)
    }

    /// The stamp of the list iPhone last read. Nil when it has none.
    static var loaded: String? {
        guard let receipt else { return nil }
        return try? String(contentsOf: receipt, encoding: .utf8)
    }

    static func setLoaded(_ stamp: String?) {
        guard let receipt else { return }
        if let stamp {
            try? Data(stamp.utf8).write(to: receipt, options: .atomic)
        } else {
            try? FileManager.default.removeItem(at: receipt)
        }
    }

    /// False when names had to come out of what the page sent.
    static func write(_ text: String, names: Bool) throws -> Bool {
        guard var list else { throw Trouble.noSharedFolder }
        let safe = names ? text : withoutNames(text)
        try Data(safe.utf8).write(to: list, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        // The app makes it again whenever it is needed, so it stays out of phone backups.
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? list.setResourceValues(values)
        return safe == text
    }

    static func remove() throws {
        guard let list, isSaved else { return }
        try FileManager.default.removeItem(at: list)
    }

    private static func withoutNames(_ text: String) -> String {
        var safe = ""
        for (at, line) in text.split(separator: "\n").enumerated() {
            if at == 0 {
                safe += line
            } else if let number = line.split(separator: "\t").first {
                safe += "\(number)\t\(noName)"
            }
            safe += "\n"
        }
        return safe
    }

    /// Hands over each number and label in turn, holding only a few at once. Returns the list's stamp, or nil when there is no list.
    /// Not being able to look is an error, so the app hears about it instead of iPhone quietly naming nobody.
    static func read(_ each: (Int64, String) -> Void) throws -> String? {
        guard let list else { throw Trouble.noSharedFolder }
        guard isSaved else { return nil }
        let data = try Data(contentsOf: list, options: .mappedIfSafe)
        var stamp: String?
        var last: Int64 = 0
        var from = data.startIndex
        while from < data.endIndex {
            autoreleasepool {
                var left = 500
                while left > 0, from < data.endIndex {
                    left -= 1
                    let end = data[from...].firstIndex(of: newline) ?? data.endIndex
                    let line = data[from..<end]
                    from = end < data.endIndex ? data.index(after: end) : data.endIndex
                    guard let split = line.firstIndex(of: tab) else { continue }
                    let first = String(decoding: line[line.startIndex..<split], as: UTF8.self)
                    let rest = String(decoding: line[line.index(after: split)..<line.endIndex], as: UTF8.self)
                    if first == "v1" {
                        stamp = rest
                    } else if let number = Int64(first), number > last {
                        // One number out of order and iPhone turns down the whole list, so that one is skipped.
                        last = number
                        each(number, rest)
                    }
                }
            }
        }
        return stamp
    }
}
