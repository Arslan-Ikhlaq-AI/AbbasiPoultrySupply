import type { Auth } from '@/types/auth';

declare module 'react' {
    interface InputHTMLAttributes<T> {
        passwordrules?: string;
    }
}

declare module '@inertiajs/core' {
    export interface InertiaConfig {
        sharedPageProps: {
            name: string;
            auth: Auth;
            /** Messages from the website that nobody has answered yet. */
            unansweredMessages: number;
            /** true on the office computer that works without internet. */
            localCopy: boolean;
            sidebarOpen: boolean;
            [key: string]: unknown;
        };
    }
}
