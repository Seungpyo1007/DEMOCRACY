import 'package:democracy/src/core/fixtures/fixture_loader.dart';
import 'package:democracy/src/features/member/domain/member_detail.dart';

/// Serves the bundled page for the sample district's made-up member.
class FakeMemberRepository implements MemberRepository {
  const FakeMemberRepository({this.loader = const FixtureLoader()});

  final FixtureLoader loader;

  @override
  Future<MemberDetail> loadForDistrict(String districtId) async {
    return MemberDetail.fromJson(await loader.load('member_$districtId'));
  }
}
