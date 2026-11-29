import Flutter
import Foundation
import WidgetKit

/// The app's side of the home-screen widget (`DemocracyWidget`).
///
/// Channel `democracy/home_widget`:
/// - `publish` `{districtId, baseUrl?, anonKey?, snapshot?}` → nil. Written to
///   the App Group's defaults, then every widget timeline is reloaded.
/// - `clear` → nil. The widget goes back to asking for a district.
///
/// Only the district id crosses over, never the address.
final class HomeWidgetPlugin: NSObject, FlutterPlugin {
  static let channelName = "democracy/home_widget"
  private static let appGroup = "group.com.democracy.kr"
  private static let keys = [
    "districtId": "widget.districtId",
    "baseUrl": "widget.baseUrl",
    "anonKey": "widget.anonKey",
    "snapshot": "widget.snapshot",
  ]

  static func register(with registrar: FlutterPluginRegistrar) {
    let channel = FlutterMethodChannel(name: channelName, binaryMessenger: registrar.messenger())
    registrar.addMethodCallDelegate(HomeWidgetPlugin(), channel: channel)
  }

  func handle(_ call: FlutterMethodCall, result: @escaping FlutterResult) {
    guard let defaults = UserDefaults(suiteName: Self.appGroup) else {
      result(FlutterError(code: "unavailable", message: "No App Group", details: nil))
      return
    }
    switch call.method {
    case "publish":
      let args = call.arguments as? [String: Any] ?? [:]
      let previous = defaults.string(forKey: "widget.districtId")
      for (arg, key) in Self.keys {
        if let value = args[arg] as? String { defaults.set(value, forKey: key) }
        else { defaults.removeObject(forKey: key) }
      }
      // A new district starts on its first meeting.
      if previous != args["districtId"] as? String { defaults.set(0, forKey: "widget.page") }
      WidgetCenter.shared.reloadAllTimelines()
      result(nil)
    case "clear":
      for key in Self.keys.values { defaults.removeObject(forKey: key) }
      defaults.removeObject(forKey: "widget.page")
      WidgetCenter.shared.reloadAllTimelines()
      result(nil)
    default:
      result(FlutterMethodNotImplemented)
    }
  }
}
