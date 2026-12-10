export type User = {
    id: number;
    name: string;
    email: string;
    role: UserRole;
    avatar?: string;
    email_verified_at: string | null;
    two_factor_enabled?: boolean;
    created_at: string;
    updated_at: string;
    [key: string]: unknown;
};

export type UserRole = 'admin' | 'manager' | 'accountant' | 'driver';

/** Which parts of the app the signed-in person may open. */
export type Abilities = {
    office: boolean;
    operations: boolean;
    payments: boolean;
    reports: boolean;
    admin: boolean;
    driver: boolean;
};

export type Auth = {
    user: User;
    can: Abilities;
};

export type Passkey = {
    id: number;
    name: string;
    authenticator: string | null;
    created_at_diff: string;
    last_used_at_diff: string | null;
};

export type TwoFactorSetupData = {
    svg: string;
    url: string;
};

export type TwoFactorSecretKey = {
    secretKey: string;
};
