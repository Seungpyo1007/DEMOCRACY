import 'package:democracy/src/design/app_tokens.dart';
import 'package:democracy/src/design/components/editorial.dart';
import 'package:democracy/src/features/local_heads/application/local_providers.dart';
import 'package:democracy/src/features/local_heads/domain/local_office.dart';
import 'package:democracy/src/features/shared/presentation/provenance_widgets.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// 시·도지사 and 구청장·시장·군수 for the saved district (#98).
///
/// Supplementary to the page it sits on, so a failed load leaves the section
/// out instead of putting an error between the seat and its history.
class LocalHeadsSection extends ConsumerWidget {
  const LocalHeadsSection({required this.number, super.key});

  final String number;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final local = ref.watch(districtLocalProvider).value;
    if (local == null || (local.metro == null && local.local == null)) {
      return const SizedBox.shrink();
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionHeader(number: number, label: '우리 지역 단체장'),
        if (local.metro != null) _HeadRow(office: local.metro!),
        if (local.local != null)
          _HeadRow(office: local.local!)
        else if (local.needsAddress)
          RuledRow(
            padding: const EdgeInsets.symmetric(vertical: AppSpacing.x2),
            child: Text(
              '이 지역구는 여러 시·군·구에 걸쳐 있어 구청장·시장·군수를 하나로 정할 수 없습니다.',
              style: AppTextStyles.statLabel.copyWith(
                color: AppColors.neutral600,
              ),
            ),
          ),
      ],
    );
  }
}

class _HeadRow extends ConsumerWidget {
  const _HeadRow({required this.office});

  final LocalOfficeRef office;

  /// `2026년 7월 1일 취임`. Anything KPA records other than an election or an
  /// acting head reads as plain 취임.
  static String since(LocalHead head) {
    final d = head.startsOn;
    final what = head.how == 'acting' ? '권한대행' : '취임';
    return '${d.year}년 ${d.month}월 ${d.day}일 $what';
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final profile = ref.watch(localProfileProvider(office.id));
    final head = profile.value?.head;

    return RuledRow(
      key: ValueKey('local-head-${office.id}'),
      padding: const EdgeInsets.symmetric(vertical: AppSpacing.x2),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            office.displayName,
            style: AppTextStyles.statLabel.copyWith(
              color: AppColors.neutral600,
            ),
          ),
          const SizedBox(height: AppSpacing.x1),
          if (head != null) ...[
            Row(
              children: [
                Flexible(
                  child: Text(
                    head.name,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: AppTextStyles.cardBody.copyWith(
                      color: AppColors.ink,
                    ),
                  ),
                ),
                const SizedBox(width: AppSpacing.x2),
                Flexible(child: PartyTag(party: head.party)),
              ],
            ),
            const SizedBox(height: AppSpacing.x1),
            Wrap(
              spacing: AppSpacing.x3,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Text(
                  since(head),
                  style: AppTextStyles.statLabel.copyWith(
                    color: AppColors.neutral600,
                  ),
                ),
                SourceBadge(source: head.source),
              ],
            ),
          ] else
            Text(
              switch (profile) {
                AsyncData() => '현재 맡은 사람이 없거나 아직 확인되지 않았습니다.',
                AsyncError() => '정보를 불러오지 못했습니다.',
                _ => '불러오는 중',
              },
              style: AppTextStyles.cardBody.copyWith(
                color: AppColors.neutral600,
              ),
            ),
        ],
      ),
    );
  }
}
