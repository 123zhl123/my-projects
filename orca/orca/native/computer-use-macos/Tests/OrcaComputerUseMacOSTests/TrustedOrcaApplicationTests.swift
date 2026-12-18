@testable import OrcaComputerUseMacOSCore
import XCTest

final class TrustedOrcaApplicationTests: XCTestCase {
    func testCodexWorkbenchIsTrusted() {
        XCTAssertTrue(TrustedOrcaApplication.isTrusted(bundleId: "local.codex.expression-client"))
    }

    func testExistingOrcaApplicationsRemainTrusted() {
        for bundleId in [
            "com.stablyai.orca", "com.stablyai.orca.dev", "com.stablyai.orca.dev.review", "com.github.Electron",
        ] {
            XCTAssertTrue(TrustedOrcaApplication.isTrusted(bundleId: bundleId), bundleId)
        }
    }

    func testOtherApplicationsAndLookalikeIdsAreRejected() {
        for bundleId in [
            "", "local.codex", "local.codex.expression-client.dev", "local.codex.expression-client.attacker",
            "local.codex.expression-client-evil", "LOCAL.CODEX.EXPRESSION-CLIENT", "com.stablyai.orca-evil",
            "com.stablyai.orca.devil", "com.github.Electron.attacker", "com.apple.finder",
        ] {
            XCTAssertFalse(TrustedOrcaApplication.isTrusted(bundleId: bundleId), bundleId)
        }
    }
}
