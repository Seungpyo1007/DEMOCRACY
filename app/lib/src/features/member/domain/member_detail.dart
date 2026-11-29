import 'package:democracy/src/core/provenance/source_metadata.dart';
import 'package:democracy/src/features/member/domain/member_schedule.dart';
import 'package:democracy/src/features/member/domain/member_votes.dart';

export 'package:democracy/src/features/member/domain/member_schedule.dart';
export 'package:democracy/src/features/member/domain/member_votes.dart';

/// One SNS or homepage link, labelled by the server.
class MemberLink {
  const MemberLink({
    required this.kind,
    required this.label,
    required this.url,
  });

  final String kind;
  final String label;
  final Uri url;
}

/// What KoreaPoliticsAPI gathered about the member from the Assembly's data.
class MemberProfileBlock {
  const MemberProfileBlock({
    required this.nameHanja,
    required this.nameEn,
    required this.links,
    required this.source,
  });

  final String? nameHanja;
  final String? nameEn;
  final List<MemberLink> links;
  final SourceMetadata source;
}

/// One committee seat. [endsOn] is null while it is held.
class CommitteeSeat {
  const CommitteeSeat({
    required this.assembly,
    required this.name,
    required this.startsOn,
    required this.endsOn,
  });

  final int assembly;
  final String name;
  final DateTime startsOn;
  final DateTime? endsOn;
}

class CommitteeHistory {
  const CommitteeHistory({required this.seats, required this.source});

  /// Latest start first, as the server sends them.
  final List<CommitteeSeat> seats;
  final SourceMetadata source;

  /// The seats of one term, in the order sent.
  Map<int, List<CommitteeSeat>> get byTerm {
    final out = <int, List<CommitteeSeat>>{};
    for (final seat in seats) {
      (out[seat.assembly] ??= []).add(seat);
    }
    return out;
  }
}

/// GET /districts/{id}/member: the sitting member's page.
///
/// [profile] and [committees] are null when KoreaPoliticsAPI has nothing for
/// the member yet. That is a gap in the data, shown as one.
class MemberDetail {
  const MemberDetail({
    required this.name,
    required this.source,
    required this.profile,
    required this.committees,
  });

  factory MemberDetail.fromJson(Object? json) {
    if (json is! Map<String, Object?>) {
      throw const FormatException('A member page must be an object.');
    }
    final name = json['name'];
    if (name is! String || name.isEmpty) {
      throw const FormatException('A member page needs a name.');
    }
    return MemberDetail(
      name: name,
      source: SourceMetadata.fromJson(json['source'], field: 'member'),
      profile: _profile(json['profile']),
      committees: _committees(json['committees']),
    );
  }

  final String name;
  final SourceMetadata source;
  final MemberProfileBlock? profile;
  final CommitteeHistory? committees;
}

String? _optionalText(Object? v, String field) {
  if (v == null) {
    return null;
  }
  if (v is! String || v.isEmpty) {
    throw FormatException('$field must be text or null.');
  }
  return v;
}

MemberProfileBlock? _profile(Object? raw) {
  if (raw == null) {
    return null;
  }
  if (raw is! Map<String, Object?>) {
    throw const FormatException('profile must be an object or null.');
  }
  final rawLinks = raw['links'];
  if (rawLinks is! List) {
    throw const FormatException('profile.links must be a list.');
  }
  final links = [
    for (final l in rawLinks)
      if (l case {
        'kind': final String kind,
        'label': final String label,
        'url': final String url,
      } when kind.isNotEmpty && label.isNotEmpty)
        MemberLink(kind: kind, label: label, url: _httpUrl(url))
      else
        throw const FormatException('A link needs kind, label and url.'),
  ];
  return MemberProfileBlock(
    nameHanja: _optionalText(raw['nameHanja'], 'profile.nameHanja'),
    nameEn: _optionalText(raw['nameEn'], 'profile.nameEn'),
    links: links,
    source: SourceMetadata.fromJson(raw['source'], field: 'member.profile'),
  );
}

Uri _httpUrl(String raw) {
  final url = Uri.tryParse(raw);
  if (url == null ||
      !(url.scheme == 'http' || url.scheme == 'https') ||
      url.host.isEmpty) {
    throw FormatException('"$raw" is not an http(s) link.');
  }
  return url;
}

DateTime _day(Object? v, String field) {
  if (v is! String || !RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(v)) {
    throw FormatException('$field must be YYYY-MM-DD.');
  }
  return DateTime.parse(v);
}

CommitteeHistory? _committees(Object? raw) {
  if (raw == null) {
    return null;
  }
  if (raw is! Map<String, Object?> || raw['items'] is! List) {
    throw const FormatException('committees must be an object with items.');
  }
  final seats = [
    for (final item in raw['items']! as List)
      if (item case {
        'assembly': final int assembly,
        'name': final String name,
      } when assembly > 0 && name.isNotEmpty)
        CommitteeSeat(
          assembly: assembly,
          name: name,
          startsOn: _day(item['startsOn'], 'committees.startsOn'),
          endsOn: item['endsOn'] == null
              ? null
              : _day(item['endsOn'], 'committees.endsOn'),
        )
      else
        throw const FormatException('A seat needs a term and a committee.'),
  ];
  if (seats.isEmpty) {
    throw const FormatException('committees is null when there are none.');
  }
  return CommitteeHistory(
    seats: seats,
    source: SourceMetadata.fromJson(raw['source'], field: 'member.committees'),
  );
}

abstract interface class MemberRepository {
  Future<MemberDetail> loadForDistrict(String districtId);

  Future<MemberVotes> loadVotes(String districtId);

  Future<MemberSchedule> loadSchedule(String districtId);

  /// What the home-screen widgets show, as the server sent it. The widgets
  /// read the same shape themselves, so it is handed over undecoded.
  Future<Map<String, Object?>> loadWidget(String districtId);
}
