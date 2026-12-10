<?php

namespace App\Support;

use Illuminate\Database\Eloquent\Model;

/**
 * The farm a vendor or broker sends us to for the birds: its name, address
 * and a phone number there. Kept on the day's rate and copied onto the
 * pickup, so the driver knows where to go.
 */
final readonly class Farm
{
    public function __construct(
        public ?string $name = null,
        public ?string $address = null,
        /** Digits with the country code (923001234567), or the text as given when it is not a phone number. */
        public ?string $phone = null,
    ) {}

    /** Trims everything and turns a typed phone number into 923001234567. */
    public static function from(?string $name, ?string $address, ?string $phone): self
    {
        $phone = self::clean($phone, 30);

        return new self(
            self::clean($name, 120),
            self::clean($address, 255),
            $phone === null ? null : (PhoneNumber::normalize($phone) ?? $phone),
        );
    }

    /** The farm saved on a daily rate or a pickup. */
    public static function of(Model $model): self
    {
        return new self($model->farm_name, $model->farm_address, $model->farm_phone);
    }

    public function isEmpty(): bool
    {
        return $this->name === null && $this->address === null && $this->phone === null;
    }

    /**
     * Column values for a daily rate or a pickup.
     *
     * @return array{farm_name: string|null, farm_address: string|null, farm_phone: string|null}
     */
    public function columns(): array
    {
        return ['farm_name' => $this->name, 'farm_address' => $this->address, 'farm_phone' => $this->phone];
    }

    /**
     * For the API and the pages; null when nothing is known.
     *
     * @return array{name: string|null, address: string|null, phone: string|null, phone_display: string|null}|null
     */
    public function toArray(): ?array
    {
        if ($this->isEmpty()) {
            return null;
        }

        return [
            'name' => $this->name,
            'address' => $this->address,
            'phone' => $this->phone,
            'phone_display' => $this->phone === null
                ? null
                : (ctype_digit($this->phone) ? PhoneNumber::display($this->phone) : $this->phone),
        ];
    }

    private static function clean(?string $value, int $max): ?string
    {
        $value = trim((string) preg_replace('/\s+/u', ' ', (string) $value));

        return $value === '' ? null : mb_substr($value, 0, $max);
    }
}
