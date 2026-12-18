import AppKit
import ApplicationServices

struct Failure: Error, CustomStringConvertible { let description: String }
var submissionAttempted = false
func attr(_ element: AXUIElement, _ key: String) -> CFTypeRef? {
    var value: CFTypeRef?
    guard AXUIElementCopyAttributeValue(element, key as CFString, &value) == .success else { return nil }
    return value
}
func string(_ element: AXUIElement, _ key: String) -> String { attr(element, key) as? String ?? "" }
func walk(_ root: AXUIElement) -> [AXUIElement] {
    var queue: [(AXUIElement, Int)] = [(root, 0)]
    var seen = Set<CFHashCode>()
    var result: [AXUIElement] = []
    while !queue.isEmpty && result.count < 8000 {
        let (node, depth) = queue.removeFirst()
        guard depth < 50, seen.insert(CFHash(node)).inserted else { continue }
        result.append(node)
        queue += ((attr(node, kAXChildrenAttribute) as? [AXUIElement]) ?? []).map { ($0, depth + 1) }
    }
    return result
}
func normalizeToken(_ text: String) -> String {
    text.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
}
func selectorMatches(_ desc: String, query: String) -> Bool {
    let d = normalizeToken(desc), q = normalizeToken(query)
    return !q.isEmpty && (d == q || d.hasSuffix(" " + q) || d.hasSuffix(q) || d.contains(q))
}
func matchModelChoices(_ choices: [AXUIElement], query: String) -> [AXUIElement] {
    let q = normalizeToken(query)
    guard !q.isEmpty else { return [] }
    let exact = choices.filter { normalizeToken(string($0, kAXDescriptionAttribute)) == q }
    if !exact.isEmpty { return exact }
    let suffix = choices.filter {
        let d = normalizeToken(string($0, kAXDescriptionAttribute))
        return d.hasSuffix(" " + q) || d.hasSuffix(q)
    }
    if !suffix.isEmpty { return suffix }
    return choices.filter { normalizeToken(string($0, kAXDescriptionAttribute)).contains(q) }
}
func output(_ value: Any) throws {
    let data = try JSONSerialization.data(withJSONObject: value, options: [.sortedKeys])
    print(String(decoding: data, as: UTF8.self))
}
@MainActor func run() throws {
    guard AXIsProcessTrusted() else { throw Failure(description: "Accessibility permission required; no permission prompt was opened") }
    // An orphan helper may outlive the main process and its queue lease.
    let queue = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".orca/gemini-task-ui-queue")
    try FileManager.default.createDirectory(at: queue, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
    let lock = open(queue.appendingPathComponent("helper.lock").path, O_CREAT | O_RDWR | O_NOFOLLOW, 0o600)
    guard lock >= 0 else { throw Failure(description: "Cannot open Gemini UI lock") }
    defer { close(lock) }
    guard flock(lock, LOCK_EX) == 0 else { throw Failure(description: "Cannot lock Gemini UI") }
    let apps = NSRunningApplication.runningApplications(withBundleIdentifier: "com.google.GeminiMacOS")
    guard apps.count == 1 else { throw Failure(description: "Expected exactly one running Gemini process") }
    let app = apps[0]
    let root = AXUIElementCreateApplication(app.processIdentifier)
    AXUIElementSetMessagingTimeout(root, 3)
    let windows = attr(root, kAXWindowsAttribute) as? [AXUIElement] ?? []
    let command = CommandLine.arguments.dropFirst().first ?? "inspect"
    if command == "inspect" {
        try output(["pid": Int(app.processIdentifier), "windows": windows.map { window in
            ["title": string(window, kAXTitleAttribute), "elements": walk(window).enumerated().map { index, node in
                ["index": index, "role": string(node, kAXRoleAttribute), "title": string(node, kAXTitleAttribute),
                 "description": string(node, kAXDescriptionAttribute), "identifier": string(node, kAXIdentifierAttribute),
                 "value": string(node, kAXValueAttribute)] as [String: Any]
            }] as [String: Any]
        }] as [String: Any])
        return
    }
    guard ["send", "configure", "cancel"].contains(command) else { throw Failure(description: "Use inspect, configure, send or cancel") }
    let input = try JSONSerialization.jsonObject(with: FileHandle.standardInput.readDataToEndOfFile()) as? [String: String]
    guard let title = input?["windowTitle"], let folder = input?["folderName"] else { throw Failure(description: "windowTitle and folderName required on stdin") }
    let allowForeground = input?["allowForeground"] == "true"
    if allowForeground && command != "cancel" {
        app.activate(options: [.activateIgnoringOtherApps])
        for extra in windows where string(extra, kAXTitleAttribute) == "用量限额" {
            if let button = attr(extra, kAXCloseButtonAttribute), CFGetTypeID(button) == AXUIElementGetTypeID() {
                _ = AXUIElementPerformAction(unsafeBitCast(button, to: AXUIElement.self), kAXPressAction as CFString)
            }
        }
        Thread.sleep(forTimeInterval: 0.3)
    }
    var matches = windows.filter { string($0, kAXTitleAttribute) == title }
    if matches.isEmpty && command != "cancel" {
        let taskTitle = String(title.dropFirst("Gemini - ".count))
        let tasks = windows.flatMap { walk($0) }.filter {
            string($0, kAXIdentifierAttribute).hasPrefix("sidebar.conversation.") && string($0, kAXDescriptionAttribute) == taskTitle
        }
        guard tasks.count == 1 else { throw Failure(description: "Bound Task is not uniquely reachable in sidebar") }
        _ = AXUIElementPerformAction(tasks[0], kAXPressAction as CFString)
        for _ in 0..<50 {
            matches = (attr(root, kAXWindowsAttribute) as? [AXUIElement] ?? []).filter { string($0, kAXTitleAttribute) == title }
            if matches.count == 1 { break }
            Thread.sleep(forTimeInterval: 0.1)
        }
    }
    guard matches.count == 1 else { throw Failure(description: "Bound Task window not uniquely open") }
    let window = matches[0]
    let nodes = walk(window)
    guard nodes.contains(where: { string($0, kAXRoleAttribute) == kAXButtonRole && string($0, kAXDescriptionAttribute) == folder }) else { throw Failure(description: "Expected attached folder not present; refusing non-Task delivery") }
    if command == "cancel" {
        guard let expected = input?["text"], nodes.filter({ string($0, kAXRoleAttribute) == "AXHeading" }).last.map({ string($0, kAXDescriptionAttribute) }) == expected else { throw Failure(description: "Latest user turn does not prove ownership; cancellation withheld") }
        let stops = nodes.filter { string($0, kAXIdentifierAttribute) == "stop_button" && (attr($0, kAXEnabledAttribute) as? Bool) == true }
        guard stops.count == 1 else { throw Failure(description: "No unique active turn to cancel") }
        submissionAttempted = true
        guard AXUIElementPerformAction(stops[0], kAXPressAction as CFString) == .success else { throw Failure(description: "Cancellation acknowledgement unknown") }
        try output(["cancelRequested": true, "executionStopped": false])
        return
    }
    guard !nodes.contains(where: { string($0, kAXIdentifierAttribute) == "stop_button" }) else { throw Failure(description: "Task is already running; no instruction sent") }
    let rawModel = (input?["model"] ?? "carbon").trimmingCharacters(in: .whitespacesAndNewlines)
    let requestedModel = rawModel.isEmpty ? "carbon" : rawModel
    let keepCurrentModel = requestedModel.lowercased() == "current"
    var selectedModelDesc = ""
    if keepCurrentModel {
        let currentSelector = nodes.first(where: { string($0, kAXIdentifierAttribute) == "tab_stop_model_selector" })
        selectedModelDesc = currentSelector.map { string($0, kAXDescriptionAttribute) } ?? ""
        if command == "configure" {
            try output(["model": "current", "selectedModel": selectedModelDesc, "requestedEffort": "high", "effortVerified": false,
                        "detail": "Kept current Gemini model; independent High control is not required by policy."])
            return
        }
    } else {
        let alreadySelected = nodes.first(where: {
            string($0, kAXIdentifierAttribute) == "tab_stop_model_selector" && selectorMatches(string($0, kAXDescriptionAttribute), query: requestedModel)
        })
        if command == "configure" || alreadySelected == nil {
            let selectors = nodes.filter { string($0, kAXIdentifierAttribute) == "tab_stop_model_selector" }
            guard selectors.count == 1 else { throw Failure(description: "Model selector unavailable") }
            let existingChoices = walk(root).filter { string($0, kAXRoleAttribute) == "AXPopover" }.flatMap { walk($0) }.filter {
                string($0, kAXRoleAttribute) == kAXButtonRole && !string($0, kAXDescriptionAttribute).trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            }
            if existingChoices.isEmpty {
                _ = AXUIElementPerformAction(selectors[0], kAXPressAction as CFString)
            }
            var choices: [AXUIElement] = []
            for _ in 0..<30 {
                choices = walk(root).filter { string($0, kAXRoleAttribute) == "AXPopover" }.flatMap { walk($0) }.filter {
                    string($0, kAXRoleAttribute) == kAXButtonRole && !string($0, kAXDescriptionAttribute).trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                }
                if !matchModelChoices(choices, query: requestedModel).isEmpty { break }
                Thread.sleep(forTimeInterval: 0.1)
            }
            let availableNames = choices.map { string($0, kAXDescriptionAttribute) }
            let matched = matchModelChoices(choices, query: requestedModel)
            if matched.isEmpty {
                throw Failure(description: "Model \"\(requestedModel)\" not found in Gemini menu. Available: \(availableNames.joined(separator: ", "))")
            }
            if matched.count > 1 {
                let ambiguous = matched.map { string($0, kAXDescriptionAttribute) }.joined(separator: ", ")
                throw Failure(description: "Model \"\(requestedModel)\" is ambiguous; matched: \(ambiguous)")
            }
            selectedModelDesc = string(matched[0], kAXDescriptionAttribute)
            _ = AXUIElementPerformAction(matched[0], kAXPressAction as CFString)
            Thread.sleep(forTimeInterval: 0.2)
            if command == "configure" {
                try output(["model": requestedModel, "selectedModel": selectedModelDesc, "requestedEffort": "high", "effortVerified": false,
                            "availableModelChoices": availableNames,
                            "detail": "\(selectedModelDesc) selected; independent High control is not required by policy."])
                return
            }
        } else {
            selectedModelDesc = alreadySelected.map { string($0, kAXDescriptionAttribute) } ?? ""
        }
        guard let confirmed = walk(window).first(where: {
            string($0, kAXIdentifierAttribute) == "tab_stop_model_selector" && selectorMatches(string($0, kAXDescriptionAttribute), query: requestedModel)
        }) else { throw Failure(description: "Model selection \"\(requestedModel)\" did not persist") }
        selectedModelDesc = string(confirmed, kAXDescriptionAttribute)
    }
    guard let text = input?["text"], !text.isEmpty else { throw Failure(description: "text required on stdin") }
    let composers = walk(window).filter {
        var settable = DarwinBoolean(false)
        return string($0, kAXRoleAttribute) == kAXTextAreaRole &&
            AXUIElementIsAttributeSettable($0, kAXValueAttribute as CFString, &settable) == .success && settable.boolValue
    }
    guard composers.count == 1 else { throw Failure(description: "Expected one enabled Task composer") }
    let composer = composers[0]
    guard string(composer, kAXValueAttribute).isEmpty else { throw Failure(description: "Composer contains an unsent draft") }
    guard AXUIElementSetAttributeValue(composer, kAXValueAttribute as CFString, text as CFString) == .success,
          string(composer, kAXValueAttribute) == text else { throw Failure(description: "AX composer write/readback failed") }
    var send: [AXUIElement] = []
    for _ in 0..<20 {
        send = walk(window).filter {
        string($0, kAXRoleAttribute) == kAXButtonRole &&
        string($0, kAXIdentifierAttribute) == "send_button" &&
        (attr($0, kAXEnabledAttribute) as? Bool) == true
        }
        if send.count == 1 { break }
        Thread.sleep(forTimeInterval: 0.1)
    }
    guard send.count == 1 else { throw Failure(description: "Send button unavailable or ambiguous; draft left in place") }
    submissionAttempted = true
    guard AXUIElementPerformAction(send[0], kAXPressAction as CFString) == .success else { throw Failure(description: "AXPress failed; delivery uncertain") }
    try output(["accepted": true, "pid": Int(app.processIdentifier), "windowTitle": title, "model": requestedModel, "selectedModel": selectedModelDesc, "effortVerified": false])
}
do { try run() } catch {
    let failure = ["code": submissionAttempted ? "delivery_uncertain" : "not_sent", "message": String(describing: error)]
    if let data = try? JSONSerialization.data(withJSONObject: failure) { FileHandle.standardError.write(data) }
    exit(1)
}
