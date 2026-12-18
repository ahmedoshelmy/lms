import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SILENT_REQUEST } from '../interceptors/silent-statuses.token';
import { LmsService } from './lms.service';
import { PushService } from './push.service';
import { SERVICE_WORKER_ENABLED } from './pwa.service';

/**
 * Signing out on a shared device used to leave it subscribed to the last
 * person's notifications.
 */
describe('PushService.forgetDevice', () => {
  let subscription: { endpoint: string; unsubscribe: ReturnType<typeof vi.fn> } | null;
  let http: HttpTestingController;
  let push: PushService;

  beforeEach(() => {
    subscription = { endpoint: 'https://push.example/abc', unsubscribe: vi.fn(async () => true) };
    const registration = { pushManager: { getSubscription: async () => subscription } };
    Object.defineProperty(window.navigator, 'serviceWorker', {
      value: { getRegistration: async () => registration },
      configurable: true,
    });
    Object.defineProperty(window, 'PushManager', { value: class {}, configurable: true });
    Object.defineProperty(window, 'Notification', { value: class {}, configurable: true });

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SERVICE_WORKER_ENABLED, useValue: true },
        { provide: LmsService, useValue: { getApiUrl: () => 'https://api.test' } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    push = TestBed.inject(PushService);
  });

  afterEach(() => {
    Reflect.deleteProperty(window.navigator, 'serviceWorker');
    Reflect.deleteProperty(window, 'PushManager');
    Reflect.deleteProperty(window, 'Notification');
  });

  async function serverRequest() {
    let req: ReturnType<HttpTestingController['expectOne']> | undefined;
    await vi.waitFor(() => {
      req = http.expectOne('https://api.test/push/subscriptions');
    });
    return req!;
  }

  it('tells the server, quietly, then unsubscribes the browser', async () => {
    const done = push.forgetDevice();

    const req = await serverRequest();
    expect(req.request.method).toBe('DELETE');
    expect(req.request.body).toEqual({ endpoint: 'https://push.example/abc' });
    expect(req.request.context.get(SILENT_REQUEST)).toBe(true);
    req.flush(null);
    await done;

    expect(subscription!.unsubscribe).toHaveBeenCalled();
    expect(push.state()).toBe('off');
  });

  it('unsubscribes the browser even when the server cannot be reached', async () => {
    const done = push.forgetDevice();

    (await serverRequest()).error(new ProgressEvent('offline'), { status: 0 });
    await done;

    expect(subscription!.unsubscribe).toHaveBeenCalled();
  });

  it('does nothing on a device that was never subscribed', async () => {
    subscription = null;

    await push.forgetDevice();

    http.expectNone('https://api.test/push/subscriptions');
  });
});
