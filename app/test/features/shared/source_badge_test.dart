import 'package:democracy/src/core/provenance/source_metadata.dart';
import 'package:democracy/src/core/time/clock.dart';
import 'package:democracy/src/core/time/clock_providers.dart';
import 'package:democracy/src/core/time/kst.dart';
import 'package:democracy/src/design/app_theme.dart';
import 'package:democracy/src/features/shared/presentation/provenance_widgets.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

final _source = SourceMetadata(
  sourceUrl: Uri.parse('https://open.assembly.go.kr/portal/data/1'),
  fetchedAt: DateTime.utc(2026, 11, 20, 3),
);

Future<void> _pump(WidgetTester tester, String now, {Duration? staleAfter}) {
  return tester.pumpWidget(
    ProviderScope(
      overrides: [
        clockProvider.overrideWithValue(
          FixedClock(KstInstant.parse(now, field: 'now')),
        ),
      ],
      child: MaterialApp(
        theme: AppTheme.light(TargetPlatform.android),
        home: Scaffold(
          body: SourceBadge(
            source: _source,
            staleAfter: staleAfter,
            onOpen: (_) async {},
          ),
        ),
      ),
    ),
  );
}

void main() {
  testWidgets('a recent figure carries only the date', (tester) async {
    await _pump(
      tester,
      '2026-11-22T12:00:00+09:00',
      staleAfter: SourceBadge.daily,
    );

    expect(
      find.text('출처 open.assembly.go.kr · 11월 20일 기준 ↗', findRichText: true),
      findsOneWidget,
    );
    expect(find.byIcon(Icons.history), findsNothing);
  });

  testWidgets('a late figure says so in words and with a mark', (tester) async {
    await _pump(
      tester,
      '2026-12-01T12:00:00+09:00',
      staleAfter: SourceBadge.daily,
    );

    // The mark is a WidgetSpan, which reads as a placeholder character in
    // the plain text, so the words are matched without it.
    expect(
      find.textContaining(
        '출처 open.assembly.go.kr · 11월 20일 기준 · 갱신 지연 ↗',
        findRichText: true,
      ),
      findsOneWidget,
    );
    expect(find.byIcon(Icons.history), findsOneWidget);
  });

  testWidgets('a source without an age limit never goes late', (tester) async {
    await _pump(tester, '2027-02-01T12:00:00+09:00');

    expect(
      find.text(
        '출처 open.assembly.go.kr · 2026년 11월 20일 기준 ↗',
        findRichText: true,
      ),
      findsOneWidget,
    );
    expect(find.byIcon(Icons.history), findsNothing);
  });
}
