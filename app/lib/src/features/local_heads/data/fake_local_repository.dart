import 'package:democracy/src/core/fixtures/fixture_loader.dart';
import 'package:democracy/src/features/local_heads/domain/local_office.dart';

/// Serves the bundled 서울특별시 / 마포구 offices for the sample district.
class FakeLocalRepository implements LocalRepository {
  const FakeLocalRepository({this.loader = const FixtureLoader()});

  final FixtureLoader loader;

  @override
  Future<DistrictLocal> loadForDistrict(String districtId) async {
    return DistrictLocal.fromJson(await loader.load('local_$districtId'));
  }

  @override
  Future<LocalProfile> loadProfile(String code) async {
    return LocalProfile.fromJson(await loader.load('local_profile_$code'));
  }
}
