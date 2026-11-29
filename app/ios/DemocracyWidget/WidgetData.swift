import Foundation

/// What the app and the widget share, in the App Group's defaults.
///
/// The app writes it through `HomeWidgetPlugin` (channel `democracy/home_widget`)
/// whenever the reader's district changes. Only the district id is here, never
/// the address. `baseUrl` and `anonKey` are set in a build with a BFF; the anon
/// key is the public one the app itself ships with.
enum WidgetShared {
  static let appGroup = "group.com.democracy.kr"
  static let kind = "DemocracyWidget"

  enum Key {
    static let districtId = "widget.districtId"
    static let baseUrl = "widget.baseUrl"
    static let anonKey = "widget.anonKey"
    static let snapshot = "widget.snapshot"
    static let page = "widget.page"
  }

  static var defaults: UserDefaults? { UserDefaults(suiteName: appGroup) }
}

/// GET /districts/{id}/widget, inside the BFF's `{servedAt, data}` envelope.
struct WidgetSnapshot: Codable, Equatable {
  struct PartyInfo: Codable, Equatable {
    let name: String
    let color: String?
    let side: String?
  }

  struct Member: Codable, Equatable {
    let name: String
    let party: String?
    let partyInfo: PartyInfo?
  }

  struct Meeting: Codable, Equatable, Identifiable {
    let id: String
    let kind: String
    let title: String
    let date: String
    let time: String?
    let meeting: String?
    let committee: String?

    /// What the meeting is, in words: "본회의", "행정안전위원회 전체회의".
    var label: String {
      switch kind {
      case "위원회":
        guard let committee else { return title }
        if let meeting, meeting != committee { return "\(committee) \(meeting)" }
        return committee
      case "전원위":
        return "전원위원회"
      default:
        return "본회의"
      }
    }
  }

  struct Vote: Codable, Equatable {
    let billName: String
    let result: String
    let votedOn: String
    let billUrl: String
  }

  struct Source: Codable, Equatable {
    let sourceUrl: String
    let fetchedAt: String
  }

  let member: Member
  let next: [Meeting]
  let scheduleSource: Source?
  let lastVote: Vote?
  let voteSource: Source?
}

private struct Envelope: Decodable {
  let data: WidgetSnapshot
}

enum WidgetFetch {
  /// The widget's own call. Nil when the app has not told it where the BFF is
  /// (a fixture build) or the call fails; the caller falls back to the snapshot.
  static func live(districtId: String, defaults: UserDefaults) async -> WidgetSnapshot? {
    guard
      let base = defaults.string(forKey: WidgetShared.Key.baseUrl),
      let anonKey = defaults.string(forKey: WidgetShared.Key.anonKey),
      let id = districtId.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed),
      let url = URL(string: "\(base.trimmingCharacters(in: CharacterSet(charactersIn: "/")))/districts/\(id)/widget")
    else { return nil }
    var request = URLRequest(url: url, timeoutInterval: 15)
    request.setValue(anonKey, forHTTPHeaderField: "apikey")
    request.setValue("Bearer \(anonKey)", forHTTPHeaderField: "Authorization")
    do {
      let (body, response) = try await URLSession.shared.data(for: request)
      guard (response as? HTTPURLResponse)?.statusCode == 200 else { return nil }
      let snapshot = try JSONDecoder().decode(Envelope.self, from: body).data
      // Kept as the snapshot, so a later failed call still has this to show.
      if let text = String(data: try JSONEncoder().encode(snapshot), encoding: .utf8) {
        defaults.set(text, forKey: WidgetShared.Key.snapshot)
      }
      return snapshot
    } catch {
      return nil
    }
  }

  static func stored(defaults: UserDefaults) -> WidgetSnapshot? {
    guard let text = defaults.string(forKey: WidgetShared.Key.snapshot),
      let data = text.data(using: .utf8)
    else { return nil }
    return try? JSONDecoder().decode(WidgetSnapshot.self, from: data)
  }
}

/// Dates as the app writes them: KST calendar days, Korean labels.
enum WidgetDates {
  private static let weekdays = ["일", "월", "화", "수", "목", "금", "토"]

  private static let calendar: Calendar = {
    var c = Calendar(identifier: .gregorian)
    c.timeZone = TimeZone(identifier: "Asia/Seoul")!
    return c
  }()

  private static func parts(_ iso: String) -> (Int, Int, Int)? {
    let p = iso.split(separator: "-").compactMap { Int($0) }
    return p.count == 3 ? (p[0], p[1], p[2]) : nil
  }

  /// "7월 31일 (금)"
  static func day(_ iso: String) -> String {
    guard let (y, m, d) = parts(iso),
      let date = calendar.date(from: DateComponents(year: y, month: m, day: d))
    else { return iso }
    let w = weekdays[calendar.component(.weekday, from: date) - 1]
    return "\(m)월 \(d)일 (\(w))"
  }

  /// "7/31"
  static func short(_ iso: String) -> String {
    guard let (_, m, d) = parts(iso) else { return iso }
    return "\(m)/\(d)"
  }

  /// "7월 30일 기준", from an ISO instant, in KST.
  static func asOf(_ instant: String) -> String? {
    let f = ISO8601DateFormatter()
    f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    let date = f.date(from: instant) ?? ISO8601DateFormatter().date(from: instant)
    guard let date else { return nil }
    let c = calendar.dateComponents([.month, .day], from: date)
    return "\(c.month!)월 \(c.day!)일 기준"
  }
}
