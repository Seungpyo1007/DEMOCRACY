import 'package:democracy/src/core/auth/address_controller.dart';
import 'package:democracy/src/core/auth/address_state.dart';
import 'package:democracy/src/design/app_theme.dart';
import 'package:democracy/src/features/local_heads/application/local_providers.dart';
import 'package:democracy/src/features/local_heads/domain/local_office.dart';
import 'package:democracy/src/features/local_heads/presentation/local_heads_section.dart';
import 'package:democracy/src/features/shared/presentation/provenance_widgets.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

const _source = {
  'sourceUrl': 'https://www.data.go.kr/data/15000864/openapi.do',
  'fetchedAt': '2026-10-31T15:00:00Z',
};

Map<String, Object?> _office(String id, String name, String displayName) => {
  'id': id,
  'level': id.length == 2 ? 'metro' : 'local',
  'name': name,
  'displayName': displayName,
};

class _Repo implements LocalRepository {
  _Repo({
    this.local = true,
    this.needsAddress = false,
    this.vacant = const {},
    this.failDistrict = false,
  });

  final bool local;
  final bool needsAddress;
  final Set<String> vacant;
  final bool failDistrict;

  @override
  Future<DistrictLocal> loadForDistrict(String districtId) async {
    if (failDistrict) {
      throw StateError('route not deployed');
    }
    return DistrictLocal.fromJson({
      'metro': _office('11', '서울특별시', '서울특별시장'),
      'local': local ? _office('11440', '마포구', '서울특별시 마포구청장') : null,
      'needsAddress': needsAddress,
    });
  }

  @override
  Future<LocalProfile> loadProfile(String code) async {
    final metro = code.length == 2;
    return LocalProfile.fromJson({
      'office': {
        ...metro
            ? _office('11', '서울특별시', '서울특별시장')
            : _office('11440', '마포구', '서울특별시 마포구청장'),
        'sido': '서울특별시',
      },
      'head': vacant.contains(code)
          ? null
          : {
              'name': metro ? '가상시장' : '가상구청장',
              'party': '가나당',
              'partyInfo': {'name': '가나당', 'color': '#1A4B8C'},
              'startsOn': '2026-07-01',
              'how': code == '11440' ? 'acting' : 'elected',
              'source': _source,
            },
      'source': _source,
    });
  }
}

Future<void> _pump(WidgetTester tester, LocalRepository repo) async {
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        districtProvider.overrideWithValue(
          const DistrictRef(id: 'fixture-a', displayName: '가상 지역구'),
        ),
        localRepositoryProvider.overrideWithValue(repo),
      ],
      child: MaterialApp(
        theme: AppTheme.light(TargetPlatform.android),
        home: const Scaffold(
          body: SingleChildScrollView(child: LocalHeadsSection(number: '03')),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('both heads with party, start and source', (tester) async {
    await _pump(tester, _Repo());

    expect(find.text('03 우리 지역 단체장', findRichText: true), findsOneWidget);
    expect(find.text('서울특별시장'), findsOneWidget);
    expect(find.text('가상시장'), findsOneWidget);
    expect(find.text('2026년 7월 1일 취임'), findsOneWidget);
    expect(find.text('서울특별시 마포구청장'), findsOneWidget);
    expect(find.text('2026년 7월 1일 권한대행'), findsOneWidget);
    expect(find.byType(PartyTag), findsNWidgets(2));
    expect(find.byType(SourceBadge), findsNWidgets(2));
  });

  testWidgets('a vacant office says so', (tester) async {
    await _pump(tester, _Repo(vacant: {'11440'}));

    expect(find.text('가상구청장'), findsNothing);
    expect(find.text('현재 맡은 사람이 없거나 아직 확인되지 않았습니다.'), findsOneWidget);
  });

  testWidgets('a district across 시·군·구 explains the missing row', (
    tester,
  ) async {
    await _pump(tester, _Repo(local: false, needsAddress: true));

    expect(find.text('서울특별시 마포구청장'), findsNothing);
    expect(find.textContaining('여러 시·군·구에 걸쳐'), findsOneWidget);
  });

  testWidgets('a failed load leaves the section out', (tester) async {
    await _pump(tester, _Repo(failDistrict: true));

    expect(find.text('03 우리 지역 단체장', findRichText: true), findsNothing);
  });
}
