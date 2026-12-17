<?php

namespace App\Http\Requests\Concerns;

use App\Support\PhoneNumber;
use Closure;

/** Visitors of the website type their phone number however they like; the app stores digits with the country code. */
trait ReadsWebsitePhone
{
    /**
     * @return list<mixed>
     */
    protected function phoneRules(): array
    {
        return ['required', 'string', 'max:30', function (string $attribute, mixed $value, Closure $fail): void {
            if (PhoneNumber::normalize((string) $value) === null) {
                $fail(__('Enter a full phone number.'));
            }
        }];
    }

    public function phone(): string
    {
        return (string) PhoneNumber::normalize((string) $this->validated('phone'));
    }
}
