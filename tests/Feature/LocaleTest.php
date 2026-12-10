<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class LocaleTest extends TestCase
{
    use RefreshDatabase;

    public function test_english_is_the_default(): void
    {
        $this->actingAs(User::factory()->create())
            ->get(route('dashboard'))
            ->assertSee('lang="en" dir="ltr"', false)
            ->assertInertia(fn ($page) => $page->where('steps.0.title', 'Get rates'));
    }

    public function test_urdu_is_used_when_chosen(): void
    {
        $this->actingAs(User::factory()->create())
            ->withUnencryptedCookie('locale', 'ur')
            ->get(route('dashboard'))
            ->assertSee('lang="ur" dir="rtl"', false)
            ->assertInertia(fn ($page) => $page->where('steps.0.title', 'ریٹ لیں'));
    }

    public function test_unknown_languages_are_ignored(): void
    {
        $this->actingAs(User::factory()->create())
            ->withUnencryptedCookie('locale', 'fr')
            ->get(route('dashboard'))
            ->assertSee('lang="en" dir="ltr"', false);
    }

    public function test_validation_errors_follow_the_language(): void
    {
        $this->actingAs(User::factory()->create())
            ->withUnencryptedCookie('locale', 'ur')
            ->post(route('vendors.store'), ['name' => '', 'phone' => '0300 1234567'])
            ->assertSessionHasErrors(['name' => 'نام لازمی ہے۔']);
    }

    public function test_every_urdu_translation_keeps_its_placeholders(): void
    {
        /** @var array<string, string> $translations */
        $translations = json_decode((string) file_get_contents(lang_path('ur.json')), true);

        $this->assertNotEmpty($translations);

        foreach ($translations as $english => $urdu) {
            preg_match_all('/:[a-z_]+/', $english, $expected);
            preg_match_all('/:[a-z_]+/', $urdu, $actual);
            sort($expected[0]);
            sort($actual[0]);

            $this->assertSame($expected[0], $actual[0], "Placeholders differ for \"{$english}\"");
        }
    }
}
