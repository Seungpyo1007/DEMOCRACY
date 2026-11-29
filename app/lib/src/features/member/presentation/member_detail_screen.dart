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
  static const noVotes = Key('member-detail-no-votes');
  static const partyComparison = Key('member-detail-party-comparison');
  static const noMeetings = Key('member-detail-no-meetings');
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
          // The schedule and the votes are their own requests, so a slow or
          // failed one leaves the rest of the page standing.
          if (detail.hasValue)
            SliverPadding(
              padding: kPagePadding,
              sliver: SliverToBoxAdapter(
                child: Padding(
                  padding: const EdgeInsets.only(top: AppSpacing.x8),
                  child: AsyncSection<MemberSchedule>(
                    value: ref.watch(memberScheduleProvider),
                    onRetry: () => ref.invalidate(memberScheduleProvider),
                    builder: (context, schedule) =>
                        _ScheduleSection(schedule: schedule, onOpen: onOpen),
                  ),
                ),
              ),
            ),
          if (detail.hasValue)
            SliverPadding(
              padding: kPagePadding,
              sliver: SliverToBoxAdapter(
                child: Padding(
                  padding: const EdgeInsets.only(top: AppSpacing.x8),
                  child: AsyncSection<MemberVotes>(
                    value: ref.watch(memberVotesProvider),
                    onRetry: () => ref.invalidate(memberVotesProvider),
                    builder: (context, votes) =>
                        _VotesSection(votes: votes, onOpen: onOpen),
                  ),
                ),
              ),
            ),
          if (detail.value?.profile?.links case final links?
              when links.isNotEmpty)
            SliverPadding(
              padding: kPagePadding,
              sliver: SliverToBoxAdapter(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const SizedBox(height: AppSpacing.x8),
                    const SectionHeader(number: '05', label: '공식 채널'),
                    for (final link in links)
                      _LinkRow(link: link, onOpen: onOpen),
                  ],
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
      ],
    );
  }
}

String _date(DateTime d) => '${d.year}.${d.month}.${d.day}';

/// Section 03: plenary sittings and the meetings of the member's committees,
/// grouped by day.
///
/// A committee's meetings include subcommittees the member may not sit on, so
/// the section names the committees it was picked by and calls them the
/// committees' meetings, not the member's.
class _ScheduleSection extends StatelessWidget {
  const _ScheduleSection({required this.schedule, this.onOpen});

  final MemberSchedule schedule;
  final UrlOpener? onOpen;

  @override
  Widget build(BuildContext context) {
    final source = schedule.source;
    final muted = AppTextStyles.disclaimer.copyWith(
      color: AppColors.neutral600,
    );
    final committees = schedule.committees;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SectionHeader(number: '03', label: '국회 일정'),
        Padding(
          padding: const EdgeInsets.only(bottom: AppSpacing.x2),
          child: Text(
            committees.isEmpty
                ? '본회의 일정. 지금 소속 위원회 기록은 없음.'
                : '본회의와 소속 위원회(${committees.join(', ')}) 일정. '
                      '소위원회는 의원이 위원이 아닐 수도 있음.',
            style: muted,
          ),
        ),
        if (schedule.meetings.isEmpty)
          const _Missing(
            key: MemberDetailKeys.noMeetings,
            message: '앞으로 잡힌 일정이 없습니다.',
          )
        else
          for (final (day, meetings) in schedule.byDay) ...[
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.x3),
              child: Text(
                _dayLabel(day),
                style: AppTextStyles.cardBody.copyWith(
                  fontWeight: FontWeight.w600,
                  color: AppColors.ink,
                ),
              ),
            ),
            for (final m in meetings) _MeetingRow(meeting: m),
          ],
        if (source != null) ...[
          const SizedBox(height: AppSpacing.x2),
          SourceBadge(source: source, onOpen: onOpen),
        ],
      ],
    );
  }
}

const _weekdays = ['월', '화', '수', '목', '금', '토', '일'];

String _dayLabel(DateTime d) =>
    '${d.month}월 ${d.day}일 (${_weekdays[d.weekday - 1]})';

class _MeetingRow extends StatelessWidget {
  const _MeetingRow({required this.meeting});

  final Meeting meeting;

  @override
  Widget build(BuildContext context) {
    final time = meeting.time;
    return RuledRow(
      minHeight: 48,
      padding: const EdgeInsets.symmetric(vertical: AppSpacing.x2),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 88,
            child: Text(
              time ?? '시간 미정',
              style: AppTextStyles.cardBody.copyWith(
                color: AppColors.neutral600,
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
          ),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  meeting.label,
                  style: AppTextStyles.cardBody.copyWith(color: AppColors.ink),
                ),
                const SizedBox(height: 2),
                Text(
                  meeting.title,
                  style: AppTextStyles.disclaimer.copyWith(
                    color: AppColors.neutral600,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Section 04: the member's plenary votes, each opening the bill.
///
/// The result is a word, never a colour. The party comparison is drawn only
/// when the server sends it, which it does once its switch is on, and then
/// with the method it was made by: the count is ours, not the Assembly's, and
/// the reader should see how it was reached.
class _VotesSection extends StatelessWidget {
  const _VotesSection({required this.votes, this.onOpen});

  final MemberVotes votes;
  final UrlOpener? onOpen;

  @override
  Widget build(BuildContext context) {
    final method = votes.comparisonMethod;
    final source = votes.source;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SectionHeader(number: '04', label: '본회의 표결'),
        if (votes.votes.isEmpty)
          const _Missing(
            key: MemberDetailKeys.noVotes,
            message: '22대 본회의 표결 기록이 아직 없습니다.',
          )
        else ...[
          if (method != null)
            Padding(
              key: MemberDetailKeys.partyComparison,
              padding: const EdgeInsets.symmetric(vertical: AppSpacing.x3),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    '최근 ${votes.votes.length}건 중 같은 정당 다수와 다른 표결 '
                    '${votes.differing}건',
                    style: AppTextStyles.cardBody.copyWith(
                      color: AppColors.ink,
                    ),
                  ),
                  const SizedBox(height: AppSpacing.x1),
                  Text(
                    '계산 방법: $method',
                    style: AppTextStyles.disclaimer.copyWith(
                      color: AppColors.neutral600,
                    ),
                  ),
                ],
              ),
            ),
          for (final vote in votes.votes) _VoteRow(vote: vote, onOpen: onOpen),
        ],
        if (source != null) ...[
          const SizedBox(height: AppSpacing.x2),
          SourceBadge(source: source, onOpen: onOpen),
        ],
      ],
    );
  }
}

class _VoteRow extends StatelessWidget {
  const _VoteRow({required this.vote, this.onOpen});

  final MemberVote vote;
  final UrlOpener? onOpen;

  Future<void> _open(BuildContext context) async {
    final open = onOpen;
    if (open != null) {
      await open(vote.billUrl);
      return;
    }
    await openSource(context, vote.billUrl);
  }

  @override
  Widget build(BuildContext context) {
    final party = vote.party;
    final majority = party?.majority;
    final muted = AppTextStyles.disclaimer.copyWith(
      color: AppColors.neutral600,
    );

    return Semantics(
      link: true,
      child: RuledRow(
        minHeight: 56,
        padding: const EdgeInsets.symmetric(vertical: AppSpacing.x2),
        onTap: () => _open(context),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    vote.billName,
                    style: AppTextStyles.cardBody.copyWith(
                      color: AppColors.ink,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text('${_date(vote.votedOn)} 본회의', style: muted),
                  if (party != null)
                    Text(
                      '같은 정당 다수 ${majority?.label ?? '없음(동수)'}'
                      ' · ${party.voters}명 표결',
                      style: muted,
                    ),
                ],
              ),
            ),
            const SizedBox(width: AppSpacing.x3),
            Text(
              vote.result.label,
              style: AppTextStyles.cardBody.copyWith(
                fontWeight: FontWeight.w600,
                color: vote.result == VoteResult.absent
                    ? AppColors.neutral600
                    : AppColors.ink,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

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
