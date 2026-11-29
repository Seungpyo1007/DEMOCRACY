import 'package:democracy/src/core/provenance/source_metadata.dart';
import 'package:democracy/src/features/local_heads/data/fake_local_repository.dart';
import 'package:democracy/src/features/local_heads/domain/local_office.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const repo = FakeLocalRepository();

  test('the sample district has both offices', () async {
    final local = await repo.loadForDistrict('fixture-seoul-mapo-b');
    expect(local.metro!.displayName, '서울특별시장');
    expect(local.metro!.level, LocalLevel.metro);
    expect(local.local!.id, '11440');
    expect(local.needsAddress, isFalse);
  });

  test('each sample office parses with its holder and source', () async {
    for (final code in ['11', '11440']) {
      final profile = await repo.loadProfile(code);
      expect(profile.office.id, code);
      expect(profile.head, isNotNull);
      expect(profile.head!.party.colorValue, isNotNull);
      expect(profile.head!.startsOn, DateTime(2026, 7, 1));
    }
  });

  test('a vacant office is a profile with no head', () {
    final profile = LocalProfile.fromJson({
      'office': {
        'id': '11110',
        'level': 'local',
        'name': '종로구',
        'displayName': '서울특별시 종로구청장',
        'sido': '서울특별시',
      },
      'head': null,
      'source': {
        'sourceUrl': 'https://www.code.go.kr/stdcode/regCodeL.do',
        'fetchedAt': '2026-10-31T15:00:00.000Z',
      },
    });
    expect(profile.head, isNull);
  });

  test('세종: no 시·군·구 office and nothing to ask', () {
    final local = DistrictLocal.fromJson({
      'metro': {
        'id': '36',
        'level': 'metro',
        'name': '세종특별자치시',
        'displayName': '세종특별자치시장',
      },
      'local': null,
      'needsAddress': false,
    });
    expect(local.local, isNull);
    expect(local.needsAddress, isFalse);
  });

  test('a 시·도 code in the 시·군·구 slot is refused', () {
    expect(
      () => DistrictLocal.fromJson({
        'metro': null,
        'local': {
          'id': '11',
          'level': 'metro',
          'name': '서울특별시',
          'displayName': '서울특별시장',
        },
        'needsAddress': false,
      }),
      throwsFormatException,
    );
  });

  test('a head without a source is refused', () {
    expect(
      () => LocalHead.fromJson({
        'name': '가상',
        'party': '가나당',
        'startsOn': '2026-07-01',
        'how': 'elected',
      }),
      throwsA(isA<MissingSourceException>()),
    );
  });
}
