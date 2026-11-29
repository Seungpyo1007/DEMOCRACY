import 'package:democracy/src/core/provenance/source_metadata.dart';

/// 찬성, 반대, 기권 or 불참, as the Assembly records a plenary vote.
enum VoteResult {
  yes('찬성'),
  no('반대'),
  abstain('기권'),
  absent('불참');

  const VoteResult(this.label);

  final String label;

  static VoteResult? parse(Object? raw) {
    for (final r in values) {
      if (r.label == raw) {
        return r;
      }
    }
    return null;
  }
}

/// How the rest of the member's party voted on the same bill. [majority] is
/// null on a tie.
class PartyMajority {
  const PartyMajority({required this.majority, required this.voters});

  final VoteResult? majority;
  final int voters;
}

class MemberVote {
  const MemberVote({
    required this.billId,
    required this.billName,
    required this.votedOn,
    required this.result,
    required this.billUrl,
    this.party,
  });

  final String billId;
  final String billName;
  final DateTime votedOn;
  final VoteResult result;
  final Uri billUrl;

  /// Only sent while the server's comparison switch is on.
  final PartyMajority? party;

  /// Whether this vote is not the party's majority. False when there is no
  /// comparison, no majority, or the member did not vote.
  bool get differsFromParty {
    final majority = party?.majority;
    return majority != null &&
        result != VoteResult.absent &&
        result != majority;
  }
}

/// GET /districts/{id}/votes: the sitting member's plenary votes, latest
/// first.
///
/// [comparisonMethod] is non-null only while the server sends the party
/// comparison, and then says how it was made, to be shown with it.
class MemberVotes {
  const MemberVotes({
    required this.votes,
    required this.source,
    required this.comparisonMethod,
  });

  factory MemberVotes.fromJson(Object? json) {
    if (json is! Map<String, Object?> || json['items'] is! List) {
      throw const FormatException('A vote record needs items.');
    }
    final comparison = json['partyComparison'];
    String? method;
    if (comparison != null) {
      if (comparison case {'method': final String m} when m.isNotEmpty) {
        method = m;
      } else {
        throw const FormatException('partyComparison needs its method.');
      }
    }
    final votes = [
      for (final item in json['items']! as List) _vote(item, method != null),
    ];
    return MemberVotes(
      votes: votes,
      source: votes.isEmpty && json['source'] == null
          ? null
          : SourceMetadata.fromJson(json['source'], field: 'votes'),
      comparisonMethod: method,
    );
  }

  final List<MemberVote> votes;

  /// Null only when there are no votes on record yet.
  final SourceMetadata? source;
  final String? comparisonMethod;

  int get differing => votes.where((v) => v.differsFromParty).length;
}

MemberVote _vote(Object? raw, bool comparing) {
  if (raw case {
    'billId': final String billId,
    'billName': final String billName,
    'votedOn': final String votedOn,
    'billUrl': final String billUrl,
  } when billId.isNotEmpty && billName.isNotEmpty) {
    final result = VoteResult.parse(raw['result']);
    final day = RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(votedOn)
        ? DateTime.parse(votedOn)
        : null;
    final url = Uri.tryParse(billUrl);
    if (result == null ||
        day == null ||
        url == null ||
        !(url.scheme == 'http' || url.scheme == 'https')) {
      throw const FormatException('A vote needs a result, a date and a link.');
    }
    return MemberVote(
      billId: billId,
      billName: billName,
      votedOn: day,
      result: result,
      billUrl: url,
      party: comparing ? _party(raw['party']) : null,
    );
  }
  throw const FormatException('A vote needs a bill.');
}

PartyMajority? _party(Object? raw) {
  if (raw == null) {
    return null;
  }
  if (raw case {'voters': final int voters} when voters > 0) {
    final majority = raw['majority'];
    final parsed = VoteResult.parse(majority);
    if (majority != null && (parsed == null || parsed == VoteResult.absent)) {
      throw const FormatException('A party majority is 찬성, 반대, 기권 or null.');
    }
    return PartyMajority(majority: parsed, voters: voters);
  }
  throw const FormatException('A party majority needs its voters.');
}
