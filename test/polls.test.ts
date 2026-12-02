import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { aesEncryptGCM, hmacSign, proto } from 'baileys';
import { decryptChoices } from '../src/whatsapp/polls.ts';

const options = ['🔊 Con audio', '🔇 Sin audio'];
const secret = randomBytes(32);
const pollId = '3EB0POLL';

/** Encrypt a vote the way a WhatsApp client does. */
function vote(option: string, creator: string, voter: string): proto.Message.IPollEncValue {
  const payload = proto.Message.PollVoteMessage.encode({
    selectedOptions: [createHash('sha256').update(option).digest()],
  }).finish();
  const sign = Buffer.concat([
    Buffer.from(pollId), Buffer.from(creator), Buffer.from(voter), Buffer.from('Poll Vote'), Buffer.from([1]),
  ]);
  const key = hmacSign(sign, hmacSign(secret, new Uint8Array(32), 'sha256'), 'sha256');
  const iv = randomBytes(12);
  return { encPayload: aesEncryptGCM(payload, key, iv, Buffer.from(`${pollId}\u0000${voter}`)), encIv: iv };
}

const ctx = {
  pollId,
  secret,
  options,
  creators: ['34600000000@s.whatsapp.net', '111111111111111@lid'],
  voters: ['34611111111@s.whatsapp.net', '222222222222222@lid'],
};

test('reads a vote addressed by phone numbers', () => {
  const v = vote(options[0]!, '34600000000@s.whatsapp.net', '34611111111@s.whatsapp.net');
  assert.deepEqual(decryptChoices(v, ctx), [options[0]]);
});

test('reads a vote addressed by LIDs', () => {
  const v = vote(options[1]!, '111111111111111@lid', '222222222222222@lid');
  assert.deepEqual(decryptChoices(v, ctx), [options[1]]);
});

test('returns null when no pairing decrypts it', () => {
  const v = vote(options[0]!, '999@s.whatsapp.net', '34611111111@s.whatsapp.net');
  assert.equal(decryptChoices(v, ctx), null);
});
