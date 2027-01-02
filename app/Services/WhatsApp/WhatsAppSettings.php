<?php

namespace App\Services\WhatsApp;

use App\Models\AppSetting;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Str;

/**
 * The keys that connect the app to Meta's WhatsApp Cloud API.
 *
 * A value saved on the WhatsApp page wins; without one the .env value is used
 * (WHATSAPP_VERIFY_TOKEN and friends), so an older setup keeps working.
 * Saved values are encrypted in the database and never sent back to the browser.
 */
class WhatsAppSettings
{
    public const VERIFY_TOKEN = 'verify_token';

    public const APP_SECRET = 'app_secret';

    public const ACCESS_TOKEN = 'access_token';

    public const PHONE_NUMBER_ID = 'phone_number_id';

    /** What Meta said the last time the connection was checked (JSON). */
    private const CHECK = 'check';

    private const PREFIX = 'whatsapp.';

    /** @var array<string, string>|null */
    private ?array $saved = null;

    public function verifyToken(): string
    {
        return $this->get(self::VERIFY_TOKEN);
    }

    public function appSecret(): string
    {
        return $this->get(self::APP_SECRET);
    }

    public function accessToken(): string
    {
        return $this->get(self::ACCESS_TOKEN);
    }

    public function phoneNumberId(): string
    {
        return $this->get(self::PHONE_NUMBER_ID);
    }

    public function graphVersion(): string
    {
        return (string) config('services.whatsapp.graph_version', 'v23.0');
    }

    public function has(string $key): bool
    {
        return $this->get($key) !== '';
    }

    /**
     * The verify token, made up on first use when nobody has set one, so the
     * WhatsApp page always has a token to show.
     */
    public function ensureVerifyToken(): string
    {
        $token = $this->verifyToken();

        if ($token === '') {
            $token = Str::random(40);
            $this->save([self::VERIFY_TOKEN => $token]);
        }

        return $token;
    }

    /**
     * @param  array<string, string|null>  $values  an empty value forgets the saved one
     */
    public function save(array $values): void
    {
        foreach ($values as $key => $value) {
            $value = trim((string) $value);

            if ($value === '') {
                AppSetting::query()->whereKey(self::PREFIX.$key)->delete();

                continue;
            }

            AppSetting::query()->updateOrCreate(
                ['key' => self::PREFIX.$key],
                ['value' => Crypt::encryptString($value)],
            );
        }

        $this->saved = null;
    }

    /**
     * @return array{ok: bool, checked_at: string, number?: string|null, name?: string|null, sends_to?: string|null, error?: string|null}|null
     */
    public function lastCheck(): ?array
    {
        $check = json_decode($this->saved()[self::CHECK] ?? '', true);

        return is_array($check) && isset($check['ok'], $check['checked_at']) ? $check : null;
    }

    /**
     * @param  array<string, mixed>|null  $check
     */
    public function rememberCheck(?array $check): void
    {
        $this->save([self::CHECK => $check === null ? null : (string) json_encode($check)]);
    }

    private function get(string $key): string
    {
        return $this->saved()[$key] ?? trim((string) config('services.whatsapp.'.$key));
    }

    /**
     * @return array<string, string>
     */
    private function saved(): array
    {
        if ($this->saved !== null) {
            return $this->saved;
        }

        $this->saved = [];

        foreach (AppSetting::query()->where('key', 'like', self::PREFIX.'%')->get() as $row) {
            try {
                $this->saved[Str::after($row->key, self::PREFIX)] = Crypt::decryptString((string) $row->value);
            } catch (DecryptException) {
                // Saved with another APP_KEY: treat it as not set, so it can be entered again.
            }
        }

        return $this->saved;
    }
}
