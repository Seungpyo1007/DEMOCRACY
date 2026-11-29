import 'package:democracy/src/core/network/bff_client.dart';
import 'package:democracy/src/features/member/domain/member_detail.dart';

class RemoteMemberRepository implements MemberRepository {
  const RemoteMemberRepository(this.client);

  final BffClient client;

  @override
  Future<MemberDetail> loadForDistrict(String districtId) async {
    final response = await client.get(
      '/districts/${Uri.encodeComponent(districtId)}/member',
      cacheable: true,
    );
    return MemberDetail.fromJson(response.data);
  }

  @override
  Future<MemberVotes> loadVotes(String districtId) async {
    final response = await client.get(
      '/districts/${Uri.encodeComponent(districtId)}/votes',
      cacheable: true,
    );
    return MemberVotes.fromJson(response.data);
  }

  @override
  Future<MemberSchedule> loadSchedule(String districtId) async {
    final response = await client.get(
      '/districts/${Uri.encodeComponent(districtId)}/schedule',
      cacheable: true,
    );
    return MemberSchedule.fromJson(response.data);
  }

  @override
  Future<Map<String, Object?>> loadWidget(String districtId) async {
    final response = await client.get(
      '/districts/${Uri.encodeComponent(districtId)}/widget',
    );
    return response.data;
  }
}
