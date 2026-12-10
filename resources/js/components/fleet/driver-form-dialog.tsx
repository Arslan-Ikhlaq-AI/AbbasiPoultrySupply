import { CheckCircle2, Smartphone } from 'lucide-react';
import { useState } from 'react';
import FleetController from '@/actions/App/Http/Controllers/FleetController';
import { Field, FormDialog, Pill } from '@/components/app';
import { ActiveToggle } from '@/components/fleet/active-toggle';
import PasswordInput from '@/components/password-input';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { t } from '@/lib/i18n';
import type { Driver } from '@/types/app';

/** Add a driver, or change one. */
export function DriverFormDialog({
    open,
    onOpenChange,
    driver,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** null = new driver */
    driver: Driver | null;
}) {
    return (
        <FormDialog
            open={open}
            onOpenChange={onOpenChange}
            title={driver ? t('Change driver') : t('Add a driver')}
            description={
                driver ? driver.name : t('A person who drives for us.')
            }
            action={
                driver
                    ? FleetController.updateDriver.form(driver.id)
                    : FleetController.storeDriver.form()
            }
            submitLabel={driver ? t('Save') : t('Add driver')}
            formKey={driver?.id ?? 'new'}
        >
            {(errors) => <DriverFields driver={driver} errors={errors} />}
        </FormDialog>
    );
}

function DriverFields({
    driver,
    errors,
}: {
    driver: Driver | null;
    errors: Record<string, string>;
}) {
    const hasLogin = driver?.has_login ?? false;
    const [email, setEmail] = useState(driver?.login_email ?? '');
    const [password, setPassword] = useState('');

    // A new login needs both the email and the password.
    const startingLogin = !hasLogin && (email.trim() !== '' || password !== '');

    return (
        <>
            <Field label={t('Name')} htmlFor="driver-name" error={errors.name}>
                <Input
                    id="driver-name"
                    name="name"
                    required
                    autoFocus
                    defaultValue={driver?.name ?? ''}
                    placeholder={t('e.g. Bilal Ahmed')}
                    className="h-12"
                />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
                <Field
                    label={t('Phone')}
                    htmlFor="driver-phone"
                    error={errors.phone}
                >
                    <Input
                        id="driver-phone"
                        name="phone"
                        type="tel"
                        inputMode="tel"
                        required
                        defaultValue={driver?.phone_display ?? ''}
                        placeholder="0300 1234567"
                        className="h-12"
                    />
                </Field>
                <Field
                    label={t('Licence number')}
                    htmlFor="driver-license"
                    error={errors.license_number}
                    optional
                >
                    <Input
                        id="driver-license"
                        name="license_number"
                        defaultValue={driver?.license_number ?? ''}
                        className="h-12"
                    />
                </Field>
            </div>

            <Field
                label={t('Notes')}
                htmlFor="driver-notes"
                error={errors.notes}
                optional
            >
                <Textarea
                    id="driver-notes"
                    name="notes"
                    rows={2}
                    defaultValue={driver?.notes ?? ''}
                />
            </Field>

            <ActiveToggle
                id="driver-active"
                defaultChecked={driver?.is_active ?? true}
                label={t('Working with us')}
                hint={t(
                    "Untick when this driver has left. They will no longer show on Today's drivers.",
                )}
            />

            {/* Optional login for the mobile app */}
            <div className="grid gap-4 rounded-xl border p-4">
                <div className="flex flex-wrap items-center gap-2">
                    <Smartphone
                        className="size-5 text-brand-orange"
                        aria-hidden="true"
                    />
                    <p className="text-sm font-bold">
                        {t('Login for the mobile app')}
                    </p>
                    {hasLogin && (
                        <Pill tone="good" icon={CheckCircle2}>
                            {t('Has app login')}
                        </Pill>
                    )}
                </div>
                <p className="-mt-2 text-xs text-muted-foreground">
                    {hasLogin
                        ? t(
                              'Change the email or the password here. Leave the password empty to keep the same one.',
                          )
                        : t(
                              'Fill both boxes to let this driver see their work on the phone. Leave empty for no login.',
                          )}
                </p>

                <Field
                    label={t('Email')}
                    htmlFor="driver-login-email"
                    error={errors.login_email}
                    optional
                >
                    <Input
                        id="driver-login-email"
                        name="login_email"
                        type="email"
                        autoComplete="off"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required={startingLogin}
                        placeholder="driver@example.com"
                        className="h-12"
                    />
                </Field>
                <Field
                    label={hasLogin ? t('New password') : t('Password')}
                    htmlFor="driver-login-password"
                    error={errors.login_password}
                    optional
                    hint={t(
                        'Tell the driver this password. They type it in the app.',
                    )}
                >
                    <PasswordInput
                        id="driver-login-password"
                        name="login_password"
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required={startingLogin}
                        className="h-12"
                    />
                </Field>
            </div>
        </>
    );
}
