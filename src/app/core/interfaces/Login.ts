import { Role } from './Role';

export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  id: number;
  name: string;
  email: string;
  role: Role;
  accessToken: string;
  /** Students only: the code the family signs in with, such as MV-48213. */
  studentCode?: string | null;
}

/** Whose invite link this is, before anything is typed. */
export interface InviteCheck {
  firstName: string;
  studentCode: string;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
  confirmNewPassword: string;
}
