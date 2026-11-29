import 'package:democracy/src/app/app_routes.dart';
import 'package:democracy/src/design/app_tokens.dart';
import 'package:democracy/src/design/components/editorial.dart';
import 'package:democracy/src/features/member/application/member_providers.dart';
import 'package:democracy/src/features/member/domain/member_detail.dart';
import 'package:democracy/src/features/shared/presentation/async_section.dart';
import 'package:democracy/src/features/shared/presentation/provenance_widgets.dart';
import 'package:democracy/src/features/shared/presentation/source_viewer.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

/// Keys the tests find the page's parts by.
abstract final class MemberDetailKeys {
  static const noProfile = Key('member-detail-no-profile');
  static const noCommittees = Key('member-detail-no-committees');
}

/// The sitting member's page: names, committee seats and links, as the
/// Assembly's records give them.
///
/// Records only. Nothing here is counted up, scored or ranked, and every block
/// closes on the source it was read from. A block KoreaPoliticsAPI has no data
/// for says so rather than disappearing, so a missing record does not read as
/// a member with nothing to show.
class MemberDetailScreen extends ConsumerWidget {
  const MemberDetailScreen({this.onOpen, super.key});

  /// Opens a link. Defaults to [openSource]; injected by tests.
  final UrlOpener? onOpen;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final detail = ref.watch(memberDetailProvider);

    return Scaffold(
      body: EditorialScrollView(
        title: detail.value?.name ?? '현직 의원',
        kicker: '현직 의원',
        onBack: () =>
            context.canPop() ? context.pop() : context.go(AppRoutes.home),
        bottomPadding: AppSpacing.x12,
        slivers: [
          SliverPadding(
            padding: kPagePadding,
            sliver: SliverToBoxAdapter(
              child: AsyncSection<MemberDetail>(
                value: detail,
                onRetry: () => ref.invalidate(memberDetailProvider),
                builder: (context, data) =>
                    _MemberBody(detail: data, onOpen: onOpen),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _MemberBody extends StatelessWidget {
  const _MemberBody({required this.detail, this.onOpen});

  final MemberDetail detail;
  final UrlOpener? onOpen;

  @override
  Widget build(BuildContext context) {
    final profile = detail.profile;
    final committees = detail.committees;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SectionHeader(number: '01', label: '이름'),
        _Fact(label: '한글', value: detail.name),
        if (profile == null)
          const _Missing(
            key: MemberDetailKeys.noProfile,
            message: '한자·영문 이름 자료가 아직 없습니다.',
          )
        else ...[
          if (profile.nameHanja case final hanja?)
            _Fact(label: '한자', value: hanja),
          if (profile.nameEn case final en?) _Fact(label: '영문', value: en),
          const SizedBox(height: AppSpacing.x2),
          SourceBadge(source: profile.source, onOpen: onOpen),
        ],
        const SizedBox(height: AppSpacing.x8),
        const SectionHeader(number: '02', label: '위원회 경력'),
        if (committees == null)
          const _Missing(
            key: MemberDetailKeys.noCommittees,
            message: '위원회 경력 자료가 아직 없습니다.',
          )
        else ...[
          for (final MapEntry(key: term, value: seats)
              in committees.byTerm.entries) ...[
            const SizedBox(height: AppSpacing.x3),
            Text(
              '제$term대 국회',
              style: AppTextStyles.sectionLabel.copyWith(
                color: AppColors.neutral600,
              ),
            ),
            for (final seat in seats) _SeatRow(seat: seat),
          ],
          const SizedBox(height: AppSpacing.x2),
          SourceBadge(source: committees.source, onOpen: onOpen),
        ],
        if (profile != null && profile.links.isNotEmpty) ...[
          const SizedBox(height: AppSpacing.x8),
          const SectionHeader(number: '03', label: '공식 채널'),
          for (final link in profile.links)
            _LinkRow(link: link, onOpen: onOpen),
        ],
      ],
    );
  }
}

String _date(DateTime d) => '${d.year}.${d.month}.${d.day}';

class _SeatRow extends StatelessWidget {
  const _SeatRow({required this.seat});

  final CommitteeSeat seat;

  @override
  Widget build(BuildContext context) {
    final end = seat.endsOn;
    final period =
        '${_date(seat.startsOn)} – ${end == null ? '현재' : _date(end)}';
    return RuledRow(
      minHeight: 48,
      padding: const EdgeInsets.symmetric(vertical: AppSpacing.x2),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Text(
              seat.name,
              style: AppTextStyles.cardBody.copyWith(color: AppColors.ink),
            ),
          ),
          const SizedBox(width: AppSpacing.x3),
          Text(
            period,
            style: AppTextStyles.disclaimer.copyWith(
              color: AppColors.neutral600,
            ),
          ),
        ],
      ),
    );
  }
}

class _Fact extends StatelessWidget {
  const _Fact({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return RuledRow(
      minHeight: 44,
      padding: const EdgeInsets.symmetric(vertical: AppSpacing.x2),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 72,
            child: Text(
              label,
              style: AppTextStyles.disclaimer.copyWith(
                color: AppColors.neutral600,
              ),
            ),
          ),
          Expanded(
            child: Text(
              value,
              style: AppTextStyles.cardBody.copyWith(color: AppColors.ink),
            ),
          ),
        ],
      ),
    );
  }
}

/// A member's own channel. Opens in the app like any original.
class _LinkRow extends StatelessWidget {
  const _LinkRow({required this.link, this.onOpen});

  final MemberLink link;
  final UrlOpener? onOpen;

  Future<void> _open(BuildContext context) async {
    final open = onOpen;
    if (open != null) {
      await open(link.url);
      return;
    }
    await openSource(context, link.url);
  }

  @override
  Widget build(BuildContext context) {
    return Semantics(
      link: true,
      child: RuledRow(
        minHeight: 52,
        padding: const EdgeInsets.symmetric(vertical: AppSpacing.x2),
        onTap: () => _open(context),
        child: Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    link.label,
                    style: AppTextStyles.cardBody.copyWith(
                      fontSize: 15,
                      color: AppColors.ink,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    link.url.host.replaceFirst('www.', ''),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: AppTextStyles.disclaimer.copyWith(
                      color: AppColors.neutral600,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(width: AppSpacing.x2),
            Text(
              '↗',
              style: AppTextStyles.disclaimer.copyWith(
                color: AppColors.neutral600,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Missing extends StatelessWidget {
  const _Missing({required this.message, super.key});

  final String message;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: AppSpacing.x4),
      child: Text(
        message,
        style: AppTextStyles.cardBody.copyWith(color: AppColors.neutral600),
      ),
    );
  }
}
