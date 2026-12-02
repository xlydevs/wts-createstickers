import { createHash } from 'node:crypto';
import { decryptPollVote, type proto } from 'baileys';

export interface SentPoll {
  secret: Uint8Array;
  options: string[];
}

export interface VoteContext extends SentPoll {
  pollId: string;
  /** Our JIDs (phone number and LID), normalized. */
  creators: string[];
  /** The voter's possible JIDs, normalized. */
  voters: string[];
}

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

/**
 * Option texts picked in an encrypted vote, or null if it can't be decrypted
 * with any creator/voter pairing. An empty list means the vote was withdrawn.
 */
export function decryptChoices(vote: proto.Message.IPollEncValue, ctx: VoteContext): string[] | null {
  for (const creator of ctx.creators) {
    for (const voter of ctx.voters) {
      let selected: Uint8Array[];
      try {
        selected = decryptPollVote(vote, {
          pollCreatorJid: creator,
          pollMsgId: ctx.pollId,
          pollEncKey: ctx.secret,
          voterJid: voter,
        }).selectedOptions;
      } catch {
        continue;
      }
      const picked = new Set(selected.map((h) => Buffer.from(h).toString('hex')));
      return ctx.options.filter((option) => picked.has(sha256(option)));
    }
  }
  return null;
}
