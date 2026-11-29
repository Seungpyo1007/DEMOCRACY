import 'package:democracy/src/core/provenance/source_metadata.dart';

/// 본회의, 위원회 or 전원위, as the Assembly's schedule feed names them.
enum MeetingKind {
  plenary('본회의'),
  committee('위원회'),
  wholeHouse('전원위');

  const MeetingKind(this.label);

  final String label;

  static MeetingKind? parse(Object? raw) {
    for (final k in values) {
      if (k.label == raw) {
        return k;
      }
    }
    return null;
  }
}

/// One meeting on the Assembly's calendar.
class Meeting {
  const Meeting({
    required this.id,
    required this.kind,
    required this.title,
    required this.day,
    this.time,
    this.meeting,
    this.committee,
    this.place,
  });

  factory Meeting.fromJson(Object? json) {
    if (json case {
      'id': final String id,
      'title': final String title,
      'date': final String date,
    } when id.isNotEmpty && title.isNotEmpty) {
      final kind = MeetingKind.parse(json['kind']);
      final day = _isoDay(date);
      final committee = _text(json['committee']);
      if (kind == null ||
          day == null ||
          (kind == MeetingKind.committee && committee == null)) {
        throw const FormatException(
          'A meeting needs its kind and date, and a committee meeting its '
          'committee.',
        );
      }
      return Meeting(
        id: id,
        kind: kind,
        title: title,
        day: day,
        time: _text(json['time']),
        meeting: _text(json['meeting']),
        committee: committee,
        place: _text(json['place']),
      );
    }
    throw const FormatException('A meeting needs an id, a title and a date.');
  }

  final String id;
  final MeetingKind kind;
  final String title;

  /// The KST calendar day, at midnight UTC so it never shifts with a zone.
  final DateTime day;

  /// As published: "14:00", "13:00~16:00". Not parsed.
  final String? time;
  final String? meeting;
  final String? committee;
  final String? place;

  /// What the meeting is, in words: "본회의", "행정안전위원회 전체회의".
  String get label => switch (kind) {
    MeetingKind.plenary => '본회의',
    MeetingKind.wholeHouse => '전원위원회',
    MeetingKind.committee => [
      committee!,
      if (meeting case final m? when m != committee) m,
    ].join(' '),
  };
}

/// GET /districts/{id}/schedule: plenary sittings and the meetings of the
/// committees the member sits on now.
class MemberSchedule {
  const MemberSchedule({
    required this.committees,
    required this.meetings,
    required this.source,
  });

  factory MemberSchedule.fromJson(Object? json) {
    if (json is! Map<String, Object?> ||
        json['items'] is! List ||
        json['committees'] is! List) {
      throw const FormatException('A schedule needs items and committees.');
    }
    final meetings = [
      for (final item in json['items']! as List) Meeting.fromJson(item),
    ];
    return MemberSchedule(
      committees: [
        for (final c in json['committees']! as List)
          if (c is String && c.isNotEmpty) c,
      ],
      meetings: meetings,
      source: meetings.isEmpty && json['source'] == null
          ? null
          : SourceMetadata.fromJson(json['source'], field: 'schedule'),
    );
  }

  /// The seats the committee meetings were picked by.
  final List<String> committees;
  final List<Meeting> meetings;

  /// Null only when nothing is on the calendar in the window.
  final SourceMetadata? source;

  /// The meetings grouped by day, in order.
  List<(DateTime, List<Meeting>)> get byDay {
    final out = <(DateTime, List<Meeting>)>[];
    for (final m in meetings) {
      if (out.isNotEmpty && out.last.$1 == m.day) {
        out.last.$2.add(m);
      } else {
        out.add((m.day, [m]));
      }
    }
    return out;
  }
}

DateTime? _isoDay(String raw) {
  final m = RegExp(r'^(\d{4})-(\d{2})-(\d{2})$').firstMatch(raw);
  if (m == null) {
    return null;
  }
  return DateTime.utc(int.parse(m[1]!), int.parse(m[2]!), int.parse(m[3]!));
}

String? _text(Object? raw) => raw is String && raw.isNotEmpty ? raw : null;
