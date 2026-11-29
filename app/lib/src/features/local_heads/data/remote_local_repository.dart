import 'package:democracy/src/core/network/bff_client.dart';
import 'package:democracy/src/features/local_heads/domain/local_office.dart';

class RemoteLocalRepository implements LocalRepository {
  const RemoteLocalRepository(this.client);

  final BffClient client;

  @override
  Future<DistrictLocal> loadForDistrict(String districtId) async {
    final response = await client.get(
      '/districts/${Uri.encodeComponent(districtId)}/local',
      cacheable: true,
    );
    return DistrictLocal.fromJson(response.data);
  }

  @override
  Future<LocalProfile> loadProfile(String code) async {
    final response = await client.get(
      '/local/${Uri.encodeComponent(code)}/profile',
      cacheable: true,
    );
    return LocalProfile.fromJson(response.data);
  }
}
