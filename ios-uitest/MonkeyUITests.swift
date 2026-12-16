import XCTest

/// Monkey-тест на настоящих касаниях iOS: случайные нажатия, двойные, долгие нажатия, перетаскивания и щипок по всему экрану,
/// повороты iPad и уход в фон. Падение приложения считается провалом.
/// Параметры (через переменные окружения TEST_RUNNER_…): MONKEY_EVENTS, MONKEY_SEED.
final class MonkeyUITests: XCTestCase {
    struct LCG: RandomNumberGenerator {
        var s: UInt64
        mutating func next() -> UInt64 { s = s &* 6364136223846793005 &+ 1442695040888963407; return s }
    }

    func testMonkey() throws {
        let env = ProcessInfo.processInfo.environment
        let events = Int(env["MONKEY_EVENTS"] ?? "") ?? 300
        let seed = UInt64(env["MONKEY_SEED"] ?? "") ?? 101
        var rng = LCG(s: seed)
        continueAfterFailure = true

        let app = XCUIApplication()
        app.launch()
        let isPad = UIDevice.current.userInterfaceIdiom == .pad
        var crashes = 0, done = 0, rotations = 0, backgrounds = 0
        let start = Date()
        print("MONKEY|start|events=\(events)|seed=\(seed)|pad=\(isPad)")

        for i in 0..<events {
            if app.state != .runningForeground {
                if app.state == .notRunning { crashes += 1; print("MONKEY|crash|at=\(i)") }
                app.launch()
            }
            let dx = Double.random(in: 0.02...0.98, using: &rng)
            let dy = Double.random(in: 0.04...0.98, using: &rng)
            let c = app.coordinate(withNormalizedOffset: CGVector(dx: dx, dy: dy))
            let k = Int.random(in: 0..<100, using: &rng)
            switch k {
            case 0..<70: c.tap()
            case 70..<80: c.doubleTap()
            case 80..<88: c.press(forDuration: 0.6)
            case 88..<96:
                let e = app.coordinate(withNormalizedOffset: CGVector(dx: Double.random(in: 0.05...0.95, using: &rng), dy: Double.random(in: 0.05...0.95, using: &rng)))
                c.press(forDuration: 0.05, thenDragTo: e)
            default: app.pinch(withScale: CGFloat.random(in: 0.6...2.0, using: &rng), velocity: 1.5)
            }
            done += 1
            if isPad && i % 60 == 59 {
                XCUIDevice.shared.orientation = [.landscapeLeft, .portrait, .landscapeRight, .portraitUpsideDown].randomElement(using: &rng)!
                rotations += 1
            }
            if i % 90 == 89 {
                XCUIDevice.shared.press(.home)
                sleep(1)
                app.activate()
                backgrounds += 1
            }
            if i % 25 == 0 { print("MONKEY|progress|\(i)/\(events)") }
        }
        XCUIDevice.shared.orientation = .portrait
        let secs = Int(Date().timeIntervalSince(start))
        print("MONKEY|done|events=\(done)|crashes=\(crashes)|rotations=\(rotations)|backgrounds=\(backgrounds)|secs=\(secs)|state=\(app.state.rawValue)")
        XCTAssertEqual(crashes, 0, "приложение падало во время Monkey")
        XCTAssertEqual(app.state, .runningForeground)
    }
}
