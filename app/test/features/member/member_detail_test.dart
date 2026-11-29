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

Map<String, Object?> _votesFixture() =>
    jsonDecode(
          File(
            'assets/fixtures/member_votes_fixture-seoul-mapo-b.json',
          ).readAsStringSync(),
        )
        as Map<String, Object?>;

/// The votes fixture as the server sends it with its comparison switch on.
Map<String, Object?> _comparedVotes() {
  final json = _votesFixture();
  final majorities = ['찬성', '찬성', '찬성', null, '반대'];
  final items = json['items']! as List;
  return {
    ...json,
    'partyComparison': {'party': '가나당', 'method': '같은 정당 다수'},
    'items': [
      for (var i = 0; i < items.length; i++)
        {
          ...items[i] as Map<String, Object?>,
          'party': {'majority': majorities[i], 'voters': 80},
        },
    ],
  };
}

class _Repo implements MemberRepository {
  _Repo(this.json, {Map<String, Object?>? votes})
    : votes = votes ?? _votesFixture();

  final Map<String, Object?> json;
  final Map<String, Object?> votes;

  @override
  Future<MemberDetail> loadForDistrict(String districtId) async =>
      MemberDetail.fromJson(json);

  @override
  Future<MemberVotes> loadVotes(String districtId) async =>
      MemberVotes.fromJson(votes);
}

Future<void> _pump(
  WidgetTester tester,
  MemberRepository repo, {
  UrlOpener? onOpen,
}) async {
  // Tall enough that every section is laid out: slivers below the fold are
  // not built at all, so there would be nothing to scroll to.
  tester.view
    ..physicalSize = const Size(800, 4000)
    ..devicePixelRatio = 1;
  addTearDown(tester.view.reset);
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
    // Names, committees and votes.
    expect(find.byType(SourceBadge), findsNWidgets(3));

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
    // Only the votes, which do not come from KPA.
    expect(find.byType(SourceBadge), findsOneWidget);
  });

  group('MemberVotes.fromJson', () {
    test('reads the bundled votes, with no comparison', () {
      final votes = MemberVotes.fromJson(_votesFixture());

      expect(votes.votes.map((v) => v.result.label), [
        '찬성',
        '기권',
        '반대',
        '찬성',
        '불참',
      ]);
      expect(votes.comparisonMethod, isNull);
      expect(votes.votes.every((v) => v.party == null), isTrue);
      expect(votes.differing, 0);
    });

    test('counts votes that are not the party majority', () {
      final votes = MemberVotes.fromJson(_comparedVotes());

      // 기권 against 찬성, 반대 against 찬성. A tie and 불참 do not count.
      expect(votes.differing, 2);
    });

    test('refuses a result the Assembly does not use', () {
      final json = _votesFixture();
      final items = json['items']! as List;
      json['items'] = [
        {...items.first as Map<String, Object?>, 'result': '찬성?'},
      ];

      expect(() => MemberVotes.fromJson(json), throwsFormatException);
    });
  });

  testWidgets('votes are listed as words, with no comparison by default', (
    tester,
  ) async {
    await _pump(tester, _Repo(_fixture()));

    expect(find.text('불참'), findsOneWidget);
    expect(find.byKey(MemberDetailKeys.partyComparison), findsNothing);
    expect(find.textContaining('같은 정당 다수'), findsNothing);
  });

  testWidgets('a comparison the server sends comes with its method', (
    tester,
  ) async {
    await _pump(tester, _Repo(_fixture(), votes: _comparedVotes()));

    expect(find.text('최근 5건 중 같은 정당 다수와 다른 표결 2건'), findsOneWidget);
    expect(find.text('계산 방법: 같은 정당 다수'), findsOneWidget);
    expect(find.textContaining('없음(동수)'), findsOneWidget);
  });
}
