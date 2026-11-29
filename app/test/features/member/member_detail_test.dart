import 'dart:convert';
import 'dart:io';

import 'package:democracy/src/core/auth/address_controller.dart';
import 'package:democracy/src/core/auth/address_state.dart';
import 'package:democracy/src/design/app_theme.dart';
import 'package:democracy/src/features/member/application/member_providers.dart';
import 'package:democracy/src/features/member/data/fake_member_repository.dart';
import 'package:democracy/src/features/member/domain/member_detail.dart';
import 'package:democracy/src/features/member/presentation/member_detail_screen.dart';
import 'package:democracy/src/features/shared/presentation/provenance_widgets.dart';
import 'package:democracy/src/features/shared/presentation/source_viewer.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/fixture_bundle.dart';

const _district = DistrictRef(
  id: 'fixture-seoul-mapo-b',
  displayName: '서울 마포구 을',
);

Map<String, Object?> _fixture() =>
    jsonDecode(
          File(
            'assets/fixtures/member_fixture-seoul-mapo-b.json',
          ).readAsStringSync(),
        )
        as Map<String, Object?>;

class _Repo implements MemberRepository {
  _Repo(this.json);

  final Map<String, Object?> json;

  @override
  Future<MemberDetail> loadForDistrict(String districtId) async =>
      MemberDetail.fromJson(json);
}

Future<void> _pump(
  WidgetTester tester,
  MemberRepository repo, {
  UrlOpener? onOpen,
}) async {
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        districtProvider.overrideWithValue(_district),
        memberRepositoryProvider.overrideWithValue(repo),
      ],
      child: MaterialApp(
        theme: AppTheme.light(TargetPlatform.android),
        home: MemberDetailScreen(onOpen: onOpen),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  group('MemberDetail.fromJson', () {
    test('reads the bundled page', () {
      final detail = MemberDetail.fromJson(_fixture());

      expect(detail.name, '가상 의원');
      expect(detail.profile!.nameHanja, '假想 議員');
      expect(detail.profile!.links.map((l) => l.label), ['블로그', '유튜브']);
      expect(detail.committees!.byTerm.keys, [22, 21]);
      expect(detail.committees!.seats.first.endsOn, isNotNull);
      expect(detail.committees!.seats[1].endsOn, isNull);
    });

    test('takes null profile and committees as a gap', () {
      final detail = MemberDetail.fromJson({
        ..._fixture(),
        'profile': null,
        'committees': null,
      });

      expect(detail.profile, isNull);
      expect(detail.committees, isNull);
    });

    test('refuses a link that is not http(s)', () {
      final json = _fixture();
      final profile = json['profile']! as Map<String, Object?>;
      json['profile'] = {
        ...profile,
        'links': [
          {'kind': 'blog', 'label': '블로그', 'url': 'javascript:alert(1)'},
        ],
      };

      expect(() => MemberDetail.fromJson(json), throwsFormatException);
    });

    test('refuses an empty committee list', () {
      final json = _fixture();
      final committees = json['committees']! as Map<String, Object?>;
      json['committees'] = {...committees, 'items': <Object?>[]};

      expect(() => MemberDetail.fromJson(json), throwsFormatException);
    });
  });

  testWidgets('names, seats by term and links, each block sourced', (
    tester,
  ) async {
    final opened = <Uri>[];
    await _pump(
      tester,
      FakeMemberRepository(loader: fixtureLoaderFromDisk()),
      onOpen: (url) async => opened.add(url),
    );

    expect(find.text('假想 議員'), findsOneWidget);
    expect(find.text('GASANG UIWON'), findsOneWidget);
    expect(find.text('제22대 국회'), findsOneWidget);
    expect(find.text('제21대 국회'), findsOneWidget);
    expect(find.text('행정안전위원회'), findsOneWidget);
    expect(find.text('2024.6.10 – 현재'), findsOneWidget);
    expect(find.text('2020.6.15 – 2022.5.29'), findsOneWidget);
    expect(find.byType(SourceBadge), findsNWidgets(2));

    await tester.ensureVisible(find.text('블로그'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('블로그'));
    await tester.pump();
    expect(opened, [Uri.parse('https://example.com/gasang-blog')]);
  });

  testWidgets('a member with no KPA record says so for each block', (
    tester,
  ) async {
    await _pump(
      tester,
      _Repo({..._fixture(), 'profile': null, 'committees': null}),
    );

    expect(find.byKey(MemberDetailKeys.noProfile), findsOneWidget);
    expect(find.byKey(MemberDetailKeys.noCommittees), findsOneWidget);
    expect(find.text('공식 채널', findRichText: true), findsNothing);
    expect(find.byType(SourceBadge), findsNothing);
  });
}
