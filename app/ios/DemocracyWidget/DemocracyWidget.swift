import AppIntents
import SwiftUI
import WidgetKit

// The home-screen and Lock Screen widget: the member's next meetings and their
// latest plenary vote. Records only, in words; a party is its name with its
// colour beside it, never the colour alone. No portrait.

struct WidgetEntry: TimelineEntry {
  let date: Date
  /// Nil when the app has not been told a district yet.
  let snapshot: WidgetSnapshot?
  /// Which of the next meetings the small widget shows (the arrow cycles it).
  let page: Int
}

struct Provider: TimelineProvider {
  func placeholder(in context: Context) -> WidgetEntry {
    WidgetEntry(date: .now, snapshot: .sample, page: 0)
  }

  func getSnapshot(in context: Context, completion: @escaping (WidgetEntry) -> Void) {
    if context.isPreview {
      completion(placeholder(in: context))
      return
    }
    let defaults = WidgetShared.defaults
    completion(
      WidgetEntry(
        date: .now,
        snapshot: defaults.flatMap(WidgetFetch.stored),
        page: defaults?.integer(forKey: WidgetShared.Key.page) ?? 0))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<WidgetEntry>) -> Void) {
    Task {
      let defaults = WidgetShared.defaults
      var snapshot: WidgetSnapshot?
      if let defaults, let id = defaults.string(forKey: WidgetShared.Key.districtId) {
        snapshot = await WidgetFetch.live(districtId: id, defaults: defaults)
          ?? WidgetFetch.stored(defaults: defaults)
      }
      let entry = WidgetEntry(
        date: .now,
        snapshot: snapshot,
        page: defaults?.integer(forKey: WidgetShared.Key.page) ?? 0)
      // The schedule moves twice a day at most; three hours keeps the widget
      // close without spending the refresh budget.
      completion(Timeline(entries: [entry], policy: .after(.now.addingTimeInterval(3 * 3600))))
    }
  }
}

/// The small widget's arrow: shows the next of the (up to three) meetings.
struct NextMeetingIntent: AppIntent {
  static let title: LocalizedStringResource = "다음 일정 보기"
  static let isDiscoverable = false

  func perform() async throws -> some IntentResult {
    if let defaults = WidgetShared.defaults {
      let count = max(WidgetFetch.stored(defaults: defaults)?.next.count ?? 1, 1)
      let page = defaults.integer(forKey: WidgetShared.Key.page)
      defaults.set((page + 1) % count, forKey: WidgetShared.Key.page)
    }
    return .result()
  }
}

// MARK: - Views

private enum Palette {
  static let ink = Color.primary
  static let muted = Color.secondary
}

private extension Color {
  /// "#1A4B8C"; nil for anything else.
  init?(hex: String?) {
    guard let hex, hex.count == 7, hex.hasPrefix("#"),
      let v = UInt32(hex.dropFirst(), radix: 16)
    else { return nil }
    self.init(
      red: Double((v >> 16) & 0xFF) / 255,
      green: Double((v >> 8) & 0xFF) / 255,
      blue: Double(v & 0xFF) / 255)
  }
}

/// The party as its name, with its sourced colour as a dot beside it.
struct PartyLabel: View {
  let member: WidgetSnapshot.Member

  var body: some View {
    if let name = member.partyInfo?.name ?? member.party {
      HStack(spacing: 4) {
        if let color = Color(hex: member.partyInfo?.color) {
          Circle().fill(color).frame(width: 6, height: 6).widgetAccentable()
        }
        Text(name).font(.caption2).foregroundStyle(Palette.muted).lineLimit(1)
      }
    }
  }
}

struct MeetingLine: View {
  let meeting: WidgetSnapshot.Meeting
  var showDay = true

  var body: some View {
    VStack(alignment: .leading, spacing: 1) {
      Text(showDay ? "\(WidgetDates.day(meeting.date)) \(meeting.time ?? "")" : meeting.time ?? "시간 미정")
        .font(.caption2.monospacedDigit())
        .foregroundStyle(Palette.muted)
        .lineLimit(1)
      Text(meeting.label)
        .font(.subheadline.weight(.semibold))
        .foregroundStyle(Palette.ink)
        .lineLimit(2)
        .minimumScaleFactor(0.85)
    }
  }
}

struct EmptyState: View {
  let message: String

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      Text("DEMOCRACY").font(.caption2.weight(.bold)).foregroundStyle(Palette.muted)
      Spacer(minLength: 0)
      Text(message).font(.footnote).foregroundStyle(Palette.ink)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
  }
}

struct SmallView: View {
  let snapshot: WidgetSnapshot
  let page: Int

  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      HStack {
        Text("다음 일정").font(.caption2.weight(.bold)).foregroundStyle(Palette.muted)
        Spacer()
        if snapshot.next.count > 1 {
          Button(intent: NextMeetingIntent()) {
            Image(systemName: "chevron.right.circle")
              .font(.caption)
              .accessibilityLabel("다음 일정 보기")
          }
          .buttonStyle(.plain)
        }
      }
      if snapshot.next.isEmpty {
        Text("앞으로 2주 동안 잡힌 일정 없음").font(.footnote)
      } else {
        MeetingLine(meeting: snapshot.next[page % snapshot.next.count])
      }
      Spacer(minLength: 0)
      Text(snapshot.member.name).font(.caption.weight(.semibold)).lineLimit(1)
      PartyLabel(member: snapshot.member)
    }
  }
}

struct MediumView: View {
  let snapshot: WidgetSnapshot

  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      HStack(alignment: .firstTextBaseline) {
        Text(snapshot.member.name).font(.headline).lineLimit(1)
        PartyLabel(member: snapshot.member)
        Spacer()
        if let asOf = snapshot.scheduleSource.flatMap({ WidgetDates.asOf($0.fetchedAt) }) {
          Text(asOf).font(.caption2).foregroundStyle(Palette.muted)
        }
      }
      if snapshot.next.isEmpty {
        Text("앞으로 2주 동안 잡힌 일정 없음").font(.footnote).foregroundStyle(Palette.muted)
      } else {
        ForEach(snapshot.next.prefix(2)) { m in
          HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text("\(WidgetDates.short(m.date)) \(m.time ?? "")")
              .font(.caption.monospacedDigit())
              .foregroundStyle(Palette.muted)
              .frame(width: 86, alignment: .leading)
              .lineLimit(1)
            Text(m.label).font(.footnote.weight(.semibold)).lineLimit(1)
          }
        }
      }
      Spacer(minLength: 0)
      if let vote = snapshot.lastVote {
        Divider()
        HStack(spacing: 6) {
          Text("최근 표결").font(.caption2.weight(.bold)).foregroundStyle(Palette.muted)
          Text(vote.billName).font(.caption2).lineLimit(1)
          Spacer(minLength: 4)
          Text(vote.result).font(.caption.weight(.bold))
        }
      }
    }
  }
}

struct AccessoryView: View {
  let snapshot: WidgetSnapshot?

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      Text("다음 국회 일정").font(.caption2.weight(.semibold))
      if let m = snapshot?.next.first {
        Text("\(WidgetDates.short(m.date)) \(m.time ?? "")").font(.caption2.monospacedDigit())
        Text(m.label).font(.caption).lineLimit(1)
      } else {
        Text(snapshot == nil ? "앱에서 지역구를 정해 주세요" : "2주 안에 잡힌 일정 없음")
          .font(.caption)
      }
    }
  }
}

struct DemocracyWidgetView: View {
  @Environment(\.widgetFamily) private var family
  let entry: WidgetEntry

  var body: some View {
    Group {
      switch (family, entry.snapshot) {
      case (.accessoryRectangular, let snapshot):
        AccessoryView(snapshot: snapshot)
      case (_, nil):
        EmptyState(message: "앱에서 지역구를 정하면 우리 의원 일정이 보여요")
      case (.systemSmall, let snapshot?):
        SmallView(snapshot: snapshot, page: entry.page)
      case (_, let snapshot?):
        MediumView(snapshot: snapshot)
      }
    }
    .containerBackground(for: .widget) { Color(.systemBackground) }
    .widgetURL(URL(string: "democracy:///member"))
  }
}

struct DemocracyWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: WidgetShared.kind, provider: Provider()) { entry in
      DemocracyWidgetView(entry: entry)
    }
    .configurationDisplayName("우리 의원 국회 일정")
    .description("본회의와 우리 의원 소속 위원회의 다음 일정, 최근 표결을 보여 줘요.")
    .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular])
  }
}

@main
struct DemocracyWidgetBundle: WidgetBundle {
  var body: some Widget {
    DemocracyWidget()
  }
}

extension WidgetSnapshot {
  /// The widget gallery's preview. Made up, like the app's own samples.
  static let sample = WidgetSnapshot(
    member: .init(
      name: "가상 의원", party: "가나당",
      partyInfo: .init(name: "가나당", color: "#1A4B8C", side: "opposition")),
    next: [
      .init(
        id: "1", kind: "본회의", title: "제430-3차(의사일정)", date: "2026-07-31", time: "14:00",
        meeting: "본회의", committee: nil),
      .init(
        id: "2", kind: "위원회", title: "제2차 전체회의", date: "2026-08-04", time: "10:00",
        meeting: "전체회의", committee: "행정안전위원회"),
    ],
    scheduleSource: .init(sourceUrl: "https://open.assembly.go.kr", fetchedAt: "2026-07-30T09:00:00Z"),
    lastVote: .init(
      billName: "가상 교통약자 이동편의 증진법 일부개정법률안", result: "찬성", votedOn: "2026-07-24",
      billUrl: "https://likms.assembly.go.kr"),
    voteSource: nil)
}

#Preview(as: .systemMedium) {
  DemocracyWidget()
} timeline: {
  WidgetEntry(date: .now, snapshot: .sample, page: 0)
}
