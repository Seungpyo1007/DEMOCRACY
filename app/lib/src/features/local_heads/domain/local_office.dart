import 'package:democracy/src/core/provenance/source_metadata.dart';
import 'package:democracy/src/features/district/domain/district_profile.dart';

/// 시·도 or 시·군·구.
enum LocalLevel { metro, local }

/// A 시·도지사 or 구청장·시장·군수 office.
///
/// [id] is the region code the BFF keys it by: two digits for a 시·도, five
/// for a 시·군·구.
class LocalOfficeRef {
  const LocalOfficeRef({
    required this.id,
    required this.level,
    required this.name,
    required this.displayName,
  });

  factory LocalOfficeRef.fromJson(Map<Object?, Object?> json) {
    final id = json['id'];
    final name = json['name'];
    final displayName = json['displayName'];
    final level = switch (json['level']) {
      'metro' => LocalLevel.metro,
      'local' => LocalLevel.local,
      _ => null,
    };
    final codeLength = level == LocalLevel.metro ? 2 : 5;
    if (level == null ||
        id is! String ||
        !RegExp('^[0-9]{$codeLength}\$').hasMatch(id) ||
        name is! String ||
        name.isEmpty ||
        displayName is! String ||
        displayName.isEmpty) {
      throw const FormatException(
        'A local office needs a code, level and name.',
      );
    }
    return LocalOfficeRef(
      id: id,
      level: level,
      name: name,
      displayName: displayName,
    );
  }

  final String id;
  final LocalLevel level;

  /// The 시·도 or 시·군·구 itself: 서울특별시, 마포구.
  final String name;

  /// The office: 서울특별시장, 서울특별시 마포구청장.
  final String displayName;
}

LocalOfficeRef? _office(Object? raw, LocalLevel level) {
  if (raw == null) {
    return null;
  }
  if (raw is! Map) {
    throw const FormatException('A local office must be an object or null.');
  }
  final office = LocalOfficeRef.fromJson(raw);
  if (office.level != level) {
    throw const FormatException('A local office is at the wrong level.');
  }
  return office;
}

/// The offices for the saved 국회의원 district.
///
/// [local] is null when the district spans more than one 시·군·구; then
/// [needsAddress] says an address would settle it. 세종 and 제주 have no
/// elected 시·군·구 head, so there [local] is null and nothing is needed.
class DistrictLocal {
  const DistrictLocal({
    required this.metro,
    required this.local,
    required this.needsAddress,
  });

  factory DistrictLocal.fromJson(Map<String, Object?> json) {
    final needsAddress = json['needsAddress'];
    if (needsAddress is! bool) {
      throw const FormatException('needsAddress must be a bool.');
    }
    return DistrictLocal(
      metro: _office(json['metro'], LocalLevel.metro),
      local: _office(json['local'], LocalLevel.local),
      needsAddress: needsAddress,
    );
  }

  final LocalOfficeRef? metro;
  final LocalOfficeRef? local;
  final bool needsAddress;
}

/// Whoever holds an office now.
class LocalHead {
  const LocalHead({
    required this.name,
    required this.party,
    required this.startsOn,
    required this.how,
    required this.source,
  });

  factory LocalHead.fromJson(Map<String, Object?> json) {
    final name = json['name'];
    final startsOn = DateTime.tryParse('${json['startsOn']}');
    final how = json['how'];
    if (name is! String || name.isEmpty || startsOn == null || how is! String) {
      throw const FormatException('A local head needs a name, start and how.');
    }
    return LocalHead(
      name: name,
      party: PartyRef.fromJson(json),
      startsOn: startsOn,
      how: how,
      source: SourceMetadata.fromJson(json['source'], field: 'head'),
    );
  }

  final String name;
  final PartyRef party;

  /// The day the term started, as a calendar date.
  final DateTime startsOn;

  /// How they came to hold it: `elected`, or whatever KPA records otherwise.
  final String how;
  final SourceMetadata source;
}

/// GET /local/{code}/profile.
class LocalProfile {
  const LocalProfile({
    required this.office,
    required this.sido,
    required this.head,
    required this.source,
  });

  factory LocalProfile.fromJson(Map<String, Object?> json) {
    final office = json['office'];
    if (office is! Map) {
      throw const FormatException('A local profile needs its office.');
    }
    final sido = office['sido'];
    if (sido is! String || sido.isEmpty) {
      throw const FormatException('A local office needs its 시·도.');
    }
    final head = json['head'];
    if (head != null && head is! Map<String, Object?>) {
      throw const FormatException('head must be an object or null.');
    }
    return LocalProfile(
      office: LocalOfficeRef.fromJson(office),
      sido: sido,
      head: head == null
          ? null
          : LocalHead.fromJson(head as Map<String, Object?>),
      source: SourceMetadata.fromJson(json['source'], field: 'office'),
    );
  }

  final LocalOfficeRef office;
  final String sido;

  /// Null when nobody holds the office: vacant, or not known yet. The screen
  /// says so rather than leaving a gap.
  final LocalHead? head;
  final SourceMetadata source;
}

abstract interface class LocalRepository {
  Future<DistrictLocal> loadForDistrict(String districtId);

  Future<LocalProfile> loadProfile(String code);
}
