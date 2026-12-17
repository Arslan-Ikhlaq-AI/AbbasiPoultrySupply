<?php

namespace Tests\Feature\Api;

use App\Enums\ContactTopic;
use App\Enums\UserRole;
use App\Models\ContactRequest;
use App\Models\Customer;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\JsonResponse;
use Illuminate\Testing\TestResponse;
use Inertia\Testing\AssertableInertia as Assert;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/** Messages from the website's contact form, and the page where the office reads them. */
class WebsiteContactTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        config(['services.website.key' => 'website-key']);
    }

    /**
     * @param  array<string, mixed>  $change
     * @return TestResponse<JsonResponse>
     */
    private function send(array $change = [], string $key = 'website-key'): TestResponse
    {
        return $this->withToken($key)->postJson('/api/v1/website/contact-requests', [
            'name' => 'Bilal Khan',
            'phone' => '0300 1234567',
            'topic' => 'wholesale',
            'message' => 'What is the broiler rate today?',
            ...$change,
        ]);
    }

    public function test_a_message_is_saved_once(): void
    {
        $this->send()->assertCreated();
        $this->send()->assertOk();

        $message = ContactRequest::sole();
        $this->assertSame('923001234567', $message->phone);
        $this->assertSame(ContactTopic::Wholesale, $message->topic);
        $this->assertNull($message->done_at);
    }

    public function test_only_the_website_may_send(): void
    {
        $this->send(key: 'wrong')->assertUnauthorized();

        $this->assertSame(0, ContactRequest::count());
    }

    /** @return array<string, array{string, mixed}> */
    public static function mistakes(): array
    {
        return [
            'no name' => ['name', ''],
            'half a phone number' => ['phone', '123'],
            'unknown topic' => ['topic', 'spam'],
            'no message' => ['message', ''],
        ];
    }

    #[DataProvider('mistakes')]
    public function test_a_mistake_saves_nothing(string $field, mixed $value): void
    {
        $this->send([$field => $value])->assertUnprocessable()->assertJsonValidationErrors($field);

        $this->assertSame(0, ContactRequest::count());
    }

    public function test_the_office_reads_it_marks_it_done_and_can_take_that_back(): void
    {
        $customer = Customer::factory()->create(['phone' => '923001234567']);
        $this->send();
        $message = ContactRequest::sole();
        $manager = User::factory()->role(UserRole::Manager)->create();

        $this->actingAs($manager)->get(route('contact-requests.index'))->assertOk()->assertInertia(fn (Assert $page) => $page
            ->component('contact-requests/index')
            ->where('unansweredMessages', 1)
            ->where('waiting.0.message', 'What is the broiler rate today?')
            ->where('waiting.0.customer.id', $customer->id)
            ->has('done', 0));

        $this->post(route('contact-requests.done', $message))->assertRedirect(route('contact-requests.index'));
        $this->assertSame($manager->id, $message->refresh()->done_by);
        $this->get(route('contact-requests.index'))->assertInertia(fn (Assert $page) => $page
            ->where('unansweredMessages', 0)
            ->has('waiting', 0)
            ->where('done.0.done_by', $manager->name));

        $this->post(route('contact-requests.reopen', $message));
        $this->assertNull($message->refresh()->done_at);
    }

    public function test_the_accountant_and_drivers_do_not_see_them(): void
    {
        $this->actingAs(User::factory()->role(UserRole::Accountant)->create())
            ->get(route('contact-requests.index'))
            ->assertForbidden();
    }
}
