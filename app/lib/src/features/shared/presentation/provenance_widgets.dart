import 'package:democracy/src/core/provenance/source_metadata.dart';
import 'package:democracy/src/core/time/clock_providers.dart';
import 'package:democracy/src/design/app_tokens.dart';
import 'package:democracy/src/design/components/party_label.dart';
import 'package:democracy/src/features/district/domain/district_profile.dart';
import 'package:democracy/src/features/pledges/domain/pledge.dart';
import 'package:democracy/src/features/shared/presentation/source_viewer.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// The attribution that has to accompany every external figure.
///
/// Takes [SourceMetadata] rather than loose strings, so it is impossible to
/// render a badge for a figure that never carried provenance.
///
/// Tapping opens the original. That is the point of the rule rather than a
/// convenience: an attribution the reader cannot follow is an assertion, and
/// the whole design turns on figures being checkable. It opens in the app
/// ([openSource]): a PDF in the reader, a page in the in-app browser.
///
/// With [staleAfter], a figure fetched longer ago than that says so in words
/// and with a mark, not in a colour, so a daily figure that stopped updating
/// cannot pass for today's.
class SourceBadge extends ConsumerWidget {
  const SourceBadge({
    required this.source,
    this.staleAfter,
    this.onOpen,
    super.key,
  });

  /// For sources collected every day or more often, such as the Assembly's
  /// attendance, bills and votes. A week leaves room for a missed run or a
  /// long weekend before a figure is called late.
  static const daily = Duration(days: 7);

  final SourceMetadata source;

  /// How old the figure may get before the badge flags it. Null for a source
  /// that does not go stale, such as a final count.
  final Duration? staleAfter;

  /// Injected so tests can assert what would be opened without launching a
  /// browser. Defaults to [openSource].
  final UrlOpener? onOpen;

  Future<void> _open(BuildContext context) async {
    final open = onOpen;
    if (open != null) {
      await open(source.sourceUrl);
      return;
    }
    await openSource(context, source.sourceUrl, source: source);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(clockProvider).now().utc;
    final age = staleAfter;
    final stale = age != null && source.isOlderThan(age, now);
    final style = AppTextStyles.disclaimer.copyWith(
      color: AppColors.neutral600,
      decoration: TextDecoration.underline,
      decorationColor: AppColors.neutral400,
    );
    final label =
        '출처 ${source.publisher} · ${source.asOfLabel(now)}'
        '${stale ? ' · 갱신 지연' : ''}';

    return Semantics(
      link: true,
      label: '출처 ${source.sourceUrl}${stale ? ', 갱신 지연' : ''}',
      child: InkWell(
        onTap: () => _open(context),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 24),
          child: Align(
            alignment: AlignmentDirectional.centerStart,
            child: Text.rich(
              TextSpan(
                children: [
                  if (stale)
                    WidgetSpan(
                      alignment: PlaceholderAlignment.middle,
                      child: Padding(
                        padding: const EdgeInsetsDirectional.only(end: 4),
                        child: Icon(
                          Icons.history,
                          size: (style.fontSize ?? 12) + 2,
                          color: AppColors.neutral600,
                        ),
                      ),
                    ),
                  TextSpan(text: '$label ↗'),
                ],
              ),
              // Two lines, not one: beside a figure or a note on a 360dp
              // screen one line cut the date off, and the date is the part
              // the reader checks.
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: style,
            ),
          ),
        ),
      ),
    );
  }
}

/// A party, wherever one is shown: its name in its own colour, and 여/야 for
/// the record's date when the server knows it.
///
/// Takes a [PartyRef] and nothing else, so every screen draws a party the
/// same way and the colour can only be the one the server sourced. The name
/// is always there as text; see [PartyLabel] for the contrast and the mark.
class PartyTag extends StatelessWidget {
  const PartyTag({required this.party, super.key});

  final PartyRef party;

  @override
  Widget build(BuildContext context) {
    final color = party.colorValue;
    return PartyLabel(
      name: party.name,
      color: color == null ? null : Color(color),
      sideMark: party.side?.mark,
      sideLabel: party.side?.label,
    );
  }
}

/// A portrait, always desaturated.
///
/// The grayscale rule exists to keep colour from biasing how a face reads, so
/// the filter is applied here rather than left to each caller, over the photo
/// and the placeholder alike. The server sends a photo only once its licence
/// has been recorded; until then, and whenever a photo fails to load, this
/// draws the neutral placeholder.
class GrayscalePortrait extends StatelessWidget {
  const GrayscalePortrait({
    required this.name,
    this.imageUrl,
    this.width = 56,
    this.height = 70,
    super.key,
  });

  final String name;
  final String? imageUrl;
  final double width;
  final double height;

  @override
  Widget build(BuildContext context) {
    final surface = Theme.of(context).extension<AppSurfaceTokens>()!;
    // Small radii: a portrait is a photograph on the page, not a control.
    final radius = surface.isGlass ? 6.0 : 4.0;
    final url = imageUrl;

    final placeholder = Container(
      width: width,
      height: height,
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [AppColors.neutral300, AppColors.neutral500],
        ),
      ),
      alignment: Alignment.center,
      child: const Icon(
        Icons.person_outline,
        color: AppColors.neutral600,
        size: 22,
      ),
    );

    return Semantics(
      label: '$name 사진',
      image: true,
      child: ColorFiltered(
        colorFilter: const ColorFilter.matrix(<double>[
          0.2126, 0.7152, 0.0722, 0, 0, //
          0.2126, 0.7152, 0.0722, 0, 0, //
          0.2126, 0.7152, 0.0722, 0, 0, //
          0, 0, 0, 1, 0, //
        ]),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(radius),
          child: url == null
              ? placeholder
              : Image.network(
                  url,
                  key: ValueKey('portrait-$url'),
                  width: width,
                  height: height,
                  fit: BoxFit.cover,
                  // Faces sit in the upper half of an official portrait.
                  alignment: const Alignment(0, -0.4),
                  cacheWidth: (width * 3).round(),
                  excludeFromSemantics: true,
                  frameBuilder: (context, child, frame, sync) =>
                      frame == null && !sync ? placeholder : child,
                  errorBuilder: (context, _, _) => placeholder,
                ),
        ),
      ),
    );
  }
}

/// The credit a licensed portrait carries, set small under it.
class PortraitCredit extends StatelessWidget {
  const PortraitCredit(this.text, {super.key});

  final String text;

  @override
  Widget build(BuildContext context) {
    return Text(
      text,
      style: AppTextStyles.disclaimer.copyWith(color: AppColors.neutral600),
    );
  }
}

/// A pledge status shown as colour, glyph and word together.
///
/// Set as a label, not a filled chip: three of the four statuses are a
/// lightness ramp of ink, and only 번복 carries the accent. Colour alone would
/// be unreadable for a colour-blind reader and is barred by the design rules,
/// so the glyph and the label are not optional.
class PledgeStatusChip extends StatelessWidget {
  const PledgeStatusChip({required this.status, this.large = false, super.key});

  final PledgeStatus status;

  /// The serif display size used at the top of a pledge's own page.
  final bool large;

  /// The colour the status carries as a bar or swatch.
  static Color barColor(PledgeStatus status) => switch (status) {
    PledgeStatus.fulfilled => AppColors.fulfilled,
    PledgeStatus.inProgress => AppColors.inProgress,
    PledgeStatus.unfulfilled => AppColors.unfulfilled,
    PledgeStatus.reversed => AppColors.reversed,
    PledgeStatus.notJudged => AppColors.notJudged,
  };

  /// The colour the status carries as text, which the lighter bar colours
  /// are not dark enough to be.
  static Color textColor(PledgeStatus status) => switch (status) {
    PledgeStatus.fulfilled => AppColors.fulfilledText,
    PledgeStatus.inProgress => AppColors.inProgressText,
    PledgeStatus.unfulfilled => AppColors.unfulfilledText,
    PledgeStatus.reversed => AppColors.reversedText,
    PledgeStatus.notJudged => AppColors.notJudgedText,
  };

  @override
  Widget build(BuildContext context) {
    final style = large
        ? Theme.of(context).textTheme.headlineSmall!.copyWith(fontSize: 24)
        : AppTextStyles.badge;

    return Text(
      status.display,
      maxLines: 1,
      style: style.copyWith(color: textColor(status)),
    );
  }
}
