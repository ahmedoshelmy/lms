import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { catchError, firstValueFrom, of, timeout } from 'rxjs';

import { LmsService } from './lms.service';
import { SERVICE_WORKER_ENABLED } from './pwa.service';
import { silentRequest } from '../interceptors/silent-statuses.token';

/** How long signing out waits for the server to forget a device. */
const FORGET_TIMEOUT_MS = 5_000;

/** What the server says about whether push is possible at all. */
interface PushKeyResponse {
  publicKey: string | null;
}

/** Where a device stands: what the browser will allow, and what we have recorded. */
export type PushState =
  | 'unsupported' // this browser, or this tab, cannot do it
  | 'unconfigured' // the server has no keys, so there is nothing to subscribe to
  | 'off' // possible, not switched on
  | 'blocked' // the person refused, and only they can undo that
  | 'on';

/**
 * Notifications on the phone itself, rather than only inside the app.
 *
 * Deliberately not asked for on load. A permission prompt that arrives before
 * anybody has seen what the app does is the one people dismiss, and a refusal
 * is close to permanent: the browser stops asking, and the only way back is
 * through its own settings, which nobody finds. So this is driven from a
 * control somebody chooses to use.
 *
 * The subscription is re-sent on every start-up rather than only when first
 * granted. A browser can replace a subscription on its own -- after a long
 * idle period, or when it decides the old one is stale -- and the old endpoint
 * then goes on being accepted by the push service while the phone shows
 * nothing. Re-sending is one small request and makes that silent failure
 * self-correcting.
 */
@Injectable({ providedIn: 'root' })
export class PushService {
  private readonly http = inject(HttpClient);
  private readonly lms = inject(LmsService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly workerEnabled = inject(SERVICE_WORKER_ENABLED);

  readonly state = signal<PushState>('off');
  readonly working = signal(false);

  private publicKey: string | null = null;

  /**
   * Whether this browser can do push at all.
   *
   * Three separate things, and a browser can have one without the others: on
   * an iPhone all three appear only once the app has been added to the Home
   * Screen and opened from there, which is why the control that calls this
   * says so rather than simply disappearing.
   */
  get supported(): boolean {
    return (
      this.isBrowser &&
      this.workerEnabled &&
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window
    );
  }

  /**
   * Works out where this device stands, and quietly re-registers it if it is
   * already switched on. Safe to call on every start-up.
   */
  async refresh(): Promise<void> {
    if (!this.supported) {
      this.state.set('unsupported');
      return;
    }

    if (Notification.permission === 'denied') {
      this.state.set('blocked');
      return;
    }

    if (!(await this.loadKey())) {
      this.state.set('unconfigured');
      return;
    }

    const existing = await this.currentSubscription();

    if (!existing || Notification.permission !== 'granted') {
      this.state.set('off');
      return;
    }

    this.state.set('on');

    // Re-record it, in case the browser replaced it while nobody was looking.
    // A failure here is not worth reporting: the device is still subscribed
    // and the next start-up will try again.
    await this.send(existing);
  }

  /**
   * Asks for permission and records the device.
   *
   * Returns what the device ended up as, so the caller can say something
   * useful rather than guessing.
   */
  async enable(): Promise<PushState> {
    if (!this.supported) {
      this.state.set('unsupported');
      return 'unsupported';
    }

    this.working.set(true);
    try {
      const key = await this.loadKey();
      if (!key) {
        this.state.set('unconfigured');
        return 'unconfigured';
      }

      // Asked before subscribing, so a refusal costs nothing. subscribe()
      // would prompt as a side effect, which hides the moment the person is
      // being asked.
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        this.state.set(permission === 'denied' ? 'blocked' : 'off');
        return this.state();
      }

      const registration = await navigator.serviceWorker.ready;
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({
          // Required by Chrome: every push must result in something the person
          // can see. Everything sent here does.
          userVisibleOnly: true,
          applicationServerKey: this.toBytes(key),
        }));

      if (!(await this.send(subscription))) {
        // The server would not record it, so nothing would ever arrive.
        // Better to be off than to look on and be silent.
        await subscription.unsubscribe().catch(() => undefined);
        this.state.set('off');
        return 'off';
      }

      this.state.set('on');
      return 'on';
    } catch {
      // A browser can refuse to subscribe for reasons it does not explain --
      // notably an iPhone that has not been added to the Home Screen.
      this.state.set('off');
      return 'off';
    } finally {
      this.working.set(false);
    }
  }

  /** Switches this device off, here and on the server. */
  async disable(): Promise<void> {
    if (!this.supported) {
      return;
    }

    this.working.set(true);
    try {
      const subscription = await this.currentSubscription();
      if (subscription) {
        // Told to the server first: a device that is gone from the browser but
        // still on record would be sent to on every notification until the
        // push service answered 410.
        await firstValueFrom(
          this.http
            .request('delete', `${this.lms.getApiUrl()}/push/subscriptions`, {
              body: { endpoint: subscription.endpoint },
            })
            .pipe(catchError(() => of(null)))
        );

        await subscription.unsubscribe().catch(() => undefined);
      }

      this.state.set('off');
    } finally {
      this.working.set(false);
    }
  }

  /**
   * Takes this device off the account as somebody signs out.
   *
   * Devices here are shared. A subscription left behind went on receiving the
   * last person's notifications -- a class moved, a child's report ready --
   * on whatever the next person was doing. The server is told first, while
   * there is still a token to tell it with; the browser's subscription goes
   * either way, so a server that cannot be reached does not keep the device
   * on. Never throws and never takes long: it is on the way out.
   */
  async forgetDevice(): Promise<void> {
    if (!this.supported) {
      return;
    }

    const subscription = await this.currentSubscription();
    if (!subscription) {
      return;
    }

    await firstValueFrom(
      this.http
        .request('delete', `${this.lms.getApiUrl()}/push/subscriptions`, {
          body: { endpoint: subscription.endpoint },
          context: silentRequest(),
        })
        .pipe(
          timeout(FORGET_TIMEOUT_MS),
          catchError(() => of(null))
        )
    );

    await subscription.unsubscribe().catch(() => undefined);
    this.state.set('off');
  }

  /**
   * Asks the server to notify this account's devices now.
   *
   * The chain between pressing a button and a notification appearing has five
   * links and four of them fail quietly, so this is the only honest way to
   * know it works. Returns what to tell the person: null when it went out.
   */
  async sendTest(): Promise<string | null> {
    this.working.set(true);
    try {
      const result = await firstValueFrom(
        this.http
          .post<{ devices: number; sent: number }>(`${this.lms.getApiUrl()}/push/test`, {})
          .pipe(catchError(() => of(null)))
      );

      if (!result) {
        return 'Could not reach the server to send a test.';
      }

      if (result.sent === 0) {
        return 'The server tried, but no device accepted it. Turn notifications off and on again on this device.';
      }

      return null;
    } finally {
      this.working.set(false);
    }
  }

  private async currentSubscription(): Promise<PushSubscription | null> {
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      return (await registration?.pushManager.getSubscription()) ?? null;
    } catch {
      return null;
    }
  }

  /** The server's public key, asked for once per page. */
  private async loadKey(): Promise<string | null> {
    if (this.publicKey) {
      return this.publicKey;
    }

    const response = await firstValueFrom(
      this.http
        .get<PushKeyResponse>(`${this.lms.getApiUrl()}/push/key`)
        .pipe(catchError(() => of({ publicKey: null } as PushKeyResponse)))
    );

    this.publicKey = response?.publicKey ?? null;
    return this.publicKey;
  }

  /** Records the device. True when the server took it. */
  private async send(subscription: PushSubscription): Promise<boolean> {
    const json = subscription.toJSON();
    const keys = json.keys ?? {};

    if (!json.endpoint || !keys['p256dh'] || !keys['auth']) {
      return false;
    }

    const result = await firstValueFrom(
      this.http
        .post(
          `${this.lms.getApiUrl()}/push/subscriptions`,
          { endpoint: json.endpoint, p256dh: keys['p256dh'], auth: keys['auth'] },
          { observe: 'response' }
        )
        .pipe(catchError(() => of(null)))
    );

    return result !== null;
  }

  /**
   * The key as the browser wants it: raw bytes, not the base64url the server
   * sends. Written out because atob needs the padding back and the URL-safe
   * characters swapped, and a key that is a few bytes wrong makes subscribe()
   * throw without saying why.
   */
  private toBytes(base64url: string): Uint8Array<ArrayBuffer> {
    const padded = base64url.replace(/-/g, '+').replace(/_/g, '/');
    const raw = atob(padded.padEnd(padded.length + ((4 - (padded.length % 4)) % 4), '='));

    // Backed by an explicit ArrayBuffer, not inferred: since TypeScript 5.7
    // Uint8Array is generic over its buffer, and the inferred ArrayBufferLike
    // includes SharedArrayBuffer, which is not a BufferSource.
    const bytes = new Uint8Array(new ArrayBuffer(raw.length));
    for (let i = 0; i < raw.length; i++) {
      bytes[i] = raw.charCodeAt(i);
    }

    return bytes;
  }
}
