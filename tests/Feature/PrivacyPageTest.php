<?php

namespace Tests\Feature;

use Tests\TestCase;

class PrivacyPageTest extends TestCase
{
    public function test_anyone_can_read_the_privacy_policy_without_logging_in(): void
    {
        $this->get('/privacy')
            ->assertOk()
            ->assertSee('Privacy policy')
            ->assertSee('WhatsApp')
            ->assertSee('id="delete"', false);
    }
}
