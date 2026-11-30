import { generateVAPIDKeys, sendNotification } from 'web-push';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebPushSender } from './web-push-sender.js';

vi.mock('web-push', async (importOriginal) => ({
  ...(await importOriginal<typeof import('web-push')>()),
  sendNotification: vi.fn(),
}));

const target = { endpoint: 'https://push.example.test/abc', p256dh: 'key', auth: 'secret' };
const payload = { title: 'Morning run', body: 'run 2 km', url: '/', tag: 't' };
const keys = generateVAPIDKeys();
const mockedSend = vi.mocked(sendNotification);
const sender = () =>
  new WebPushSender({
    subject: 'mailto:a@example.test',
    publicKey: keys.publicKey,
    privateKey: keys.privateKey,
  });

afterEach(() => mockedSend.mockReset());

describe('WebPushSender', () => {
  it('is off without VAPID keys, and refuses to send', async () => {
    const off = new WebPushSender({ subject: 'mailto:a@example.test' });
    expect(off).toMatchObject({ enabled: false, publicKey: null });
    expect(await off.send(target, payload)).toBe('failed');
  });

  it('exposes the public key when configured', () => {
    expect(sender()).toMatchObject({ enabled: true, publicKey: keys.publicKey });
  });

  it('sends the payload as JSON, signed with the VAPID details', async () => {
    const send = mockedSend.mockResolvedValue({} as never);
    expect(await sender().send(target, payload)).toBe('sent');
    const [subscription, body, options] = send.mock.calls[0]!;
    expect(subscription).toEqual({
      endpoint: target.endpoint,
      keys: { p256dh: 'key', auth: 'secret' },
    });
    expect(JSON.parse(body as string)).toEqual(payload);
    expect(options?.vapidDetails?.publicKey).toBe(keys.publicKey);
  });

  it.each([404, 410])(
    'reports a %i as gone, so the subscription is deleted',
    async (statusCode) => {
      mockedSend.mockRejectedValue(Object.assign(new Error('x'), { statusCode }));
      expect(await sender().send(target, payload)).toBe('gone');
    },
  );

  it.each([[429], [500], [undefined]])(
    'reports a %s as a temporary failure',
    async (statusCode) => {
      mockedSend.mockRejectedValue(Object.assign(new Error('x'), { statusCode }));
      expect(await sender().send(target, payload)).toBe('failed');
    },
  );
});
