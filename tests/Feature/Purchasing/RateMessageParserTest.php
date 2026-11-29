<?php

namespace Tests\Feature\Purchasing;

use App\Services\WhatsApp\InvalidRateMessage;
use App\Services\WhatsApp\RateMessageParser;
use App\Support\PhoneNumber;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class RateMessageParserTest extends TestCase
{
    /**
     * @return array<string, array{0: string, 1: float, 2: int|null, 3: string|null}>
     */
    public static function validMessages(): array
    {
        return [
            'plain' => ['RATE 520', 520.0, null, null],
            'lowercase' => ['rate 520', 520.0, null, null],
            'colon and Rs' => ['Rate: Rs. 518.50', 518.5, null, null],
            'with quantity' => ['RATE 520 QTY 1500', 520.0, 1500, null],
            'commas' => ['RATE 1,250 QTY 2,000', 1250.0, 2000, null],
            'with note' => ['RATE 520 QTY 900 NOTE ready after 4pm', 520.0, 900, 'ready after 4pm'],
            'multi-line' => ["Assalam o Alaikum\nRate = 522\nQuantity: 800", 522.0, 800, null],
            'rate is' => ['Today rate is 515', 515.0, null, null],
            'urdu keyword and digits' => ['ریٹ ۵۲۰', 520.0, null, null],
        ];
    }

    #[DataProvider('validMessages')]
    public function test_it_reads_valid_messages(string $text, float $rate, ?int $quantity, ?string $note): void
    {
        $parsed = (new RateMessageParser)->parse($text);

        $this->assertSame($rate, $parsed->rate);
        $this->assertSame($quantity, $parsed->quantity);
        $this->assertSame($note, $parsed->note);
    }

    /**
     * @return array<string, array{0: string|null}>
     */
    public static function invalidMessages(): array
    {
        return [
            'empty' => [''],
            'null' => [null],
            'no keyword' => ['520'],
            'no number' => ['rate kal batata hoon'],
            'keyword inside another word' => ['corporate 520'],
            'zero' => ['RATE 0'],
        ];
    }

    #[DataProvider('invalidMessages')]
    public function test_it_rejects_invalid_messages(?string $text): void
    {
        $this->expectException(InvalidRateMessage::class);

        (new RateMessageParser)->parse($text);
    }

    public function test_phone_numbers_are_normalised(): void
    {
        $this->assertSame('923001234567', PhoneNumber::normalize('0300-1234567', '92'));
        $this->assertSame('923001234567', PhoneNumber::normalize('+92 300 1234567', '92'));
        $this->assertSame('923001234567', PhoneNumber::normalize('0092 300 1234567', '92'));
        $this->assertSame('923001234567', PhoneNumber::normalize('3001234567', '92'));
        $this->assertSame('923001234567', PhoneNumber::normalize('923001234567', '92'));
        $this->assertNull(PhoneNumber::normalize('12', '92'));
        $this->assertNull(PhoneNumber::normalize('', '92'));
        $this->assertSame('+92 300 1234567', PhoneNumber::display('923001234567'));
    }
}
