import 'package:democracy/src/core/auth/address_controller.dart';
import 'package:democracy/src/features/member/data/fake_member_repository.dart';
import 'package:democracy/src/features/member/domain/member_detail.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

final memberRepositoryProvider = Provider<MemberRepository>(
  (ref) => const FakeMemberRepository(),
);

/// The saved district's sitting member's page.
final memberDetailProvider = FutureProvider<MemberDetail>((ref) async {
  final district = ref.watch(districtProvider);
  if (district == null) {
    throw StateError('No district has been selected yet.');
  }
  return ref.watch(memberRepositoryProvider).loadForDistrict(district.id);
});

/// The same member's plenary votes, latest first.
final memberVotesProvider = FutureProvider<MemberVotes>((ref) async {
  final district = ref.watch(districtProvider);
  if (district == null) {
    throw StateError('No district has been selected yet.');
  }
  return ref.watch(memberRepositoryProvider).loadVotes(district.id);
});

/// Plenary sittings and the member's committees' meetings, from today.
final memberScheduleProvider = FutureProvider<MemberSchedule>((ref) async {
  final district = ref.watch(districtProvider);
  if (district == null) {
    throw StateError('No district has been selected yet.');
  }
  return ref.watch(memberRepositoryProvider).loadSchedule(district.id);
});
