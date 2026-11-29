import 'package:democracy/src/core/provenance/source_metadata.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('SourceMetadata', () {
    test('accepts a complete HTTPS source URL', () {
      final metadata = SourceMetadata(
        sourceUrl: Uri.parse('https://example.org/source/1'),
        fetchedAt: DateTime.parse('2026-07-30T00:00:00+09:00'),
      );

      expect(metadata.sourceUrl.host, 'example.org');
      expect(metadata.fetchedAt.isUtc, isTrue);
    });

    test('rejects a relative source URL', () {
      expect(
        () => SourceMetadata(
          sourceUrl: Uri.parse('/source/1'),
          fetchedAt: DateTime.utc(2026, 7, 30),
        ),
        throwsArgumentError,
      );
    });

    test('rejects a non-HTTP source URL', () {
      expect(
        () => SourceMetadata(
          sourceUrl: Uri.parse('file:///local/source.json'),
          fetchedAt: DateTime.utc(2026, 7, 30),
        ),
        throwsArgumentError,
      );
    });
  });

  group('asOfLabel', () {
    final source = SourceMetadata(
      sourceUrl: Uri.parse('https://example.org/source/1'),
      fetchedAt: DateTime.utc(2025, 3, 4, 3),
    );

    test('leaves the year off within the same year', () {
      expect(source.asOfLabel(DateTime.utc(2025, 11, 30, 3)), '3월 4일 기준');
    });

    test('names the year once it is not this year', () {
      expect(source.asOfLabel(DateTime.utc(2026, 1, 2, 3)), '2025년 3월 4일 기준');
    });
  });

  group('isOlderThan', () {
    final source = SourceMetadata(
      sourceUrl: Uri.parse('https://example.org/source/1'),
      fetchedAt: DateTime.utc(2026, 11, 20, 3),
    );

    test('is false up to the age and true past it', () {
      const week = Duration(days: 7);
      expect(source.isOlderThan(week, DateTime.utc(2026, 11, 27, 3)), isFalse);
      expect(source.isOlderThan(week, DateTime.utc(2026, 11, 27, 4)), isTrue);
    });
  });
}
