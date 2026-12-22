import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { CheckInReading } from '../interfaces/CheckIn';

/** A position to send with a check-in, or why there is none. */
export type LocationResult = { reading: CheckInReading } | { problem: string };

/**
 * The phone's position, read once when asked. Nothing is watched or stored:
 * the reading goes with one Start or End and the server drops it after judging.
 */
@Injectable({ providedIn: 'root' })
export class LocationService {
  private readonly platformId = inject(PLATFORM_ID);

  /** Never rejects: a refusal or a timeout comes back as a problem to show. */
  read(timeoutMs = 15_000): Promise<LocationResult> {
    if (!isPlatformBrowser(this.platformId) || !('geolocation' in navigator)) {
      return Promise.resolve({ problem: 'This browser cannot share its location.' });
    }
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (position) =>
          resolve({
            reading: {
              latitude: position.coords.latitude,
              longitude: position.coords.longitude,
              accuracyMetres: Math.round(position.coords.accuracy),
            },
          }),
        (error) => resolve({ problem: locationProblem(error.code) }),
        { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 30_000 }
      );
    });
  }
}

/** What a geolocation error code means to the person holding the phone. */
export function locationProblem(code: number): string {
  switch (code) {
    case 1:
      return 'Location is blocked for this site. Allow it in the browser settings, or use the admin’s code.';
    case 3:
      return 'The phone took too long to find its location. Try again, or use the admin’s code.';
    default:
      return 'The phone could not find its location. Try again, or use the admin’s code.';
  }
}
