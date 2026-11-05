import 'package:democracy/src/core/auth/address_controller.dart';
import 'package:democracy/src/features/local_heads/data/fake_local_repository.dart';
import 'package:democracy/src/features/local_heads/domain/local_office.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

final localRepositoryProvider = Provider<LocalRepository>(
  (ref) => const FakeLocalRepository(),
);

/// The 시·도지사 and 구청장·시장·군수 offices for the saved district.
final districtLocalProvider = FutureProvider<DistrictLocal>((ref) async {
  final district = ref.watch(districtProvider);
  if (district == null) {
    throw StateError('No district has been selected yet.');
  }
  return ref.watch(localRepositoryProvider).loadForDistrict(district.id);
});

/// One office and its holder, by region code.
final localProfileProvider = FutureProvider.family<LocalProfile, String>(
  (ref, code) => ref.watch(localRepositoryProvider).loadProfile(code),
);
